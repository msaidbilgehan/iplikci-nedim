"""TEB's receipts of a transfer to another bank ("Bankalararası Para Transfer Dekontu", PDF), as CEPTETEB's app shares
them and the Telegram bot takes them in.

The account the money moved on is named by its number and currency ("Hesap Numarası:128382368-TL"). Each movement is a
line whose cells hold a label, the value date and the signed amount ("TÜRKIYE … BANKASI A.Ş.: Valör:05/01/26 TL
10.000,00-"), - for money out: the transfer first, then what the bank charged for it ("FAST Ücreti", "FAST Ücreti
BSMV"), which the account's own list may print as one row, two rows or on another day.

Unlike an account list, which prints the receiving bank alone, this receipt names the other side ("Alacaklı
Adı:…" where the money went, "Gönderen Adı:…" where it came from). That name is what tells money sent to a person from
a transfer between the user's own accounts, so the row the receipt confirms takes it (analysis.name_from_receipts).
"""

import re

from ...domain.codes import DocumentKind, TransactionKind
from ...domain.labels import format_amount
from ...domain.models import TRY, ParseResult, Transaction
from ...domain.text import fold
from ..accounts import bank_account
from ..common import BUSINESS_REASON, Skipped, is_business
from ..contract import Detection, Format, Probe, SourceDocument
from ..pdf import Line, cells, page_lines
from ..text import parse_dmy, parse_tr_amount, squash

ID = "teb.interbank_receipt"
_GAP = 10.0  # points between two cells of a line; the words of one are about four apart
_SIGNED = re.compile(r"(\d{1,3}(?:\.\d{3})*,\d{2})([+-])$")
# The other side's name: whom the money was paid, or who paid it.
_PAYEE, _PAYER = "ALACAKLI ADI", "GONDEREN ADI"


def _fields(lines: list[Line]) -> dict[str, str]:
    """The cells' values by their folded labels, the first of each."""
    out: dict[str, str] = {}
    for line in lines:
        for cell in cells(line, _GAP):
            label, colon, value = cell.text.partition(":")
            if colon:
                out.setdefault(fold(label).strip(), value.strip())
    return out


def _said(note: str) -> str:
    """What the user typed as the transfer's note, when it says anything: a lone "." or "-" is dropped."""
    return note.strip() if any(c.isalnum() for c in note) else ""


def _movements(lines: list[Line]) -> list[tuple[str, re.Match[str], str]]:
    """Every line that tells a movement, in the order the receipt prints them: its label (the first cell, without the
    colon the value follows), the signed amount and the row's place in the document."""
    out = []
    for line in lines:
        found = cells(line, _GAP)
        if not any(fold(c.text).startswith("VALOR:") for c in found):
            continue
        signed = _SIGNED.search(found[-1].text)
        if signed is None:
            continue
        label = found[0].text.strip()
        out.append(("" if fold(label).startswith("VALOR:") else label.removesuffix(":").strip(), signed, found[-1].ref))
    return out


def read(doc: SourceDocument) -> ParseResult:
    lines = page_lines(doc.pdf.pages[0])
    fields = _fields(lines)
    holder = fields.get("HESAP SAHIBI", "")
    if is_business(holder):
        raise Skipped(BUSINESS_REASON, business=True)
    number = re.fullmatch(r"(\d+)-([A-Z]{2,3})", fold(fields.get("HESAP NUMARASI", "")))
    day = parse_dmy(fields.get("TARIH-SAAT", ""))
    moved = _movements(lines)
    value = parse_tr_amount(moved[0][1][1]) if moved else None
    if not (number and day and value is not None):
        raise ValueError("TEB bankalararası dekontunda hesap numarası, tarih ya da tutar bulunamadı")
    account = bank_account("TEB", number[1], number[2])
    out = moved[0][1][2] == "-"
    # "FAST No" is printed when the bank sent it over FAST; an EFT carries none.
    way = "FAST" if fields.get("FAST NO") else "Havale"
    title = f"{'Giden' if out else 'Gelen'} {way}"
    party = fields.get(_PAYEE if out else _PAYER, "")
    note = _said(fields.get("ACIKLAMA", ""))
    text = f"{title} {'→' if out else '←'} {party}" if party else title
    foreign = f"{format_amount(abs(value))} {account.currency}" if account.currency != TRY else ""
    # Whether it went to someone else or to the user's own account at that bank is decided once every account is
    # known (analysis.py), like a transfer row of an account list.
    rows = [
        Transaction(
            date=day,
            description=text + (f" — {note}" if note else ""),
            amount=abs(value) if out else -abs(value),
            kind=TransactionKind.TRANSFER_CANDIDATE,
            account=account.id,
            counterparty=party,
            source=doc.name,
            ref=moved[0][2],
            original=foreign,
        )
    ]
    for label, signed, ref in moved[1:]:  # what the bank charged for the transfer, each as the receipt prints it
        charged = parse_tr_amount(signed[1])
        if charged is None or not label:
            continue
        rows.append(
            Transaction(
                date=day,
                description=label,
                amount=abs(charged) if signed[2] == "-" else -abs(charged),
                kind=TransactionKind.INTEREST_FEE,
                account=account.id,
                source=doc.name,
                ref=ref,
            )
        )
    reference = re.match(r"\d+", fields.get("ISLEM NO", ""))
    # One transfer leaves one receipt, on the paying account: the key holds the account and the bank's own number.
    return ParseResult(
        parser=ID,
        accounts=[account],
        transactions=rows,
        receipt_key=f"teb-bankalararasi-{number[1]}-{reference[0] if reference else doc.sha256}",
        holder=holder,
        title=title,
    )


class InterbankReceipt:
    id = ID
    version = 1
    bank = "TEB"
    name = "TEB bankalararası transfer dekontu"
    document_type = DocumentKind.RECEIPT
    formats = frozenset({Format.PDF})

    def detect(self, probe: Probe) -> Detection | None:
        s = squash(probe.text)
        if "BANKALARARASIPARATRANSFERDEKONTU" in s and ("TURKEKONOMIBANKASI" in s or "TEB.COM.TR" in s):
            return Detection(1.0, 'TEB adı ve "Bankalararası Para Transfer Dekontu"')
        return None

    def parse(self, doc: SourceDocument) -> ParseResult:
        return read(doc)


PARSER = InterbankReceipt()
