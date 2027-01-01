"""TEB Bonus credit card statements, with a text layer or as page images read with OCR (PDF)."""

import re
from datetime import date
from decimal import Decimal

from ...domain.codes import DocumentKind
from ...domain.models import TRY, Account, ParseResult, Statement, Transaction
from ...domain.text import fold
from ..common import BUSINESS_REASON, Skipped, agreed, classify_kind, installment_label, next_cut
from ..contract import Detection, Format, Probe, SourceDocument
from ..pdf import Line, find_header, find_word, page_lines, page_text, take_amount
from ..text import parse_dmy, parse_tr_amount, squash
from ._card import card_account

ID = "teb.bonus_card"

# "12/11 FİNDEKS ... (9/8. Taksit)" and "ornek.com ... (Yurt dışı işlem tutarı EUR.12,34)". OCR takes letters of the
# foreign amount's note for others ("Yurtdış1", "tutarI"): its first word and the amount that ends it name it.
_ORIGINAL_DATE = re.compile(r"^\d{2}/\d{2}\s+")
_INSTALLMENT = re.compile(r"\((\d{1,2})/(\d{1,2})\.\s*taksit\)", re.IGNORECASE)
_FOREIGN = re.compile(r"\(Yurt[^()]*?([A-Z]{3})\.([\d.]+,(?:\d{1,2}|-))\)", re.IGNORECASE)
_CARD = re.compile(r"KARTNUMARASI:?(\d{6,8})\*{4,6}(\d{4})")
# This statement's due date; as with "Sonraki Hesap Kesim Tarihi", a date after "Sonraki" is the next statement's.
# The box under the heading prints it and the heading again ("SON ÖDEME TARİHİ: 23/10/2026"); OCR may read its Ö as O.
_DUE = re.compile(r"(?<!SONRAKI)SONODEMETARIHI:?(\d{2}/\d{2}/\d{4})")
# The next statement's cut, in the same box: "Bir Sonraki Hesap Kesim Tarihi: 14/11/2026". The explanation some
# statements print under it ("… bir sonraki hesap kesim tarihi ve bir sonraki son ödeme tarihi ile ilgili …") has no
# date after the words.
_NEXT_CUT = re.compile(r"SONRAKIHESAPKESIMTARIHI:?(\d{2}/\d{2}/\d{4})")
# The box of terms prints the minimum payment and the card's limit, both usually whole ("Minimum Ödeme Tutarı
# :TL.1.887,-", "Kart Limiti :TL.60.000,-"); OCR reads them as cells of their own. The cash advance limit under them is
# not the card's.
_MINIMUM = re.compile(r"MINIMUMODEMETUTARI:?(TL\.?[\d.]+,(?:\d{1,2}|-))")
_LIMIT = re.compile(r"KARTLIMITI:?(TL\.?[\d.]+,(?:\d{1,2}|-))")
# An amount as OCR reads it ("TL.1.139,40", "-TL.43.271,-"), its spaces left out. OCR may take the comma before a whole
# amount's dash for a full stop or a semicolon ("TL.500.-"); the dash says what it is.
_OCR_AMOUNT = re.compile(r"(-?TL\.?[\d.]*\d)(?:,(\d{1,2})|[,.;](-))")
# Marks after a row's text, as OCR reads them; a closing parenthesis is the icon's or the text's own.
_MARKS = re.compile(r"[^\w)]+$")


def _split_description(desc: str) -> tuple[str, str, str]:
    """Return (clean description, installment 'k/n', original foreign amount)."""
    installment = original = ""
    m = _INSTALLMENT.search(desc)
    if m:
        installment = f"{int(m[2])}/{int(m[1])}"
        desc = desc.replace(m[0], "")
    m = _FOREIGN.search(desc)
    if m:
        amount = parse_tr_amount(m[2])
        original = f"{amount:.2f} {m[1].upper()}".replace(".", ",") if amount is not None else ""
        desc = desc.replace(m[0], "")
    return _ORIGINAL_DATE.sub("", desc).strip(), installment, original


