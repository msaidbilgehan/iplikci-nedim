"""İş Bankası's e-Dekont of a transfer (PDF), the document the bank mails under "Talep Ettiğiniz Dekontlar" and İşCep
shares. The older dekont of the same transfer is `isbank.receipt`; this one is the GİB e-document, with its own
layout.

Two columns of "Label : value" pairs. A heading line names the direction and the way ("Gelen FAST İşlemi"); the amount
carries its currency ("Tutar : 19.995,00TRY"); each side is named ("Gönderen İsim/Unvan", "Alıcı İsim/Unvan") with its
IBAN and bank. The user's own account is the İş Bankası IBAN of the two, so a transfer between two of the user's own
banks is told whole: an account list prints the other bank's name alone, never the person's.
"""

import re
from decimal import Decimal

from ...domain.codes import DocumentKind, TransactionKind
from ...domain.models import TRY, ParseResult, Transaction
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
    incoming = heading.startswith("GELEN")
    iban, own = _own_side(fields, incoming)
    digits = re.sub(r"\D", "", iban)
    branch_account = re.search(r"(\d{4})(\d{7})$", digits)  # the IBAN ends with branch (4) + account (7)
    day = parse_dmy(fields.get("ISLEM ZAM./VALOR", ""))
    found = _AMOUNT.match(fields.get("TUTAR", ""))
    amount = parse_tr_amount(found[1]) if found else None
    if not (branch_account and day and amount):
        raise ValueError("İş Bankası e-Dekontunda IBAN, işlem tarihi ya da tutar bulunamadı")
    currency = found[2] if found and found[2] else TRY
    account = bank_account(_BANK, f"{branch_account[1]}-{branch_account[2]}", currency)
    method = next((m for m in ("FAST", "EFT", "HAVALE") if m in heading), "")
    if not method:  # no heading: the document type says it ("Senaryo/Dekont Tipi : DEKONT/EFT")
        method = next((m for m in ("FAST", "EFT") if m in fold(fields.get("SENARYO/DEKONT TIPI", ""))), "Transfer")
    title = f"{'Gelen' if incoming else 'Giden'} {method.title() if method == 'HAVALE' else method}"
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
    fee_label = next((k for k in fields if k.endswith("UCRETI VE VERGI") or k == "ISLEM UCRETI"), "")
    fee = _AMOUNT.match(fields.get(fee_label, "")) if fee_label else None
    charged: Decimal | None = parse_tr_amount(fee[1]) if fee else None
    if charged:
        result.transactions.append(
            Transaction(
                date=day,
                description=f"{title} ücreti ve vergisi",
                amount=charged,
                kind=TransactionKind.INTEREST_FEE,
                account=account.id,
                source=doc.name,
                ref=where[fee_label].ref,
            )
        )
    return result


class EDekont:
    id = ID
    version = 1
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
