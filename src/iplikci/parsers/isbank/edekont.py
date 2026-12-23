"""İş Bankası's e-Dekont of a transfer (PDF), the document the bank mails as the transfer is made ("… tarihli
işleminizin dekontu") or under "Talep Ettiğiniz Dekontlar" and İşCep shares. The older dekont of the same transfer is
`isbank.receipt`; this one is the GİB e-document, with its own layouts of two columns of "Label : value" pairs.

A transfer to or from another bank: a heading line names the direction and the way ("Gelen FAST İşlemi"); the amount
carries its currency ("Tutar : 1.250,00TRY"); each side is named ("Gönderen İsim/Unvan", "Alıcı İsim/Unvan") with its
IBAN and bank. The user's own account is the İş Bankası IBAN of the two, so a transfer between two of the user's own
banks is told whole: an account list prints the other bank's name alone, never the person's.

A havale between two İş Bankası accounts ("Para Aktarma"): nothing names the direction and both IBANs are the bank's.
The sides are "Gönderici Hesap" and "Alıcı Hesap", each with its IBAN and branch under the name and no label of their
own; the amount is "Aktarılan Tutar". The user's side carries the name that opens the document, the other person's name
is masked ("VE**** ÖR****"). "Ücret Tah. IBAN" is the account the fee was taken from.
"""

import re
from decimal import Decimal

from ...domain.codes import DocumentKind, TransactionKind
from ...domain.models import TRY, Account, ParseResult, Transaction
from ...domain.text import fold
from ..accounts import bank_account, bank_from_iban
from ..common import BUSINESS_REASON, Skipped, is_business
from ..contract import Detection, Format, Probe, SourceDocument
from ..pdf import Line, Word, page_lines
from ..text import parse_dmy, parse_tr_amount, squash

ID = "isbank.edekont"
_RIGHT = 290  # the right column's labels start here
_BANK = "İş Bankası"
_AMOUNT = re.compile(r"([\d.]+,\d{2})\s*([A-Z]{3})?")
_IBAN = re.compile(r"TR\d{2}(?: ?\d{4}){5} ?\d{2}")
# The fee's label: "FAST Ücreti ve Vergi", a havale's "Havale Ücreti+Vergi", "İşlem Ücreti".
_FEES = ("UCRETI VE VERGI", "UCRETI+VERGI", "ISLEM UCRETI")
# How the money went, as the heading ("Gelen FAST İşlemi") or the document type ("DEKONT/HVL") says it.
_WAYS = {"FAST": "FAST", "EFT": "EFT", "HAVALE": "Havale", "HVL": "Havale"}


def _columns(line: Line) -> list[list[Word]]:
    """A line holds a left and a right 'label : value' pair only when the right part has a label."""
    right = [w for w in line.words if w.x0 >= _RIGHT]
    if any(w.text.endswith(":") or w.text == ":" for w in right):
        return [[w for w in line.words if w.x0 < _RIGHT], right]
    return [line.words]


def _fields(lines: list[Line]) -> tuple[dict[str, str], dict[str, Line]]:
    """The 'label : value' pairs by folded label, and the line each one is printed on."""
    out: dict[str, str] = {}
    where: dict[str, Line] = {}
    for line in lines:
        for words in _columns(line):
            text = " ".join(w.text for w in words)
            if ":" in text:
                label, value = text.split(":", 1)
                out.setdefault(fold(label), value.strip())
                where.setdefault(fold(label), line)
    return out, where


def _iban_under(lines: list[Line], name: Line, right: bool) -> str:
    """The IBAN printed under a side's name, in that side's column and with no label of its own."""
    for line in lines[lines.index(name) + 1 :]:
        text = " ".join(w.text for w in line.words if (w.x0 >= _RIGHT) == right)
        if ":" in text:  # the next labelled field: the side's lines are over
            return ""
        if found := _IBAN.search(text):
            return found[0]
    return ""


def _havale(lines: list[Line], fields: dict[str, str], where: dict[str, Line], holder: str) -> str:
    """A havale's sides and amount, put under the labels of a FAST's e-Dekont; the user's own side of it. Between two
    accounts of the holder the money left the sender's."""
    names: dict[str, str] = {}
    for side, label, right in (("GONDEREN", "GONDERICI HESAP", False), ("ALICI", "ALICI HESAP", True)):
        names[side] = fields.get(label, "")
        fields[f"{side} ISIM/UNVAN"] = names[side]
        fields[f"{side} IBAN NO"] = _iban_under(lines, where[label], right) if label in where else ""
    if "AKTARILAN TUTAR" in fields:
        fields["TUTAR"], where["TUTAR"] = fields["AKTARILAN TUTAR"], where["AKTARILAN TUTAR"]
    own = [side for side, name in names.items() if name and fold(name) == fold(holder)]
    if not own:  # a guessed direction would turn money sent into money received
        raise ValueError("İş Bankası e-Dekontunda hesap sahibinin gönderen mi alıcı mı olduğu bulunamadı")
    return own[0]


def _said(note: str) -> str:
    """What the user typed as the transfer's note, when it says anything: a lone "." or "-" is dropped."""
    return note.strip() if any(c.isalnum() for c in note) else ""


def _own_side(fields: dict[str, str], incoming: bool) -> tuple[str, str]:
    """The user's own IBAN and the side it is printed on ("ALICI" or "GONDEREN"): the İş Bankası one of the two. The
    heading's side is taken first, so a transfer between two İş Bankası accounts lands on the right one."""
    sides = ("ALICI", "GONDEREN") if incoming else ("GONDEREN", "ALICI")
    for side in sides:
        iban = fields.get(f"{side} IBAN NO") or fields.get(f"{side} IBAN", "")
        if iban and bank_from_iban(iban) == _BANK:
            return iban, side
    return "", sides[0]


