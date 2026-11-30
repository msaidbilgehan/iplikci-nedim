"""Garanti BBVA card statements: the Bonus credit card's and the Paracard debit card's, read the same way."""

import re
from decimal import Decimal

from ...domain.codes import AccountType, TransactionKind
from ...domain.models import TRY, Account, ParseResult, Statement, Transaction
from ...domain.money import round_half_up
from ...domain.text import fold
from ..common import agreed, classify_kind, installment_label, next_cut, pair_deferrals
from ..contract import SourceDocument
from ..pdf import find_header, find_word, page_lines, page_text, take_amount
from ..text import parse_tr_amount, parse_tr_words_date, squash

BONUS_ID, PARACARD_ID = "garanti.bonus_card", "garanti.paracard"

# Section headings Garanti prints above groups of purchases that are not categories.
_NON_CATEGORY_SECTIONS = (
    "BONUS PROGRAM",
    "DIGER HARCAMALARINIZ",
    "DIGER ISLEMLERINIZ",
    "YURT DISI HARCAMALARINIZ",
    "HARCAMALARINIZ",
)
_FOREIGN = re.compile(r"([\d.]+,\d{2})\s*(USD|EUR|GBP)")
# A Bonus statement's due date, spelled with the month's name, in its heading ("… Bilgileriniz Son Ödeme Tarihi:
# 15 Ağustos 2026") and again in the summary. The sentence under the summary names the next statement's ("… ve son
# ödemeniz 15 Eylül 2026 Pazartesi 'dir").
_DUE = re.compile(r"SON ODEME TARIHI:? ?(\d{1,2}) (\w+) (\d{4})")
# The card's limit, between the customer's limit and the cash advance limit.
_LIMIT = re.compile(r"\bKART LIMITI ([\d.]+,\d{2})")
# The minimum payment, under the period's debt in the summary ("Min. Ödeme Tutarı 1.553,96 TL"). The table after the
# rows heads a column "Min. Ödeme Tutarınız" and prints its amount on the line under it.
_MINIMUM = re.compile(r"\bMIN\. ODEME TUTARI ([\d.]+,\d{2}) TL")
# The next statement's cut, in the sentence that follows the rows ("EKSTRE ÖZETİ Bir sonraki hesap kesiminiz 4 Kasım
# 2026 Çarşamba ve son ödemeniz …"): on a later page when the rows fill the first.
_NEXT_CUT = re.compile(r"SONRAKI\s+HESAP\s+KESIMINIZ\s+(\d{1,2})\s+(\w+)\s+(\d{4})")
# The Bonus statement's balance in its summary: "Dönem Borcunuz 1.234,56 TL", or "Dönem Alacağınız 1.234,56 TL" when
# the payments went past the debt and the period closes in the holder's favour (its total row then prints a minus).
_DEBT = re.compile(r"DONEM BORCUNUZ ([\d.]+,\d{2})")
_CREDIT = re.compile(r"DONEM ALACAGINIZ ([\d.]+,\d{2})")
# The Paracard's other transactions (a refund) follow its purchases in a section of their own, whose total line comes
# after the bonus column: "TOPLAM DİĞER İŞLEMLERİNİZ 0,00 +212,75".
_OTHER_TOTAL = re.compile(r"TOPLAM DIGER ISLEMLERINIZ (?:[\d.]+,\d{2} )?([+-]?[\d.]+,\d{2}[+-]?)")


def _amount(text: str) -> Decimal | None:
    """An amount as Garanti's card statements print it: money back to the holder (a payment, a refund) carries a
    plus, after the number on the Bonus statement ("2.500,00+", which parse_tr_amount reads as a credit) and before it
    among the Paracard's other transactions ("+212,75")."""
    value = parse_tr_amount(text)
    if value is None:
        return None
    return -abs(value) if text.startswith("+") else value


def _balance(folded: str) -> Decimal | None:
    """The Bonus statement's balance: its debt, or the credit it closes with as a negative balance."""
    if (debt := _DEBT.search(folded)) is not None:
        return _amount(debt[1])
    if (credit := _CREDIT.search(folded)) is not None and (owed := _amount(credit[1])) is not None:
        return -owed
    return None