def _parse_statement(doc: SourceDocument, first: str) -> ParseResult:
    sq = squash(first)
    card = _CARD.search(sq)
    cut = re.search(r"(?<!SONRAKI)HESAPKESIMTARIHI:?(\d{2}/\d{2}/\d{4})", sq)
    total = re.search(r"DONEMBORCU:?(TL\.?[\d.]+,(?:\d{2}|-))", sq)
    if not (card and cut):
        raise ValueError("kart numarası / hesap kesim tarihi bulunamadı")
    account = card_account(card[2])
    cut_date = _cut_date(cut[1])
    stmt = Statement(
        account=account.id,
        cut_date=cut_date,
        currency=TRY,
        source=doc.name,
        previous=Decimal(0),
        total=parse_tr_amount(total[1]) if total else None,
        due_date=agreed(parse_dmy(d) for d in _DUE.findall(sq)),
        minimum_payment=agreed(parse_tr_amount(m) for m in _MINIMUM.findall(sq)),
        credit_limit=agreed(parse_tr_amount(m) for m in _LIMIT.findall(sq)),
        next_cut=next_cut(cut_date, (parse_dmy(d) for d in _NEXT_CUT.findall(sq))),
    )
    for page in doc.pdf.pages:
        lines = page_lines(page)
        start = 0
        while True:
            h = find_header(lines[start:], "TARIH", "TUTAR", "BONUS")
            if h is None:
                break
            h += start
            _parse_section(lines, h, stmt, account, doc)
            start = h + 1
    holder = re.search(r"SAYIN\s*([A-ZÇĞİÖŞÜ ]+?)\s*(?:\n|HESAP|SON)", first)
    return ParseResult(parser=ID, accounts=[account], statements=[stmt], holder=holder[1] if holder else "")


def _cut_date(printed: str) -> date:
    found = parse_dmy(printed)
    if found is None:
        raise ValueError(f"hesap kesim tarihi okunamadı: {printed}")
    return found


def _add(stmt: Statement, account: Account, doc: SourceDocument, line: Line, date, desc: str, amount: Decimal) -> None:
    desc, installment, original = _split_description(desc)
    stmt.transactions.append(
        Transaction(
            date=date,
            description=desc,
            amount=amount,
            kind=classify_kind(desc, amount),
            account=account.id,
            installment=installment or installment_label(desc),
            original=original,
            source=doc.name,
            ref=line.ref,
        )
    )


def _parse_section(lines: list[Line], h: int, stmt: Statement, account: Account, doc: SourceDocument) -> None:
    header = lines[h]
    tutar = find_word(header, "TUTAR")
    for line in lines[h + 1 :]:
        if find_word(line, "TARIH") and find_word(line, "TUTAR"):
            return  # next card section (ek kart) starts here
        amount, used = take_amount(line, tutar.x0, align="left")
        if amount is None:
            continue
        date = parse_dmy(line.words[0].text)
        desc = " ".join(w.text for w in line.words[1 if date else 0 :] if w not in used and w.x1 < tutar.x0 - 4)
        if date is None:
            if "DEVIR" in fold(desc):
                stmt.previous = amount
            continue  # per-card subtotal lines
        _add(stmt, account, doc, line, date, desc, amount)


# --- statements delivered as page images, read with OCR -------------------------


def _ocr_amount(m: re.Match[str] | None) -> Decimal | None:
    return parse_tr_amount(f"{m[1]},{m[2] or m[3]}") if m else None


def _tl(text: str) -> Decimal | None:
    """The first amount on a line."""
    return _ocr_amount(_OCR_AMOUNT.search(text.replace(" ", "")))


def _cell_amount(text: str) -> Decimal | None:
    """The amount that is all a cell holds. OCR may read a speck after it as a full stop or a comma ("TL.950,40."); the
    row is still the bank's."""
    return _ocr_amount(_OCR_AMOUNT.fullmatch(text.replace(" ", "").rstrip(".,")))