def _account(iban: str, currency: str) -> Account | None:
    """The İş Bankası account an IBAN names: it ends with the branch (4) and the account (7)."""
    found = re.search(r"(\d{4})(\d{7})$", re.sub(r"\D", "", iban))
    return bank_account(_BANK, f"{found[1]}-{found[2]}", currency) if found else None


def _fee_payer(fields: dict[str, str], own: Account, incoming: bool, currency: str) -> Account | None:
    """The account of the user's a transfer's fee was taken from ("Ücret Tah. IBAN"): a transfer in foreign currency has
    its fee taken in TL, from another account. None when the money came in and the sender paid it."""
    taken_from = fields.get("UCRET TAH. IBAN", "")
    if not taken_from:
        return own
    payer = _account(taken_from, currency)
    if incoming:
        return own if payer and payer.id == own.id else None
    return payer or own


def read(doc: SourceDocument) -> ParseResult:
    lines = page_lines(doc.pdf.pages[0])
    fields, where = _fields(lines)
    first = lines[0].words if lines else []
    holder = " ".join(w.text for w in first if w.x0 < _RIGHT and ":" not in w.text)
    for line in lines[:3]:  # the holder's name opens a line of its own in the left column
        left = [w for w in line.words if w.x0 < _RIGHT]
        if left and not any(":" in w.text for w in left):
            holder = " ".join(w.text for w in left)
            break
    if is_business(holder):
        raise Skipped(BUSINESS_REASON, business=True)
    heading = next((line.folded for line in lines if line.folded.endswith("ISLEMI") and ":" not in line.text), "")
    if "GONDERICI HESAP" in fields:  # both IBANs are İş Bankası's: the user's is the one on their own side
        own = _havale(lines, fields, where, holder)
        iban, incoming = fields[f"{own} IBAN NO"], own == "ALICI"
    else:
        incoming = heading.startswith("GELEN")
        iban, own = _own_side(fields, incoming)
    day = parse_dmy(fields.get("ISLEM ZAM./VALOR", ""))
    found = _AMOUNT.match(fields.get("TUTAR", ""))
    amount = parse_tr_amount(found[1]) if found else None
    account = _account(iban, found[2] or TRY) if found else None
    if not (account and day and amount):
        raise ValueError("İş Bankası e-Dekontunda IBAN, işlem tarihi ya da tutar bulunamadı")
    told = (heading, fold(fields.get("SENARYO/DEKONT TIPI", "")))
    way = next((way for text in told for word, way in _WAYS.items() if word in text), "Transfer")
    title = f"{'Gelen' if incoming else 'Giden'} {way}"
    other = "GONDEREN" if own == "ALICI" else "ALICI"
    party = fields.get(f"{other} ISIM/UNVAN") or fields.get(f"{other} ISIM\\UNVAN") or fields.get(f"{other} ADI", "")
    bank = bank_from_iban(fields.get(f"{other} IBAN NO", "")) or re.sub(
        r"^\d+\s*-\s*", "", fields.get(f"{other} BANKA", "")
    )
    note = _said(fields.get("ACIKLAMA", ""))
    text = f"{title} {'←' if incoming else '→'} {party}" + (f" ({bank})" if bank else "")
    text += f" — {note}" if note else ""
    at = where.get("TUTAR") or lines[0]
    # Whether it came from the user's own account or someone else's is decided once every account is known
    # (analysis.py), like a transfer row of an account list.
    result = ParseResult(
        parser=ID,
        accounts=[account],
        holder=holder,
        title=title,
        receipt_key=f"isbank-edekont-{fields.get('E-DEKONT BELGE NO') or doc.sha256}",
    )
    result.transactions.append(
        Transaction(
            date=day,
            description=text,
            amount=-amount if incoming else amount,
            kind=TransactionKind.TRANSFER_CANDIDATE,
            account=account.id,
            counterparty=party,
            source=doc.name,
            ref=at.ref,
        )
    )
    fee_label = next((k for k in fields if k.endswith(_FEES)), "")
    fee = _AMOUNT.match(fields.get(fee_label, "")) if fee_label else None
    charged: Decimal | None = parse_tr_amount(fee[1]) if fee else None
    payer = _fee_payer(fields, account, incoming, fee[2] or TRY) if fee else None
    if charged and payer:
        if payer.id != account.id:
            result.accounts.append(payer)
        result.transactions.append(
            Transaction(
                date=day,
                description=f"{title} ücreti ve vergisi",
                amount=charged,
                kind=TransactionKind.INTEREST_FEE,
                account=payer.id,
                source=doc.name,
                ref=where[fee_label].ref,
            )
        )
    return result


class EDekont:
    id = ID
    version = 2
    bank = _BANK
    name = "İş Bankası e-Dekontu"
    document_type = DocumentKind.RECEIPT
    formats = frozenset({Format.PDF})

    def detect(self, probe: Probe) -> Detection | None:
        s = squash(probe.text)
        if "SENARYO/DEKONTTIPI" in s and ("ISBANK.COM.TR" in s or "ISCEP" in s):
            return Detection(1.0, 'İş Bankası adı ve e-Dekont\'un "Senaryo/Dekont Tipi" alanı')
        return None

    def parse(self, doc: SourceDocument) -> ParseResult:
        return read(doc)


PARSER = EDekont()