def read_statement(doc: SourceDocument) -> ParseResult:
    pdf = doc.pdf
    first = page_text(pdf.pages[0])
    f = fold(first)
    every = fold("\n".join(page_text(page) for page in pdf.pages))
    paracard = "PARACARD" in squash(first)
    total: Decimal | None = None
    if paracard:
        card = re.search(r"KART NO ?: ?(\d{4}) ?(\d{2})\*\* \*\*\*\* (\d{4})", f)
        cut = re.search(r"HESAP KESIM TARIHINIZ (\d{1,2}) (\w+) (\d{4})", f)
        purchases = re.search(r"TOPLAM ALISVERIS TUTARINIZ ([\d.]+,\d{2})", f)
        cash = re.search(r"TOPLAM NAKIT CEKIM TUTARINIZ ([\d.]+,\d{2})", f)
        other = _OTHER_TOTAL.search(every)
        parts = [_amount(m[1]) for m in (purchases, cash, other) if m is not None]
        if purchases and None not in parts:
            total = round_half_up(sum((p for p in parts if p is not None), Decimal(0)))
    else:
        card = re.search(r"KART NUMARASI (\d{4}) ?(\d{2})\*\* \*\*\*\* (\d{4})", f)
        cut = re.search(r"HESAP KESIM TARIHI (\d{1,2}) (\w+) (\d{4})", f)
        total = _balance(f)
    if not (card and cut):
        raise ValueError("kart numarası / hesap kesim tarihi bulunamadı")
    last4 = card[3]
    if paracard:
        account = Account(
            id=f"garanti-{last4}",
            label=f"Garanti Paracard •{last4}",
            bank="Garanti BBVA",
            type=AccountType.DEBIT_CARD,
            number=last4,
        )
    else:
        product = "Bonus"
        account = Account(
            id=f"garanti-{last4}",
            label=f"Garanti {product} •{last4}",
            bank="Garanti BBVA",
            type=AccountType.CREDIT_CARD,
            number=last4,
        )
    cut_date = parse_tr_words_date(cut[1], cut[2], cut[3])
    stmt = Statement(
        account=account.id,
        cut_date=cut_date,
        currency=TRY,
        source=doc.name,
        previous=None if paracard else Decimal(0),
        total=total,
        total_is_sum=paracard,
        # A debit card has none of them, and the Paracard reader's readings stay as they were.
        due_date=None if paracard else agreed(parse_tr_words_date(*m) for m in _DUE.findall(f)),
        minimum_payment=None if paracard else agreed(parse_tr_amount(m) for m in _MINIMUM.findall(f)),
        credit_limit=None if paracard else agreed(parse_tr_amount(m) for m in _LIMIT.findall(f)),
    )
    if not paracard:
        stmt.next_cut = next_cut(cut_date, (parse_tr_words_date(*m) for m in _NEXT_CUT.findall(every)))

    section = ""
    for page in pdf.pages:
        lines = page_lines(page)
        h = find_header(lines, "ISLEM", "TUTAR", "BONUS")
        if h is None:
            continue
        header = lines[h]
        section = ""
        tutar = find_word(header, "TUTAR")
        tutar_right = next((w.x1 for w in header.words if w.x0 > tutar.x0 and w.text == "(TL)"), tutar.x1)
        bonus = find_word(header, "BONUS")
        donem = find_word(header, "DONEM")
        kalan = find_word(header, "KALAN")
        extra_left = kalan.x0 - 2 if kalan else bonus.x0 - 2
        for line in lines[h + 1 :]:
            w = line.words
            amount, used = take_amount(line, tutar_right)
            if amount is not None and used[0].text.startswith("+"):
                amount = -abs(amount)  # a plus before the number: money back (_amount)
            date = None
            if len(w) >= 3 and w[0].text.isdigit():
                date = parse_tr_words_date(w[0].text, w[1].text, w[2].text)
            desc_words = [x for x in w[3 if date else 0 :] if x not in used and x.x1 < extra_left]
            desc = " ".join(x.text for x in desc_words if x.x0 >= donem.x0 - 3 or not date)
            extra = " ".join(x.text for x in w if x not in used and extra_left <= x.x0 < bonus.x0 - 2)
            fd = fold(desc)
            if date is None:
                if amount is None:
                    if fd and not any(c.isdigit() for c in fd):
                        section = "" if any(s in fd for s in _NON_CATEGORY_SECTIONS) else desc
                    continue
                if "DEVIR" in fd:
                    stmt.previous = amount
                    continue
                if fd.startswith("TOPLAM"):
                    continue
                date = cut_date  # undated period charges: DÖNEM FAİZİ, KKDF + BSMV
            if not amount:
                continue  # missing or 0,00 (e.g. a "bonus bedava alışveriş" points line)
            original = ""
            m = _FOREIGN.search(extra)
            if m:
                original = f"{m[1]} {m[2]}"
            kind = classify_kind(desc, amount)
            # "NAKİT ÇEKİM" on debit cards, "NAKİT AVANS BİLGİLERİ" on credit cards: ATM lines
            # print only the machine's location ("İBB ÖRNEK METROBÜS").
            in_cash_section = any(k in fold(section) for k in ("NAKIT CEKIM", "NAKIT AVANS"))
            if in_cash_section and kind == TransactionKind.PURCHASE:
                kind = TransactionKind.CASH_ADVANCE  # debit-card ATM withdrawal
            stmt.transactions.append(
                Transaction(
                    date=date,
                    description=desc,
                    amount=amount,
                    kind=kind,
                    account=account.id,
                    original=original,
                    installment=installment_label(extra),
                    bank_category="" if in_cash_section else section,
                    source=doc.name,
                    ref=line.ref,
                )
            )

    pair_deferrals(stmt.transactions)
    return ParseResult(parser=PARACARD_ID if paracard else BONUS_ID, accounts=[account], statements=[stmt])