def _without_icon(desc: str) -> str:
    """The text without what OCR reads after it: any mark, and the contactless payment icon, read as ")))", "»))",
    "»)" or "1))": a last word without letters that closes a parenthesis the text never opened. A closing parenthesis
    that ends the text, like that of "(9/8. Taksit)", stays."""
    desc = _MARKS.sub("", desc)
    head, _, last = desc.rpartition(" ")
    if head and ")" in last and not any(c.isalpha() for c in last) and desc.count(")") > desc.count("("):
        desc = _MARKS.sub("", head)
    return desc


def _parse_ocr(doc: SourceDocument, pages: list[list[Line]]) -> ParseResult:
    """Each OCR "word" is one table cell: [sıra] [tarih] [açıklama] [tutar] [kalan taksit] [bonus]. The labels are
    looked for folded: OCR may read them without their dots ("Son Odeme Tarihi", "ONCEKI DONEM")."""
    lines = [line for page in pages for line in page]
    text = "\n".join(line.text for line in lines)
    card = re.search(r"\d{6}\*{6}(\d{4})", text)
    cuts = (ln.text for ln in lines if "HESAP KESIM" in ln.folded and "SONRAKI" not in ln.folded)
    cut = next((re.search(r"\d{2}/\d{2}/\d{4}", line) for line in cuts), None)
    total = next((_tl(ln.text) for ln in lines if "DONEM BORCU" in ln.folded), None)
    if not (card and cut):
        raise ValueError("OCR: kart numarası / hesap kesim tarihi okunamadı")
    account = card_account(card[1])
    cut_date = _cut_date(cut[0])
    # The box of terms as OCR reads it, each label and its value a cell of their own: the due date, printed again in
    # the heading, the minimum payment, the card's limit and the next statement's cut.
    sq = squash(text)
    stmt = Statement(
        account=account.id,
        cut_date=cut_date,
        currency=TRY,
        source=doc.name,
        previous=Decimal(0),
        total=total,
        due_date=agreed(parse_dmy(d) for d in _DUE.findall(sq)),
        minimum_payment=agreed(parse_tr_amount(m) for m in _MINIMUM.findall(sq)),
        credit_limit=agreed(parse_tr_amount(m) for m in _LIMIT.findall(sq)),
        next_cut=next_cut(cut_date, (parse_dmy(d) for d in _NEXT_CUT.findall(sq))),
    )
    for line in lines:
        if "ONCEKI DONEM" in line.folded:
            # The table's first row; the summary's and the bonus box's headings begin with the same words.
            printed = _tl(line.text)
            stmt.previous = stmt.previous if printed is None else printed
            continue
        date_i = next((i for i, w in enumerate(line.words) if re.fullmatch(r"\d{2}/\d{2}/\d{4}", w.text)), None)
        if date_i is None or date_i > 1:
            continue
        rest = line.words[date_i + 1 :]
        amounts = ((i, _cell_amount(w.text)) for i, w in enumerate(rest))
        amount_i, amount = next(((i, a) for i, a in amounts if a is not None), (None, None))
        if amount_i is None or amount is None or amount_i == 0:
            continue
        desc = _without_icon(" ".join(w.text for w in rest[:amount_i])).strip()
        _add(stmt, account, doc, line, parse_dmy(line.words[date_i].text), desc, amount)
    return ParseResult(parser=ID, accounts=[account], statements=[stmt])


class BonusCard:
    id = ID
    version = 8
    bank = "TEB"
    name = "TEB Bonus kart ekstresi"
    document_type = DocumentKind.CARD_STATEMENT
    formats = frozenset({Format.PDF, Format.SCAN})

    def detect(self, probe: Probe) -> Detection | None:
        s = squash(probe.text)
        # TEB's card payment receipt is the receipt reader's.
        if "KREDIKARTEKSTREOZETI" in s and "KREDIKARTIODEMEDEKONTU" not in s:
            return Detection(1.0, '"Kredi Kart Ekstre Özeti" başlığı')
        return None

    def parse(self, doc: SourceDocument) -> ParseResult:
        if doc.scanned:
            return _parse_ocr(doc, doc.ocr_pages)
        first = page_text(doc.pdf.pages[0])
        if "GIRISIMCI" in squash(first):
            raise Skipped(BUSINESS_REASON, business=True)  # the Girişimci card is a company's
        return _parse_statement(doc, first)


PARSER = BonusCard()
