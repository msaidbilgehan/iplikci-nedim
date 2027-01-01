"""Combine parse results into one categorized dataset.

Account movement lists bring the hard part: a transfer row only says "money
went to X" or "came from Y". Each candidate is resolved in this order:
own name or own account number -> the category rules -> the same
receiver bank and amount as an earlier, named payment (rent paid from another
account) -> a matching opposite row in another own account -> money from or
to another person.

Receipts (dekont, mostly e-mailed by the bank right after a transfer) bring the
news before the statement does: a receipt's row counts as provisional until a
statement of its account covers its day, then the statement's own row takes
its place (the receipt is confirmed) or, when the statement does not show it,
the receipt is flagged for a look.

Movement lists the user downloads cover any dates, so two lists of one account
may cover the same days: each such day's rows are counted from one list only.
"""

import calendar
import re
from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from decimal import Decimal
from functools import cached_property
from itertools import combinations
from typing import Any, NamedTuple

from .categorize import Categorizer, clean_description
from .domain.codes import (
    CARD_TYPES,
    AccountType,
    DocumentKind,
    EvidenceStatus,
    RateSource,
    TransactionKind,
    TransferStep,
)
from .domain.dates import Cut, add_months
from .domain.fingerprint import Fingerprints
from .domain.labels import EVIDENCE_STATUS, format_amount, format_rate
from .domain.models import TRY, Account, DeclaredIncome, Invoice, ParseResult, Statement, Transaction
from .domain.money import CENT, round_half_up
from .domain.text import fold
from .fx.book import EMPTY, RateBook, to_tl
from .invoices import InvoiceMatch, one_copy, settled_until
from .invoices import match as match_invoices
from .parsers.registry import document_type, label

# What the statements say about a receipt's row.
PROVISIONAL = EvidenceStatus.PROVISIONAL  # after the account's newest statement: counts now, the next one confirms it
CONFIRMED = EvidenceStatus.MATCHED  # a statement shows the same transaction: the statement's row counts
NOT_ON_STATEMENT = EvidenceStatus.UNMATCHED  # a statement covers its days but does not show it: left out, a look
NO_STATEMENT = EvidenceStatus.NO_STATEMENT  # a period no statement of the account covers (older, or a loan)
RECEIPT_STATUS = EVIDENCE_STATUS
# A statement books a receipt's transaction from the day before (a late-evening transfer) to three days
# after it (a weekend or holiday in between).
POSTING_DAYS = (-1, 3)
# A transfer's receiving side is booked from the day before its sending side (a late-evening transfer) to four days
# after it; a card payment's card side likewise after the paying account's.
TRANSFER_DAYS = (-1, 4)
# An account whose statements stopped this long before the newest statement is closed or no longer
# followed: no statement is expected for it any more.
ACTIVE_DAYS = 180
# A card statement this long past its cut date is late: a bank that mails statements sends each within a few days of
# its cut, and a quiet card's that has not come is no longer waited for (quiet_cards).
LATE_DAYS = 5
CARD_PAYMENTS = (TransactionKind.CARD_PAYMENT, TransactionKind.CARD_PAYMENT_NO_STATEMENT)
DUE_AFTER = 10  # the days from a card statement's cut to its due date when it prints none


@dataclass
class DocumentStatus:
    name: str
    origin: str
    status: str  # "ekstre", "hesap", "dekont", "bildirim", "fatura", "atlandi", "is", "hata"
    detail: str = ""


@dataclass
class ReceiptLine:
    """One row of a receipt and what the statements say about it."""

    txn: Transaction
    key: str  # the receipt it came from
    status: EvidenceStatus
    native: Decimal  # amount in the account's currency (txn.amount is turned into TRY for a foreign-currency account)
    match: Transaction | None = None  # the statement's row that confirmed it


@dataclass(frozen=True, slots=True)
class Quiet:
    """A credit card that went quiet: its newest statement leaves nothing to pay and no installment to come, and nothing
    has moved on it since (no row, receipt or notice on the card, no payment to it). A bank may print no statement for
    a period without spending or debt, and one it does print is empty (QNB and İş Bankası print such ones: no row, from
    zero to zero). The next one starts from the same balance either way (statement_periods covers such a gap once it
    comes). So the statements due by the documents' newest day are not waited for, and the days up to the last of
    their cuts count as covered."""

    account: str
    cut: date  # the newest statement's cut: quiet from the day after
    skipped: tuple[Cut, ...]  # the cuts of the statements not waited for, oldest first: one at least

    @property
    def until(self) -> date:
        """The last day without a statement that counts as covered: the last skipped statement's cut."""
        return self.skipped[-1].day

    @property
    def days(self) -> tuple[date, date]:
        """The first and the last day without a statement that count as covered."""
        return self.cut + timedelta(days=1), self.until


@dataclass
class Dataset:
    accounts: dict[str, Account]
    statements: list[Statement]
    transactions: list[Transaction]
    documents: list[DocumentStatus]
    groups: list[str]  # in color-slot order, "Diğer" last
    categories: dict[str, str]  # category -> group, in rule-file order
    coverage: dict[str, dict[str, float]] = field(default_factory=dict)
    # The covered days behind coverage, account by account, as unbroken stretches: their first and their last day.
    stretches: dict[str, list[tuple[date, date]]] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    rates: dict[str, list[tuple[date, Decimal]]] = field(default_factory=dict)  # currency -> (date, TRY rate)
    ended: dict[str, str] = field(default_factory=dict)  # folded merchant -> last month (the rules' `_biten`)
    # Folded payer -> the income the user says comes every month (the rules' `_düzenli_gelir`).
    declared: dict[str, DeclaredIncome] = field(default_factory=dict)
    regular: set[str] = field(default_factory=set)  # commitment categories (the rules' `_düzenli`)
    receipts: list[ReceiptLine] = field(default_factory=list)  # every receipt row, counted or not
    invoices: list[InvoiceMatch] = field(default_factory=list)  # non-bank bills and receipts, never counted (F14)
    # The rows the user split (F04), whole, by fingerprint: `transactions` holds their parts in their place.
    split: dict[str, Transaction] = field(default_factory=dict)
    # The rates the providers published (architecture §15), as the analysis read them from the database: they value the
    # foreign rows no document gives a rate for and the balances, and the banks' rates are compared with them. Empty
    # without the network: the documents' own rates are used then.
    book: RateBook = EMPTY
    # The accounts the user says they closed, with the day (storage.closures, F07): listed with the closed ones, in no
    # total, and no document of theirs awaited any more.
    closed: dict[str, date] = field(default_factory=dict)
    # The credit cards that went quiet, by account (quiet_cards): their days without a statement count as covered.
    quiet: dict[str, Quiet] = field(default_factory=dict)
    # The cards whose statements the bank does not e-mail (unmailed_cards): the user downloads them from the bank.
    unmailed: set[str] = field(default_factory=set)

    # Worked out once, on the first question: after the user's corrections are in the rows (app.annotate.apply).

    @cached_property
    def sides(self) -> dict[str, Transaction]:
        """Each row of money moved between the user's own accounts and cards, with the row of its other side
        (own_sides)."""
        return own_sides(self.transactions, self.accounts)

    @cached_property
    def paid_cards(self) -> dict[str, "PaidCard"]:
        """The credit card each payment of a bank account went to, by the payment's fingerprint (paid_cards): every
        screen, the forecast and the flows ask here."""
        return paid_cards(self.transactions, self.statements, self.accounts)


def whole(ds: Dataset, t: Transaction) -> Transaction:
    """The row a part of a split row makes up; any other row is whole already."""
    return ds.split.get(t.split_of, t) if t.split_of else t


def payments(ds: Dataset) -> list[Transaction]:
    """The ledger's rows as payments: a split row whole, where its first part stands. The parts count the money by
    category; a payment's series, size and place in its document are the whole row's."""
    if not ds.split:
        return ds.transactions
    out: list[Transaction] = []
    seen: set[str] = set()
    for t in ds.transactions:
        if not t.split_of:
            out.append(t)
        elif t.split_of not in seen:
            seen.add(t.split_of)
            out.append(whole(ds, t))
    return out


def _one_month_before(d: date) -> date:
    year, month = (d.year, d.month - 1) if d.month > 1 else (d.year - 1, 12)
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def _link_foreign_currency(statements: list[Statement]) -> None:
    """Name the TL line that settles a card's USD/EUR balance after the purchases behind it."""
    foreign = {(s.account, s.cut_date): s for s in statements if s.currency != TRY and not s.is_account}
    for s in statements:
        if s.currency != TRY or s.is_account:
            continue
        for t in s.transactions:
            if "USD/EUR BORCUNUZUN" not in fold(t.description):
                continue
            fx = foreign.get((s.account, t.date))
            buys = [x for x in fx.transactions if x.kind == TransactionKind.PURCHASE] if fx else []
            if buys:
                names = list(dict.fromkeys(clean_description(x.description) for x in buys))
                t.description = "Yurt dışı harcama: " + ", ".join(names)
                t.original = f"{format_amount(sum((x.amount for x in buys), Decimal(0)))} {fx.currency}"
            else:
                t.description = "Yurt dışı harcamaların TL karşılığı"


def statement_periods(statements: list[Statement]) -> list[tuple[Statement, date, date]]:
    """(statement, first day, last day) of the period each statement covers. A card statement in a
    foreign currency is left out: its TL statement covers the same days.

    A gap between two card statements counts as covered when the later one
    starts from the earlier one's closing balance: the bank skipped the months
    without any activity.
    """
    by_account: dict[str, list[Statement]] = defaultdict(list)
    for s in statements:
        if s.currency == TRY or s.is_account:
            by_account[s.account].append(s)
    periods = []
    for stmts in by_account.values():
        stmts.sort(key=lambda s: s.cut_date)
        for i, s in enumerate(stmts):
            if s.is_account:
                start = s.start
            else:
                prev = stmts[i - 1] if i else None
                continuous = (
                    prev and prev.total is not None and s.previous is not None and abs(prev.total - s.previous) < CENT
                )
                if prev and ((s.cut_date - prev.cut_date).days <= 45 or continuous):
                    start = prev.cut_date + timedelta(days=1)
                else:
                    start = _one_month_before(s.cut_date) + timedelta(days=1)
            periods.append((s, start, s.cut_date))
    return periods


def _tells(s: Statement) -> tuple[int, int]:
    """How much one of several files of a statement tells: its rows, then how many of them name the other side."""
    return len(s.transactions), sum(bool(t.counterparty) for t in s.transactions)


def one_list_per_day(statements: Sequence[Statement]) -> list[Statement]:
    """statements as the ledger counts them. Where movement lists of one account cover the same day, that day's rows
    come from one of them: the one with more rows that day (a list taken during the day lacks the day's later rows),
    else the one that names the other side of more of them (one export of Vakıfbank's tells whom a FAST went to and
    what for, another prints "FAST Anlık Ödeme" alone), else the one reaching further, else the first by document. A
    list's own rows are never deduplicated among themselves, and a statement given here is never changed: the one
    counted on fewer days is a copy without the rows of the days another list gives (the documents keep their checks
    and their own view)."""
    by_account: dict[tuple[str, str], list[Statement]] = defaultdict(list)
    for s in statements:
        if s.is_account:
            by_account[(s.account, s.currency)].append(s)
    elsewhere: dict[int, set[date]] = {}  # id of a list -> the days whose rows another list gives
    for lists in by_account.values():
        if len(lists) < 2:
            continue
        rows = [Counter(t.date for t in s.transactions) for s in lists]
        named = [Counter(t.date for t in s.transactions if t.counterparty) for s in lists]
        covering: dict[date, list[int]] = defaultdict(list)
        for i, s in enumerate(lists):
            start = s.start or s.cut_date
            for n in range((s.cut_date - start).days + 1):
                covering[start + timedelta(days=n)].append(i)
        for day, found in covering.items():
            if len(found) < 2:
                continue
            kept = min(
                found,
                key=lambda i: (-rows[i][day], -named[i][day], -lists[i].cut_date.toordinal(), lists[i].document),
            )
            for i in found:
                if i != kept and rows[i][day]:
                    elsewhere.setdefault(id(lists[i]), set()).add(day)
    return [
        replace(s, transactions=[t for t in s.transactions if t.date not in days])
        if (days := elsewhere.get(id(s)))
        else s
        for s in statements
    ]


@dataclass(frozen=True)
class Seam:
    """Two movement lists of one account, the later one starting the day after the earlier one ends, and no list
    across that night. A list is taken at some moment of its last day (the day it is downloaded): what the bank books
    on that day afterwards is in neither list's rows, but in the later list's opening balance."""

    earlier: Statement
    later: Statement
    closing: Decimal  # the earlier list's closing balance: the moment it was taken
    opening: Decimal  # the later list's opening balance: the end of the earlier one's last day

    @property
    def day(self) -> date:
        return self.earlier.cut_date

    @property
    def moved(self) -> Decimal:
        """What left the account on the seam's day after the earlier list was taken; below zero, what came in."""
        return self.closing - self.opening


def seams(statements: Iterable[Statement]) -> list[Seam]:
    """Where an account's movement lists meet (Seam): both print the balance there, and no list of the account covers
    both the earlier one's last day and the later one's first."""
    by_account: dict[tuple[str, str], list[Statement]] = defaultdict(list)
    for s in statements:
        if s.is_account:
            by_account[(s.account, s.currency)].append(s)
    found: list[Seam] = []
    for lists in by_account.values():
        for later in lists:
            if later.start is None or later.previous is None:
                continue
            day = later.start - timedelta(days=1)
            if any((s.start or s.cut_date) <= day and s.cut_date >= later.start for s in lists):
                continue  # a list covers that night: its own rows tell what moved
            found += [
                Seam(earlier, later, earlier.total, later.previous)
                for earlier in lists
                if earlier.cut_date == day and earlier.total is not None
            ]
    return found


def end_at_next_opening(statements: Sequence[Statement]) -> list[Statement]:
    """statements with the earlier list of each seam closing its last month at the balance the later one opens with:
    the end of that day, where the earlier list prints the moment it was taken (Ay sonu's balance, an overdraft's use,
    the debts on that day). A statement given here is never changed: one closing otherwise is a copy."""
    ends = {id(seam.earlier): seam for seam in seams(statements) if seam.moved}
    return [
        replace(s, balances={**s.balances, f"{s.cut_date:%Y-%m}": seam.opening}) if (seam := ends.get(id(s))) else s
        for s in statements
    ]


_ADVANCE = "TAKSITLI NAKIT AVANS"
_CARD_DIGITS = re.compile(r"\*{4}\s?(\d{4})\b")  # a card as an account's line names it: "**** ****1234"
_INSTALLMENT = re.compile(r"(\d+)/(\d+)")
_ADVANCE_DAYS = 3  # an installment is booked on the advance's day of the month, a weekend or holiday later at most


def _lent(statements: Sequence[Statement]) -> list[tuple[str, date, Decimal]]:
    """(card's last digits, day, amount) of each installment cash advance a card paid into an own account, as the
    account's line tells it ("… ****1234 … Taksitli Nakit Avans İşlemi")."""
    found: list[tuple[str, date, Decimal]] = []
    for s in statements:
        if not s.is_account:
            continue
        for t in s.transactions:
            f = fold(t.description)
            if t.amount < 0 and _ADVANCE in f and (card := _CARD_DIGITS.search(f)):
                found.append((card[1], t.date, -t.amount))
    return found


def split_card_advances(statements: Sequence[Statement], accounts: Mapping[str, Account]) -> list[Statement]:
    """statements with a card's installment cash advance split into what repays the money it lent and its cost, where
    the card's statement prints the installment alone (Garanti's "Alo Taksitli Nakit Avans 740,00x3=2.220,00").
    The money lent is the account's line of the advance's day; each installment repays an equal share of it (the last
    what rounding left) as loan principal, and the rest is its interest and taxes, as İş Bankası's statements print
    them (parsers.common.split_interest). Without that line an installment stays a cash advance. A statement given
    here is never changed: one with a split row is a copy."""
    lent = _lent(statements)
    if not lent:
        return list(statements)
    out: list[Statement] = []
    for s in statements:
        account = accounts.get(s.account)
        digits = account.number[-4:] if account is not None and account.type in CARD_TYPES else ""
        rows = [part for t in s.transactions for part in _advance_parts(t, digits, lent)] if digits else s.transactions
        out.append(replace(s, transactions=rows) if len(rows) != len(s.transactions) else s)
    return out


def _advance_parts(t: Transaction, digits: str, lent: Sequence[tuple[str, date, Decimal]]) -> list[Transaction]:
    """An installment of a card's cash advance as its principal and its cost; any other row as it is."""
    shown = _INSTALLMENT.fullmatch(t.installment)
    if t.kind is not TransactionKind.CASH_ADVANCE or _ADVANCE not in fold(t.description) or shown is None:
        return [t]
    n, count = int(shown[1]), int(shown[2])
    if not 1 <= n <= count:
        return [t]
    # The advance this installment repays: the card's, taken n - 1 months before it, the nearest such day.
    near = [(abs((add_months(day, n - 1) - t.date).days), amount) for card, day, amount in lent if card == digits]
    taken = [found for found in near if found[0] <= _ADVANCE_DAYS]
    if not taken:
        return [t]
    principal = min(taken)[1]
    share = round_half_up(principal / count)
    if n == count:
        share = principal - share * (count - 1)  # the last installment repays what rounding left
    cost = t.amount - share
    if share <= 0 or cost <= 0:
        return [t]  # the installments do not add up to more than the money lent: not this advance's
    return [
        replace(t, amount=share, kind=TransactionKind.LOAN_PRINCIPAL),
        replace(t, amount=cost, kind=TransactionKind.INTEREST_FEE, description=f"{t.description} (faiz ve vergi payı)"),
    ]


def _each_day(lo: date, hi: date) -> list[date]:
    return [lo + timedelta(days=i) for i in range((hi - lo).days + 1)]


def covered_days(statements: list[Statement]) -> dict[str, set[date]]:
    """The days an available statement covers, per account."""
    result: dict[str, set[date]] = defaultdict(set)
    for s, start, end in statement_periods(statements):
        result[s.account].update(_each_day(start, end))
    return {account: days for account, days in result.items() if days}


def installment_of(label: str) -> tuple[int, int]:
    """A card row's installment as the statement prints it: '8/12' -> (8, 12); (0, 0) for anything else."""
    number, _, count = label.partition("/")
    return (int(number), int(count)) if number.isdigit() and count.isdigit() else (0, 0)


def card_payments_after(
    transactions: Iterable[Transaction], paid: Mapping[str, "PaidCard"], card: str, cut: date
) -> list[Transaction]:
    """The payments to a card after a statement's cut date: the bank accounts' rows that paid it (paid: paid_cards),
    and the payment receipts booked on the card itself that the next statement will show."""

    def is_after(t: Transaction) -> bool:
        if t.account == card:
            return t.kind == TransactionKind.CARD_PAYMENT and t.provisional and t.date > cut
        found = paid.get(t.fingerprint)
        return found is not None and found.card == card and found.day > cut

    return [t for t in transactions if t.amount > 0 and is_after(t)]


def _owes_nothing(s: Statement) -> bool:
    """The statement leaves nothing to pay (a balance of zero or in credit) and bills no installment with more to come.
    A debit card's statement prints a sum, not a balance: it says nothing of a debt."""
    return (
        s.total is not None
        and not s.total_is_sum
        and s.total < CENT
        and not any(0 < number < count for number, count in (installment_of(t.installment) for t in s.transactions))
    )


def quiet_cards(
    statements: Sequence[Statement],
    transactions: Sequence[Transaction],
    receipts: Sequence[ReceiptLine],
    accounts: Mapping[str, Account],
    closed: Collection[str] = (),
) -> dict[str, Quiet]:
    """The credit cards that went quiet (Quiet), by account. How far time has gone is the documents' newest day (a
    statement's cut or a list's last day, a receipt's row), as for the accounts whose documents stopped (ACTIVE_DAYS):
    a statement whose cut passed more than LATE_DAYS before it is not waited for. A card quiet for longer than
    ACTIVE_DAYS is no longer followed, as any account whose documents stopped: its quiet days end there. An account the
    user closed awaits nothing anyway."""
    reach = [s.cut_date for s in statements] + [line.txn.date for line in receipts]
    if not reach:
        return {}
    as_of = max(reach)
    newest: dict[str, list[Statement]] = defaultdict(list)  # each card's statements of its newest cut, any currency
    for s in statements:
        if s.is_account or s.account not in accounts:
            continue
        found = newest[s.account]
        if not found or s.cut_date > found[0].cut_date:
            newest[s.account] = [s]
        elif s.cut_date == found[0].cut_date:
            found.append(s)
    out: dict[str, Quiet] = {}
    paid = paid_cards(transactions, statements, accounts)
    for account, last in newest.items():
        if accounts[account].type != AccountType.CREDIT_CARD or account in closed:
            continue
        cut = last[0].cut_date
        if not all(_owes_nothing(s) for s in last):  # a foreign-currency side owing anything is a debt too
            continue
        if any(t.account == account and t.date > cut for t in transactions):
            continue  # a purchase, a refund or a payment a receipt or a notice tells: the next statement shows it
        if card_payments_after(transactions, paid, account, cut):
            continue
        due = next((s for s in last if s.currency == TRY), last[0])
        skipped: list[Cut] = []
        while (as_of - (next_cut := due.cut_after(len(skipped) + 1)).day).days > LATE_DAYS and (
            next_cut.day - cut
        ).days <= ACTIVE_DAYS:
            skipped.append(next_cut)
        if skipped:
            out[account] = Quiet(account, cut, tuple(skipped))
    return out


def unmailed_cards(
    statements: Mapping[tuple, Statement],
    accounts: Mapping[str, Account],
    delivered: Mapping[tuple, set[str]],
    mailed: Mapping[str, date],
) -> set[str]:
    """The cards whose bank does not e-mail their statements: no e-mail sent within LATE_DAYS of its cut brought the
    newest one (by its key in statements, the documents that delivered it). It came as an upload, an import or through
    Telegram, or in an e-mail the user asked for weeks later (Garanti's "Geçmiş Dönem Kredi Kartı Ekstresi"): the next
    one will not come by itself either, and the user is told to download it."""
    newest: dict[str, tuple] = {}
    for key, s in statements.items():
        account = accounts.get(s.account)
        if s.is_account or account is None or account.type not in CARD_TYPES:
            continue
        if s.account not in newest or s.cut_date > statements[newest[s.account]].cut_date:
            newest[s.account] = key
    out: set[str] = set()
    for account, key in newest.items():
        cut = statements[key].cut_date
        sent = [mailed[sha] for sha in delivered.get(key, ()) if sha in mailed]
        if not any(0 <= (day - cut).days <= LATE_DAYS for day in sent):
            out.add(account)
    return out


def with_quiet(days: Mapping[str, set[date]], quiet: Mapping[str, Quiet]) -> dict[str, set[date]]:
    """The covered days, each quiet card's days without a statement added."""
    out = {account: set(covered) for account, covered in days.items()}
    for q in quiet.values():
        out.setdefault(q.account, set()).update(_each_day(*q.days))
    return out


def _coverage(days: dict[str, set[date]]) -> dict[str, dict[str, float]]:
    """Share of each calendar month covered by an available statement, per account."""
    result: dict[str, dict[str, float]] = {}
    for account, covered in days.items():
        months: dict[str, float] = {}
        first, last = min(covered), max(covered)
        y, m = first.year, first.month
        while (y, m) <= (last.year, last.month):
            length = calendar.monthrange(y, m)[1]
            n = sum(1 for d in range(1, length + 1) if date(y, m, d) in covered)
            months[f"{y:04d}-{m:02d}"] = round(n / length, 3)
            y, m = (y, m + 1) if m < 12 else (y + 1, 1)
        result[account] = months
    return result


def _stretches(days: Mapping[str, set[date]]) -> dict[str, list[tuple[date, date]]]:
    """Each account's covered days as unbroken stretches, the oldest first."""
    result: dict[str, list[tuple[date, date]]] = {}
    for account, covered in days.items():
        found: list[tuple[date, date]] = []
        for day in sorted(covered):
            if found and day - found[-1][1] == timedelta(days=1):
                found[-1] = (found[-1][0], day)
            else:
                found.append((day, day))
        result[account] = found
    return result


# --- receipts and statements ------------------------------------------------------


def _is_card_payment(t: Transaction, account: Account | None) -> bool:
    """A receipt of a payment to a credit card is booked on the card (QNB, TEB)."""
    return (
        account is not None
        and account.type in CARD_TYPES
        and t.kind in (TransactionKind.CARD_PAYMENT_NO_STATEMENT, TransactionKind.CARD_PAYMENT)
    )


class _Rows:
    """Statement rows a receipt's row can be found among; each one confirms one receipt row only."""

    def __init__(self, statements: list[Statement], accounts: dict[str, Account]):
        self.accounts = accounts
        self.by_account: dict[str, list[Transaction]] = defaultdict(list)
        self.payments: list[Transaction] = []  # card payments as bank accounts book them
        for s in statements:
            self.by_account[s.account].extend(s.transactions)
            if s.is_account:
                self.payments += [t for t in s.transactions if t.kind == TransactionKind.CARD_PAYMENT and t.amount > 0]
        self.used: set[int] = set()

    def take(self, t: Transaction, card_payment: bool) -> Transaction | None:
        lo, hi = t.date + timedelta(days=POSTING_DAYS[0]), t.date + timedelta(days=POSTING_DAYS[1])

        def near(rows, amount, extra=lambda r: True):
            found = [
                r
                for r in rows
                if id(r) not in self.used and lo <= r.date <= hi and abs(r.amount - amount) <= CENT and extra(r)
            ]
            return min(found, key=lambda r: abs((r.date - t.date).days), default=None)

        # A card statement prints the payment as a credit; the paying account's list books it as money out.
        match = near(self.by_account.get(t.account, []), -t.amount if card_payment else t.amount)
        if match is None and card_payment:
            card = self.accounts[t.account]

            def may_pay(r: Transaction) -> bool:
                named = cards_named(r, self.accounts)
                return card.id in named or (not named and self.accounts[r.account].bank == card.bank)

            match = near(self.payments, t.amount, may_pay)
        if match is not None:
            self.used.add(id(match))
        return match

    def take_charges(self, lines: Sequence[ReceiptLine]) -> None:
        """What the bank charged for a transfer a statement shows, the fee and its tax (BSMV): a statement may print
        two rows where the receipt has one (İş Bankası's havale), or one where it has two. The charges of the day it
        booked the transfer that add up to the receipt's confirm them. A list downloaded that very day does not cover
        the days a fee may still be booked on, so they would otherwise wait as PROVISIONAL and count twice."""
        days = {line.match.date for line in lines if line.match is not None}
        waiting: dict[str, list[ReceiptLine]] = defaultdict(list)
        for line in lines:
            if line.status is not CONFIRMED and line.txn.kind is TransactionKind.INTEREST_FEE:
                waiting[line.txn.account].append(line)
        for account, charges in waiting.items():
            total = sum((line.txn.amount for line in charges), Decimal(0))
            booked = [
                r
                for r in self.by_account.get(account, [])
                if id(r) not in self.used and r.date in days and r.kind is TransactionKind.INTEREST_FEE
            ]
            for found in (rows for n in (1, 2) for rows in combinations(booked, n)):
                if sum((r.amount for r in found), Decimal(0)) == total:
                    self.used.update(id(r) for r in found)
                    fee = max(found, key=lambda r: r.amount)
                    for line in charges:
                        line.status, line.match = CONFIRMED, fee
                    break


def settle_receipts(
    receipts: dict[str, list[Transaction]],
    statements: list[Statement],
    accounts: dict[str, Account],
    days: dict[str, set[date]],
    closed: Collection[str] = (),
) -> list[ReceiptLine]:
    """What the statements say about each receipt row (see the module docstring). closed: the accounts the user
    closed, whose next statement never comes.

    A receipt keeps its status as a whole once one of its rows is found: a statement may print a
    transfer's fee and tax as one row, two rows or on another day."""
    rows = _Rows(statements, accounts)
    newest = max((s.cut_date for s in statements), default=None)
    lines = []
    for key, group in receipts.items():
        settled = []
        for t in group:
            account = accounts.get(t.account)
            covered = days.get(t.account, set())
            card_payment = _is_card_payment(t, account)
            if card_payment and covered and t.date >= min(covered):
                t.kind = TransactionKind.CARD_PAYMENT  # the card's statements show the purchases it pays for
            native = t.amount
            match = rows.take(t, card_payment)
            if match is not None:
                settled.append(ReceiptLine(t, key, CONFIRMED, native, match))
                continue
            window = [t.date + timedelta(days=n) for n in range(POSTING_DAYS[0], POSTING_DAYS[1] + 1)]
            if not covered or t.date < min(covered):
                status = NO_STATEMENT
            elif all(d in covered for d in window):
                status = NOT_ON_STATEMENT
            elif window[-1] > max(covered) and (newest - max(covered)).days <= ACTIVE_DAYS and t.account not in closed:
                status = PROVISIONAL  # the next statement may still show it
            else:
                status = NO_STATEMENT  # a gap between two statements: a document is missing
            settled.append(ReceiptLine(t, key, status, native))
        if any(line.status == CONFIRMED for line in settled):
            rows.take_charges(settled)
            for line in settled:
                if line.status == NOT_ON_STATEMENT:
                    line.status = CONFIRMED
        lines += settled
    for seam in seams(statements):
        _between_lists(seam, lines)
    return lines


def name_from_receipts(lines: Sequence[ReceiptLine]) -> None:
    """A receipt names the other side of a transfer; an account list often prints the receiving bank alone ("TÜRKIYE
    CUMHURIYETI ZIRAAT BANKASI A.Ş.", TEB's and Vakıfbank's FAST rows). The confirmed receipt's row does not count
    (the statement's does) and would take that name out of the ledger with it, so the row it confirms takes it: the
    money is then told from the user's own transfer, a person's name reaches the rules, and _resolve_transfers works
    on the surer sign. A row that already names someone keeps its own name."""
    for line in lines:
        row, match = line.txn, line.match
        if line.status != CONFIRMED or match is None or match.counterparty or not row.counterparty:
            continue
        match.counterparty = row.counterparty
        match.description += f" (→ {row.counterparty})"


def _between_lists(seam: Seam, lines: Sequence[ReceiptLine]) -> None:
    """The receipt rows of the seam's account that no list shows and that the bank may have booked on the seam's day
    (POSTING_DAYS), when they make up to the cent what moved after the earlier list was taken: then that is what they
    are. They count as rows no list shows (NO_STATEMENT): not a look (NOT_ON_STATEMENT), as the earlier list does not
    cover the hours they came in, nor waiting for a list (PROVISIONAL), as the later list's balance holds them."""
    near = [
        line
        for line in lines
        if line.txn.account == seam.earlier.account
        and line.status is not CONFIRMED
        and line.txn.date + timedelta(days=POSTING_DAYS[0]) <= seam.day
        and seam.day <= line.txn.date + timedelta(days=POSTING_DAYS[1])
    ]
    if near and abs(sum((line.native for line in near), Decimal(0)) - seam.moved) <= CENT:
        for line in near:
            line.status = NO_STATEMENT


# --- balances -------------------------------------------------------------------

# The accounts whose balance below zero is a debt in use: an overdraft account's credit (KMH), a card's, a loan's.
_OWING = (AccountType.OVERDRAFT, AccountType.LOAN, *CARD_TYPES)


def _native(t: Transaction) -> Decimal:
    """A row's amount in its account's currency: the ledger turns a foreign account's rows into TL (_to_tl)."""
    return t.reason.native if t.reason.native is not None else t.amount


def _day_ends(s: Statement) -> Iterable[Decimal]:
    """A list's balance at the end of each day it has rows on, from its opening balance (as it prints it, else its
    closing balance before its rows): what its running balance column prints at the day's last row."""
    if s.previous is not None:
        balance = s.previous
    elif s.total is not None:
        balance = s.total + sum((_native(t) for t in s.transactions), Decimal(0))
    else:
        return
    by_day: dict[date, Decimal] = defaultdict(Decimal)
    for t in s.transactions:
        by_day[t.date] += _native(t)
    for day in sorted(by_day):
        balance -= by_day[day]
        yield balance


def shown_below_zero(ds: Dataset, account: str) -> bool:
    """Whether a document shows the account's balance below zero (a current account whose overdraft is in use): a
    list's opening, closing or month-end balance or its balance at a day's end, or a notice's balance after its row."""
    for s in ds.statements:
        if s.account != account:
            continue
        printed = [s.previous, s.total, *s.balances.values()]
        if any(value is not None and value < 0 for value in printed) or (
            s.is_account and any(balance < 0 for balance in _day_ends(s))
        ):
            return True
    return any(
        line.txn.account == account and line.txn.balance is not None and line.txn.balance < 0 for line in ds.receipts
    )


def untold_in(ds: Dataset, account: str, balance: Decimal) -> Decimal:
    """The money that came into an account before it paid out more than it held, which no document tells yet: how far
    below zero its balance is as the documents tell it (its newest printed balance moved by the receipts and notices
    after it), on an account that cannot go below zero. A bank pays out no more than an account holds, but the notices
    tell only some movements: Garanti's only the transfers out above an amount, none for an FX sale or a transfer in.
    Zero for an account whose balance below zero is a debt in use (an overdraft's credit, a card's, a loan's) and for
    one a document shows below zero (a current account whose overdraft is in use)."""
    if balance >= 0:
        return Decimal(0)
    found = ds.accounts.get(account)
    if found is None or found.type in _OWING or shown_below_zero(ds, account):
        return Decimal(0)
    return -balance


# --- own accounts and transfers -----------------------------------------------


def masked_as(masked: str, name: str) -> bool:
    """Whether a folded name masked but for the first letters of its words ("OR**** KU******", Vakıfbank's and
    Garanti's notices) can be the folded name: as many words, each starting with the letters shown. Another masked
    name agrees when every word shows the same start. One letter a word could be a relative's name: two are needed."""
    shown, words = [w.split("*", 1)[0] for w in masked.split()], name.split()
    if len(shown) < 2 or len(shown) != len(words) or any(len(s) < 2 for s in shown):
        return False
    if "*" in name:
        others = [w.split("*", 1)[0] for w in words]
        return all(a.startswith(b) or b.startswith(a) for a, b in zip(shown, others, strict=True))
    return all(w.startswith(s) for s, w in zip(shown, words, strict=True))


# An account number a row prints after its branch ("1234/0123456", İş Bankası); a date ("04/12/2026") is none.
_AFTER_BRANCH = re.compile(r"\d+[/-]\d{6,}")


class Own:
    """The user's names and account numbers, to recognise transfers between own accounts."""

    def __init__(self, names: list[str], accounts: dict[str, Account]):
        variants = set()
        self.whole: list[list[str]] = []  # every name as given, word by word
        for name in names:
            parts = fold(name).split()
            if len(parts) >= 2:
                self.whole.append(parts)
                variants.add(" ".join(parts))
                variants.add(f"{parts[0]} {parts[-1]}")  # ORNEK SOYADOGLU
                variants.add(f"{parts[0][0]}.{parts[1]} {parts[-1]}" if len(parts) > 2 else "")
        self.names = {v for v in variants if v}
        self.numbers = {
            re.sub(r"\D", "", a.number)
            for a in accounts.values()
            if a.type not in (*CARD_TYPES, AccountType.LOAN) and len(re.sub(r"\D", "", a.number)) >= 6
        }

    def is_self(self, who: str) -> bool:
        f = fold(who)
        if "*" in f:
            # Banks mask the whole name as the account holds it, so the short variants are not tried: "Ör**** Ku****"
            # of a two-word name is somebody else's when the user's name has three words.
            return any(masked_as(f, " ".join(parts)) for parts in self.whole)
        return bool(f) and any(f == n or f.startswith(n + " ") or f.endswith(" " + n) for n in self.names)

    def mentions_own_account(self, text: str) -> bool:
        """Whether a row names one of the user's accounts by its number. TEB names the receiving account even on the
        receiving side ("222333444 no.lu hesaba gönderilmiştir"), so the row's own number counts too. İş Bankası
        prints the other account after its branch ("1234/0123456 HESAPTAN …"), as its accounts are numbered
        ("1234-0123456")."""
        printed = [*re.findall(r"\d{6,}", text), *_AFTER_BRANCH.findall(text)]
        digits = {re.sub(r"\D", "", d).lstrip("0") for d in printed}
        own = {n.lstrip("0") for n in self.numbers}
        return any(d in own or any(d.endswith(n) for n in own) for d in digits)


_BANK_NOISE = {"TURKIYE", "TURK", "BANKASI", "BANK", "A.S.", "A.S", "T.A.O.", "T.A.O", "CUMHURIYETI", "VE"}
# Receiver bank as printed in a transfer row -> bank name used for accounts.
_BANK_NAMES = (
    ("GARANTI", "Garanti BBVA"),
    ("IS BANKASI", "İş Bankası"),
    ("QNB", "QNB"),
    ("FINANSBANK", "QNB"),
    ("EKONOMI", "TEB"),
    ("VAKIFLAR", "Vakıfbank"),
)


def _bank_key(text: str) -> str:
    return "".join(w for w in fold(text).split() if w not in _BANK_NOISE)


def _bank_named(printed: str) -> str:
    """The name accounts give the bank a transfer row prints ("TÜRKIYE GARANTI BANKASI A.Ş." → "Garanti BBVA"), or ""
    for a bank the table does not know."""
    folded = fold(printed)
    return next((name for key, name in _BANK_NAMES if key in folded), "")


def _bank_only(t: Transaction) -> bool:
    """TEB prints only the receiver's bank ("TÜRKIYE GARANTI BANKASI A.Ş.") for outgoing transfers."""
    return bool(re.fullmatch(r"[A-ZÇĞİÖŞÜ .]+(?:A\.Ş\.|T\.A\.O\.?)", t.description.strip()))


def _printed_receiver_bank(t: Transaction) -> str:
    """The receiver's bank as an outgoing row prints it: the whole description on TEB, the part before the name in
    "… hesabından <bank> <name> hesabına" elsewhere; "" when the row does not say."""
    m = re.search(r"hesabından\s+(.+?(?:A\.Ş\.|T\.A\.O\.?))\s+.+?\s+hesabına", t.description)
    if m:
        return m[1]
    return t.description if _bank_only(t) else ""


def _receiver_bank(t: Transaction) -> str:
    """Bank of the receiver, as a key to compare rows by."""
    return _bank_key(_printed_receiver_bank(t))


def _at_bank(printed: str, account: Account) -> bool:
    """Whether account is at the bank a transfer row prints: by the table's name, else by the words left of both names
    once "Türkiye", "Bankası", "A.Ş." and the like are taken off ("ZIRAAT" of "Ziraat Bankası")."""
    named = _bank_named(printed)
    if named:
        return account.bank == named
    key, own = _bank_key(printed), _bank_key(account.bank)
    return bool(key and own) and (key in own or own in key)


def _bank_fits(out: Transaction, to: str, accounts: Mapping[str, Account]) -> bool:
    """Whether an account or a card (to) can be where the outgoing side says the money went: a row that names the
    receiver's bank pairs only with an account at that bank. TEB prints only the bank, so of two transfers of one
    amount on one day to two banks, the one to the first is not the one that reached an account at the second."""
    printed = _printed_receiver_bank(out)
    if not printed:
        return True
    account = accounts.get(to)
    return account is not None and _at_bank(printed, account)


# TEB names the account a transfer went to: "12345678 no.lu hesaba gönderilmiştir".
_TO_ACCOUNT = re.compile(r"(\d{6,})\s+no\.?\s*lu\s+hesaba", re.IGNORECASE)


def _named_receiver(out: Transaction, accounts: Mapping[str, Account]) -> str | None:
    """The documented account an outgoing row names as the one the money went to (TEB's "12345678 no.lu hesaba"), as
    the numbers compare when the bank prints them with leading zeros or a branch before them; None when it names no
    other account the documents know."""
    found = _TO_ACCOUNT.search(out.description)
    if not found:
        return None
    printed = found[1].lstrip("0")
    for key, account in accounts.items():
        number = re.sub(r"\D", "", account.number).lstrip("0")
        if key != out.account and len(number) >= 6 and printed.endswith(number):
            return key
    return None


def _goes_to(out: Transaction, to: str, accounts: Mapping[str, Account]) -> bool:
    """Whether an account or a card (to) can be where the outgoing side says the money went: the account it names,
    else an account at the bank it names (_bank_fits). TEB names both sides of a transfer between two TEB accounts by
    the receiving account; another own account's side of the same amount that day is another transfer's."""
    named = _named_receiver(out, accounts)
    if named is not None and to != named:
        return False
    return _bank_fits(out, to, accounts)


def sent_after(ds: Dataset, account: str, day: date) -> list[tuple[Transaction, bool]]:
    """Own transfers after day that another account's documents tell left for this account, or for an account at its
    bank, whose other side no document shows: a balance of day does not hold them. (row, True) when the row names this
    account ("<number> no.lu hesaba"), (row, False) when it names only the bank, which may hold other accounts."""
    target = ds.accounts[account]
    if target.type not in _BANK_ACCOUNTS:
        return []
    found: list[tuple[Transaction, bool]] = []
    for t in ds.transactions:
        if t.account == account or t.date <= day or t.amount <= 0:
            continue
        source = ds.accounts.get(t.account)
        if t.kind is not TransactionKind.OWN_TRANSFER or t.reason.pair or t.reason.card or source is None:
            continue
        if source.currency != target.currency:
            continue
        named = _TO_ACCOUNT.search(t.description)
        if named:
            if named[1] == target.number:
                found.append((t, True))
            continue
        printed = _printed_receiver_bank(t)
        if printed and _at_bank(printed, target):
            found.append((t, False))
    return found


# A deposit earns no more than this a year: how far a transfer out of it may go beyond its newest balance (drawn), and
# the most an interest posting may pay for the balances that earned it (forecast.earned).
MOST_INTEREST = Decimal("0.6")
# A balance older than this, before a transfer, says too little about the day to tell where the transfer came from.
_DRAWN_WITHIN = 31


def _names_itself(t: Transaction, accounts: Mapping[str, Account]) -> bool:
    """Whether a row names its own account as where the money went: the receiving side of a TEB transfer between a
    customer's own accounts ("12345678 no.lu hesaba gönderilmiştir"), which does not name the account it came from."""
    found = _TO_ACCOUNT.search(t.description)
    account = accounts.get(t.account)
    if not found or account is None:
        return False
    number = re.sub(r"\D", "", account.number).lstrip("0")
    return len(number) >= 6 and found[1].lstrip("0").endswith(number)


def drawn(ds: Dataset) -> dict[str, list[Transaction]]:
    """Own transfers into an account whose other side no document shows, by the own account they must have left. TEB
    writes a transfer between a customer's own accounts as "<receiving account> no.lu hesaba gönderilmiştir" on both
    sides, so the receiving side names itself, not the sender. When one and only one other account at that bank, in
    that currency, whose balance is known only from before the transfer (within _DRAWN_WITHIN days), could have paid it,
    the money left that account and its balance no longer holds it (start_of). An account pays no more than its balance:
    a deposit also what it may have earned since (MOST_INTEREST), an overdraft nothing beyond it, as its credit line
    is not known. The larger transfers of a day are placed first, and each leaves its account that much less."""
    rows = sorted(
        (
            t
            for t in ds.transactions
            if t.kind is TransactionKind.OWN_TRANSFER
            and t.amount < 0
            and not t.reason.pair
            and _names_itself(t, ds.accounts)
        ),
        key=lambda t: (t.date, t.amount),  # money in is below zero: the largest first within a day
    )
    starts: dict[str, Start | None] = {}
    left: dict[str, Decimal] = {}  # what each account still holds once the transfers placed on it are taken off
    found: dict[str, list[Transaction]] = defaultdict(list)
    for t in rows:
        to = ds.accounts[t.account]
        fits: list[str] = []
        for key, a in ds.accounts.items():
            if key == t.account or a.bank != to.bank or a.currency != to.currency or a.type not in _BANK_ACCOUNTS:
                continue
            if key in ds.closed and ds.closed[key] < t.date:
                continue  # closed before the transfer
            if key not in starts:
                starts[key] = _documented_start(ds, key)
            start = starts[key]
            if start is None or not 0 < (t.date - start.through).days <= _DRAWN_WITHIN:
                continue
            balance = left.setdefault(key, start.balance)
            days = (t.date - start.through).days
            earned = balance * MOST_INTEREST * days / 365 if a.type is AccountType.DEPOSIT and balance > 0 else 0
            if balance + earned >= -t.amount:
                fits.append(key)
        if len(fits) == 1:
            left[fits[0]] = max(left[fits[0]] + t.amount, Decimal(0))
            found[fits[0]].append(t)
    return found


def _free_card_payments(
    card_txns: list[Transaction], account_txns: list[Transaction], accounts: Mapping[str, Account]
) -> list[Transaction]:
    """Card payments seen on a card statement but not as a card-payment row of any account: paid by a transfer from
    another bank, so they can pair with that transfer. A payment an account's row made is one card's alone: another
    card paid as much on the same day by a transfer is still free."""
    sides = own_sides([*card_txns, *account_txns], accounts)
    return [t for t in card_txns if t.kind == TransactionKind.CARD_PAYMENT and t.fingerprint not in sides]


def cards_named(t: Transaction, accounts: Mapping[str, Account]) -> set[str]:
    """The cards whose last digits a row prints ("5555 66** **** 1234 NO.LU KARTA ÖDEME")."""
    return {a.id for a in accounts.values() if a.type in CARD_TYPES and a.number and a.number[-4:] in t.description}


# A card's number as a payment's row prints it: "545616******1234", "5555 66** **** 1234", "4543****1234".
_CARD_NUMBER = re.compile(r"\*[* ]*\d{4}(?!\d)")


def names_a_card(t: Transaction, accounts: Mapping[str, Account]) -> tuple[bool, set[str]]:
    """(whether a payment's row says which card it paid, the documented cards it says): (True, none) for the number
    of a card no document tells of."""
    named = cards_named(t, accounts)
    return bool(named) or _CARD_NUMBER.search(t.description) is not None, named


def own_sides(rows: Iterable[Transaction], accounts: Mapping[str, Account]) -> dict[str, Transaction]:
    """Each row of money moved between the user's own accounts and cards, by its fingerprint, with the row of its other
    side, when the documents show both: an own transfer's as the ledger paired them, and a card's payment on the
    account's list and on the card's statement, of one amount a few days apart: a card of the paying account's bank
    first, then the closest. A payment that names its card is that card's alone, and is paired first: two cards may be
    paid the same amount on one day."""
    own = {
        t.fingerprint: t
        for t in rows
        if t.fingerprint and t.kind in (TransactionKind.OWN_TRANSFER, TransactionKind.CARD_PAYMENT)
    }
    found = {
        t.fingerprint: own[t.reason.pair]
        for t in own.values()
        if t.kind is TransactionKind.OWN_TRANSFER and t.reason.pair in own
    }
    paid = [t for t in own.values() if t.kind is TransactionKind.CARD_PAYMENT and t.fingerprint not in found]
    to_cards: defaultdict[Decimal, list[Transaction]] = defaultdict(list)
    for t in paid:
        if t.amount < 0:
            to_cards[-t.amount].append(t)
    outgoing = [(t, *names_a_card(t, accounts)) for t in paid if t.amount > 0]
    for out, says, named in sorted(outgoing, key=lambda found: (not found[1], found[0].date)):
        fits = [
            inc
            for inc in to_cards[out.amount]
            if inc.account != out.account and _in_transfer_days(out, inc) and (not says or inc.account in named)
        ]
        if fits:
            bank = _bank_of(out, accounts)
            best = min(fits, key=lambda inc: (_bank_of(inc, accounts) != bank, abs((inc.date - out.date).days)))
            to_cards[out.amount].remove(best)
            found[out.fingerprint], found[best.fingerprint] = best, out
    return found


def _bank_of(t: Transaction, accounts: Mapping[str, Account]) -> str:
    account = accounts.get(t.account)
    return account.bank if account is not None else ""


class PaidCard(NamedTuple):
    """The card a payment went to, and the day it counts from there: the one the card's own statement books it on,
    else the paying row's."""

    card: str
    day: date


@dataclass
class _Ask:
    """What a card's statement asks, and still does once the payments told so far are taken off it."""

    card: str
    cut: date
    due: date
    total: Decimal
    minimum: Decimal | None

    def is_exactly(self, amount: Decimal) -> bool:
        return amount in (self.total, self.minimum)

    def take(self, amount: Decimal) -> None:
        self.total -= amount
        if self.minimum is not None:
            self.minimum = max(self.minimum - amount, Decimal(0))


class _CardBook:
    """What the credit cards' statements ask and which payment went to which card (paid), worked out together: a row
    that names no card is told by what the cards still ask."""

    def __init__(
        self, rows: Iterable[Transaction], statements: Iterable[Statement], accounts: Mapping[str, Account]
    ) -> None:
        self.accounts = accounts
        self.cards = [a.id for a in accounts.values() if a.type == AccountType.CREDIT_CARD]
        self.asks: dict[str, list[_Ask]] = {card: [] for card in self.cards}
        for s in sorted(statements, key=lambda s: s.cut_date):
            if s.account in self.asks and s.currency == TRY and s.total is not None:
                due = s.due_date or s.cut_date + timedelta(days=DUE_AFTER)
                self.asks[s.account].append(_Ask(s.account, s.cut_date, due, s.total, s.minimum_payment))
        self.paid: dict[str, PaidCard] = {}
        rows = list(rows)
        sides = own_sides(rows, accounts)
        unsaid: list[tuple[Transaction, list[str], bool]] = []
        for t in rows:
            source = accounts.get(t.account)
            if t.amount <= 0 or not t.fingerprint or source is None:
                continue
            if source.type in CARD_TYPES:
                if t.kind in CARD_PAYMENTS:  # a receipt is booked on the card it paid
                    self._take(t.account, t)
                continue
            other = sides.get(t.fingerprint)
            if other is not None and other.account in self.asks:
                self._pay(t, other.account, other.date)
            elif t.reason.card in self.asks:
                self._pay(t, t.reason.card, t.date)
            elif t.kind in CARD_PAYMENTS:
                may, is_one = self._may_pay(t, source)
                if is_one and len(may) == 1:
                    self._pay(t, may[0], t.date)
                else:
                    unsaid.append((t, may, is_one))
        for t, may, is_one in sorted(unsaid, key=lambda found: found[0].date):
            asking = [ask for card in may if (ask := self._asked_on(card, t.date)) is not None]
            fits = [ask for ask in asking if ask.is_exactly(t.amount)]
            if not fits and is_one:
                fits = [ask for ask in asking if ask.total >= t.amount]
            if fits:
                self._pay(t, min(fits, key=lambda ask: ask.due).card, t.date)

    def _may_pay(self, t: Transaction, source: Account) -> tuple[list[str], bool]:
        """(the cards a card payment's row may have paid, whether it paid one of them), by what it prints: those it
        names; else those at the bank it names as the receiver's, or at the paying account's own; and with no card
        there any card, which it need not have paid."""
        says, named = names_a_card(t, self.accounts)
        if says:
            return [card for card in self.cards if card in named], True
        if printed := _printed_receiver_bank(t):
            return [card for card in self.cards if _at_bank(printed, self.accounts[card])], True
        at_bank = [card for card in self.cards if self.accounts[card].bank == source.bank]
        return (at_bank, True) if at_bank else (self.cards, False)

    def _asked_on(self, card: str, day: date) -> _Ask | None:
        """The statement a payment of that day pays: the newest cut before it."""
        return next((ask for ask in reversed(self.asks[card]) if ask.cut < day), None)

    def _take(self, card: str, t: Transaction) -> None:
        if card in self.asks and (ask := self._asked_on(card, t.date)) is not None:
            ask.take(t.amount)

    def _pay(self, t: Transaction, card: str, day: date) -> None:
        self.paid[t.fingerprint] = PaidCard(card, day)
        self._take(card, t)

    def find_asked(self, t: Transaction) -> str:
        """The card a transfer without another side paid: one it can have reached (_goes_to) whose newest statement
        still asks exactly as much, its balance or its minimum payment, up to LATE_DAYS after its due date. "" for
        none. Only the newest: an older statement's payment is on the card's next one, which pairs with it."""
        fits = [
            asks[-1]
            for card, asks in self.asks.items()
            if asks
            and asks[-1].is_exactly(t.amount)
            and asks[-1].cut < t.date <= asks[-1].due + timedelta(days=LATE_DAYS)
            and _goes_to(t, card, self.accounts)
        ]
        if not fits:
            return ""
        found = min(fits, key=lambda ask: ask.due)
        found.take(t.amount)
        return found.card


def paid_cards(
    rows: Iterable[Transaction], statements: Iterable[Statement], accounts: Mapping[str, Account]
) -> dict[str, PaidCard]:
    """The credit card each payment of a bank account went to, by the payment's fingerprint (docs/domain/ledger.md,
    "Hangi kart ödendi"), the surest sign first:

    * the card whose own statement shows the payment (own_sides: a transfer from another bank too), or whose newest
      statement asks exactly as much as a transfer without another side brought (Reason.card);
    * the card whose last digits the row prints; a row that prints the number of a card no document tells of paid none
      of these;
    * the only card at the bank: the one the row names as the receiver's, else the paying account's own;
    * of several cards there, the one whose statement of that day still asks exactly as much, its balance or its
      minimum payment; else, of those that ask at least as much, the one due first;
    * for a bank without a card, any card whose statement asks exactly as much.

    A payment none of these tells is not in it."""
    return _CardBook(rows, statements, accounts).paid


def _in_transfer_days(out: Transaction, inc: Transaction) -> bool:
    return TRANSFER_DAYS[0] <= (inc.date - out.date).days <= TRANSFER_DAYS[1]


def _pair_open(
    rows: list[Transaction], pool: list[Transaction], paired: set[int], accounts: dict[str, Account]
) -> None:
    """Pair each open row with an opposite row of the same amount in another own account from pool, the closest in
    time within TRANSFER_DAYS, in the account or at the bank the outgoing side names, if it names one (_goes_to): both
    are an own transfer, each naming the other."""
    for t in sorted(rows, key=lambda x: x.date):
        if t.kind != TransactionKind.TRANSFER_CANDIDATE or id(t) in paired:
            continue
        best, best_gap = None, 0
        for other in pool:
            if other is t or id(other) in paired or other.account == t.account or abs(other.amount + t.amount) > CENT:
                continue
            out, inc = (t, other) if t.amount > 0 else (other, t)
            gap = abs((inc.date - out.date).days)
            fits = _in_transfer_days(out, inc) and _goes_to(out, inc.account, accounts)
            if fits and (best is None or gap < best_gap):
                best, best_gap = other, gap
        if best:
            t.kind = best.kind = TransactionKind.OWN_TRANSFER
            paired.update((id(t), id(best)))
            t.reason = replace(t.reason, transfer=TransferStep.PAIRED, pair=best.fingerprint)
            best.reason = replace(best.reason, transfer=best.reason.transfer or TransferStep.PAIRED, pair=t.fingerprint)


def _pair_own_sides(
    found: list[Transaction], pool: list[Transaction], paired: set[int], accounts: dict[str, Account]
) -> None:
    """Pair the outgoing sides of transfers between own accounts that name the user or an own account with the side
    the money came in on, from pool: the sides found by name the same way, or the cards' own payment rows. They were
    found by name, so each is known for an own transfer but not where the money went. An outgoing side takes the
    incoming one of the same amount in another account, the closest in time within TRANSFER_DAYS, in the account or at
    the bank it names, if it names one (_goes_to)."""
    incoming = sorted((t for t in pool if t.amount < 0), key=lambda x: x.date)
    for out in sorted((t for t in found if t.amount > 0 and id(t) not in paired), key=lambda x: x.date):
        best, best_gap = None, 0
        for inc in incoming:
            if id(inc) in paired or inc.account == out.account or abs(inc.amount + out.amount) > CENT:
                continue
            gap = abs((inc.date - out.date).days)
            fits = _in_transfer_days(out, inc) and _goes_to(out, inc.account, accounts)
            if fits and (best is None or gap < best_gap):
                best, best_gap = inc, gap
        if best:
            paired.update((id(out), id(best)))
            best.kind = TransactionKind.OWN_TRANSFER
            out.reason = replace(out.reason, pair=best.fingerprint)
            best.reason = replace(
                best.reason, transfer=best.reason.transfer or TransferStep.PAIRED, pair=out.fingerprint
            )


def _pay_what_cards_ask(
    found_by_name: list[Transaction],
    still_open: list[Transaction],
    txns: list[Transaction],
    statements: list[Statement],
    accounts: dict[str, Account],
) -> None:
    """The transfers without another side that paid a card whose next statement is not in yet: as much, to the cent,
    as a card's newest statement asks, in its days (_CardBook.find_asked). The row names the user, or only the bank
    the card is at; once the card's next statement shows the payment, the two sides pair as any other own transfer's,
    so the row keeps its kind. Without it the card would be asked for again, on the day it was paid."""
    book = _CardBook(txns, statements, accounts)
    named = [t for t in found_by_name if t.reason.transfer is TransferStep.OWN_NAME and not t.reason.pair]
    open_ = [t for t in still_open if t.kind == TransactionKind.TRANSFER_CANDIDATE and _printed_receiver_bank(t)]
    for t in sorted([*named, *open_], key=lambda t: t.date):
        if t.amount <= 0 or not (card := book.find_asked(t)):
            continue
        t.kind = TransactionKind.OWN_TRANSFER
        t.reason = replace(t.reason, transfer=t.reason.transfer or TransferStep.CARD_ASKED, card=card)


def _resolve_transfers(
    txns: list[Transaction],
    own: Own,
    categorizer: Categorizer,
    statements: list[Statement],
    accounts: dict[str, Account],
    card_payments: list[Transaction],
) -> None:
    candidates = [t for t in txns if t.kind == TransactionKind.TRANSFER_CANDIDATE]
    found_by_name: list[Transaction] = []  # own transfers whose other side may still be open
    open_: list[Transaction] = []  # rows that name nobody: the other side may be in another own account
    strangers: list[Transaction] = []  # rows that name someone else, whom no rule names
    for t in candidates:
        if own.is_self(t.counterparty) or own.mentions_own_account(t.description):
            t.kind = TransactionKind.OWN_TRANSFER
            step = TransferStep.OWN_NAME if own.is_self(t.counterparty) else TransferStep.OWN_ACCOUNT
            t.reason = replace(t.reason, transfer=step)
            found_by_name.append(t)
        elif categorizer.resolve_kind(t):
            t.reason = replace(t.reason, transfer=TransferStep.RULE)  # a rule named the receiver/sender: rent, ...
        elif t.counterparty:
            # "<name> den gelen havale": the money came from that person, or went to them. It is no side of a transfer
            # between own accounts, however well its amount and day fit one: otherwise someone's payment into an account
            # could take the place of an own FAST that reached another account at the same bank.
            strangers.append(t)
        else:
            open_.append(t)

    # The surer signs first. Two sides that both name the user pair with each other, and an open row with an opposite
    # one that names the user (in another own account, within days): a payment that only looks like a named one must
    # take neither, nor may a stranger's payment of the same amount. A transfer in the user's name may have paid a card
    # at another bank, whose statement shows it.
    paired: set[int] = set()
    _pair_own_sides(found_by_name, found_by_name, paired, accounts)
    _pair_open(open_, found_by_name, paired, accounts)
    _pair_own_sides(found_by_name, card_payments, paired, accounts)

    # Same receiver bank and amount as a named payment: "YAPI VE KREDI BANKASI A.Ş. -21.000"
    # on one account is the rent that another account pays to the landlord by name.
    known: dict[tuple, Transaction] = {}
    for t in candidates:
        if (
            t.kind not in (TransactionKind.TRANSFER_CANDIDATE, TransactionKind.OWN_TRANSFER)
            and t.amount > 0
            and t.counterparty
        ):
            bank = _receiver_bank(t)
            if bank:
                known[(bank, round(t.amount))] = t
    still_open = []
    for t in open_:
        if t.kind != TransactionKind.TRANSFER_CANDIDATE:
            continue  # paired above
        bank = _receiver_bank(t) if t.amount > 0 and not t.counterparty else ""
        like = known.get((bank, round(t.amount))) if bank else None
        if like:
            t.kind, t.category, t.merchant, t.counterparty = like.kind, like.category, like.merchant, like.counterparty
            t.description += f" (→ {like.counterparty})"
            t.reason = replace(like.reason, transfer=TransferStep.LIKE_NAMED, pair=like.fingerprint)
        else:
            still_open.append(t)

    # The rest: an open row matched by an opposite open row, or by a card's payment, in another own account.
    _pair_open(still_open, still_open + card_payments, paired, accounts)
    # A card's payment before the card's next statement shows it.
    _pay_what_cards_ask(found_by_name, still_open, txns, statements, accounts)

    # A bank-only payment to a bank where the user has an account, on a date none of
    # that bank's statements cover, most likely went to that own account.
    covered: dict[str, list] = defaultdict(list)
    for s in statements:
        if s.is_account and s.account in accounts:
            covered[accounts[s.account].bank].append((s.start, s.cut_date))
    for t in still_open:
        if t.kind != TransactionKind.TRANSFER_CANDIDATE or t.amount <= 0 or not _bank_only(t):
            continue
        bank = _bank_named(t.description)
        if bank in covered and not any(a <= t.date <= b for a, b in covered[bank]):
            t.kind = TransactionKind.OWN_TRANSFER
            t.description += " (muhtemelen kendi hesabınıza)"
            t.reason = replace(t.reason, transfer=TransferStep.UNCOVERED_BANK)

    for t in [*still_open, *strangers]:
        if t.kind == TransactionKind.TRANSFER_CANDIDATE:
            income = t.amount < 0
            t.kind = TransactionKind.INCOME if income else TransactionKind.P2P_TRANSFER
            t.reason = replace(t.reason, transfer=TransferStep.INCOME if income else TransferStep.PERSON)


# --- foreign currency -------------------------------------------------------------

_RATE = re.compile(r"\b(USD|EUR|GBP)\s*:\s*(\d+(?:[.,]\d+)?)")
_RATE_VAKIF = re.compile(r"\(([\d.,]+)\s*(USD|EUR|GBP) karşılığı\)\)\s*\(İşlem Kuru\s*:\s*([\d.,]+)\)")


def _rates(txns: list[Transaction]) -> dict[str, list[tuple[date, Decimal]]]:
    rates: dict[str, list] = defaultdict(list)
    for t in txns:
        for cur, value in _RATE.findall(t.description):
            rates[cur].append((t.date, Decimal(value.replace(",", "."))))
        m = _RATE_VAKIF.search(t.description)
        if m:
            rates[m[2]].append((t.date, Decimal(m[3].replace(".", "").replace(",", "."))))
    return rates


def nearest(
    rates: Mapping[str, Sequence[tuple[date, Decimal]]], currency: str, day: date
) -> tuple[date, Decimal] | None:
    """The TL rate of currency the documents print nearest to day, with the day it was printed for; None when they
    print none."""
    known = rates.get(currency)
    return min(known, key=lambda r: abs((r[0] - day).days)) if known else None


def nearest_rate(rates: Mapping[str, Sequence[tuple[date, Decimal]]], currency: str, day: date) -> Decimal | None:
    """The TL rate of currency the documents print nearest to day; None when they print none."""
    found = nearest(rates, currency, day)
    return found[1] if found else None


@dataclass(frozen=True, slots=True)
class PrintedRate:
    """The rate a bank prints on a row of its own: a currency bought or sold for TL."""

    currency: str
    rate: Decimal  # TL for one unit
    amount: Decimal | None  # the foreign amount, where the row prints it beside the rate (Vakıfbank's "karşılığı")


def _turkish_number(text: str) -> Decimal:
    """A number as Vakıfbank prints it: "1.234,56" is Decimal("1234.56")."""
    return Decimal(text.replace(".", "").replace(",", "."))


def printed_rate(t: Transaction) -> PrintedRate | None:
    """The bank's rate t's description prints: Vakıfbank's "(100,00 EUR karşılığı)) (İşlem Kuru : 36,50)", with the
    foreign amount, or Garanti's "EUR:54.44500"; None where it prints none."""
    found = _RATE_VAKIF.search(t.description)
    if found:
        return PrintedRate(found[2], _turkish_number(found[3]), _turkish_number(found[1]))
    found = _RATE.search(t.description)
    return PrintedRate(found[1], Decimal(found[2].replace(",", ".")), None) if found else None


@dataclass(frozen=True, slots=True)
class DatedRate:
    """A TL rate as the ledger and the screens take it: TL for one unit, the day it is of, and where it comes from."""

    rate: Decimal
    day: date  # of the row that printed it, or of the providers' bulletin (Friday's for a Saturday)
    source: RateSource


def row_rate(
    rates: Mapping[str, Sequence[tuple[date, Decimal]]], book: RateBook, currency: str, t: Transaction
) -> DatedRate | None:
    """The TL rate a row of a foreign-currency account is valued at (docs/domain/ledger.md, "Kur çevirisi"):

    1. the bank's own rate for that very row, where its description prints one in the account's currency;
    2. else the providers' rate of its day (the book's: its own bulletin or the latest one within a week before it),
       at the buying side: what the currency was worth to its holder that day, as the account is an asset;
    3. else the rate the documents print nearest to its day: without the network only the documents' rates are known.

    None without any: the row is left out."""
    own = printed_rate(t)
    if own is not None and own.currency == currency:
        return DatedRate(own.rate, t.date, RateSource.DOCUMENT)
    quote = book.on(currency, t.date)
    if quote is not None:
        return DatedRate(quote.buying, quote.day, quote.source)
    found = nearest(rates, currency, t.date)
    return DatedRate(found[1], found[0], RateSource.DOCUMENT) if found else None


def _to_tl(
    txns: list[Transaction],
    accounts: dict[str, Account],
    rates: dict,
    warnings: list[str],
    book: RateBook = EMPTY,
) -> list[Transaction]:
    """Value foreign-currency account rows in TL at the rate row_rate picks; the rate, its day and its source, and the
    amount it turned into TL, stay on the row's reason."""
    out = []
    for t in txns:
        currency = accounts[t.account].currency if t.account in accounts else TRY
        if currency == TRY:
            out.append(t)
            continue
        if t.kind == TransactionKind.OWN_TRANSFER:
            continue  # moving foreign currency between own accounts changes nothing
        found = row_rate(rates, book, currency, t)
        if found is None:
            warnings.append(f"{t.date} {currency} {t.amount}: kur bulunamadı, işlem dışarıda bırakıldı")
            continue
        native = t.amount
        t.amount = to_tl(native, found.rate)
        # A bank prints its rate as it likes; a provider's is written as TCMB prints it, to four decimals.
        shown = format_amount(found.rate) if found.source is RateSource.DOCUMENT else format_rate(found.rate)
        t.original = f"{t.original} × {shown}"
        t.reason = replace(t.reason, rate=found.rate, rate_day=found.day, rate_source=found.source, native=native)
        out.append(t)
    return out


# --- build -------------------------------------------------------------------------


def _fingerprint(
    statements: list[Statement], receipts: dict[str, list[Transaction]], accounts: dict[str, Account]
) -> None:
    """Give every row its fingerprint from the row as its reader read it: before a description is rewritten or a
    foreign amount turned into TL. Statements come first, each in its place (account, cut, currency and first day
    are one statement's alone), then the receipts by key, so the order never depends on how documents arrived."""
    prints = Fingerprints()
    for s in sorted(statements, key=lambda s: (s.account, s.cut_date, s.currency, s.start or date.min)):
        for t in s.transactions:
            t.fingerprint = prints.next(t.account, t.date, round(t.amount * 100), s.currency, t.description)
    for key in sorted(receipts):
        for t in receipts[key]:
            currency = accounts[t.account].currency if t.account in accounts else TRY
            t.fingerprint = prints.next(t.account, t.date, round(t.amount * 100), currency, t.description)


_BANK_ACCOUNTS = (AccountType.CURRENT, AccountType.DEPOSIT, AccountType.OVERDRAFT)


def resolve_masked(results: Iterable[ParseResult]) -> None:
    """Receipts of incoming transfers print the account number masked ("1012/****321"): their rows
    move to the one account of that bank and currency whose number ends with the digits shown. A notice that shows
    no digit at all (QNB's FAST notices name only the branch) moves to the one bank account of that bank and
    currency, never to a card or a loan."""
    results = list(results)
    known = {a.id: a for r in results for a in r.accounts if "*" not in a.number}
    for r in results:
        for i, masked in enumerate(r.accounts):
            if "*" not in masked.number:
                continue
            shown = masked.number.rsplit("*", 1)[-1]
            same = [
                a
                for a in known.values()
                if a.bank == masked.bank
                and a.currency == masked.currency
                and (a.number.endswith(shown) if shown else a.type in _BANK_ACCOUNTS)
            ]
            if len(same) != 1:
                continue
            r.accounts[i] = same[0]
            for t in r.transactions:
                if t.account == masked.id:
                    t.account = same[0].id


def _same_movement(a: Transaction, b: Transaction) -> bool:
    """Whether two rows of two documents tell of one movement: the same account, day and amount, and names that can be
    one another's (a notice may mask the name a receipt prints whole)."""
    if a.account != b.account or a.date != b.date or abs(a.amount - b.amount) > CENT:
        return False
    x, y = fold(a.counterparty), fold(b.counterparty)
    if not x or not y:
        return True
    if "*" in x or "*" in y:
        return masked_as(x, y) if "*" in x else masked_as(y, x)
    return x == y


def _drop_told_twice(receipts: dict[str, list[Transaction]], notices: set[str]) -> None:
    """A bank's notice and a receipt can tell of the same movement: Garanti mails both for a transfer. The receipt's
    row stands, taking the balance the notice adds; the notice's row goes. Each receipt row stands for one notice row
    only, so two equal transfers of a day stay two; rows of two receipts, or of one document, are never merged."""
    told = [t for key in sorted(receipts.keys() - notices) for t in receipts[key]]
    used: set[int] = set()
    for key in sorted(notices & receipts.keys()):
        kept: list[Transaction] = []
        for t in receipts[key]:
            twin = next((r for r in told if id(r) not in used and _same_movement(r, t)), None)
            if twin is None:
                kept.append(t)
                continue
            used.add(id(twin))
            twin.balance = twin.balance if twin.balance is not None else t.balance
        if kept:
            receipts[key] = kept
        else:
            del receipts[key]


def _status(result: ParseResult) -> str:
    """What a read document is, as DocumentStatus says it: a statement or list, else a receipt, a bank's notice or a
    non-bank sender's bill or receipt."""
    if result.statements:
        return "hesap" if result.statements[0].is_account else "ekstre"
    kind = document_type(result.parser)
    return "bildirim" if kind is DocumentKind.NOTICE else "fatura" if kind is DocumentKind.INVOICE else "dekont"


def build(
    results: Sequence[tuple[Any, ParseResult | None, Sequence[str] | None]],
    categorizer: Categorizer,
    settings: Mapping[str, Any],
    book: RateBook = EMPTY,
    closed: Mapping[str, date] | None = None,
    mailed: Mapping[str, date] | None = None,
) -> Dataset:
    """results: (document, its reading or None, (status, detail) when there is no reading) tuples; a document has
    a name, an origin and a sha256. book: the providers' rates; without them the documents' own rates value the
    foreign rows. closed: the accounts the user closed with the day (storage.closures): no document of theirs is
    awaited any more. mailed: the day the first e-mail bringing a document was sent, by sha256, for every document an
    e-mail brought: without it no card is known to come otherwise (Dataset.unmailed)."""
    shut = dict(closed or {})
    delivered: dict[tuple, set[str]] = defaultdict(set)  # each statement's documents: one copy, or several
    accounts: dict[str, Account] = {}
    told: dict[str, Account] = {}  # accounts as only bank notices name them
    listed: set[str] = set()  # the accounts a statement or list named
    statements: dict[tuple, Statement] = {}
    receipts: dict[str, list[Transaction]] = {}
    notices: set[str] = set()  # the keys of receipts that are bank notices
    documents: list[DocumentStatus] = []
    holders: set[str] = set()
    bills: list[tuple[str, Invoice, str]] = []  # (key, bill or receipt, document's name)

    resolve_masked(result for _, result, _ in results if isinstance(result, ParseResult))
    for doc, result, status in results:
        if not isinstance(result, ParseResult):
            documents.append(DocumentStatus(doc.name, doc.origin, status[0], status[1]))
            continue
        # A notice knows less of an account than a list or a receipt does (QNB's does not say whether it is an overdraft
        # account): the account as they name it stands. A receipt knows less than a list (TEB's does not say whether
        # the account earns interest): a list's account takes the place of one a receipt that came first named.
        named = told if document_type(result.parser) is DocumentKind.NOTICE else accounts
        for a in result.accounts:
            if result.statements and a.id not in listed:
                accounts[a.id] = a
                listed.add(a.id)
            else:
                named.setdefault(a.id, a)
        if result.holder:
            holders.add(result.holder)
        for s in result.statements:
            s.document = doc.sha256
            for t in s.transactions:
                t.document = doc.sha256
            key = (s.account, s.cut_date, s.currency, s.start)
            delivered[key].add(doc.sha256)
            # The same statement can arrive as different files: a re-sent e-mail, an archive copy, another export of
            # the same days that names the other side of its rows.
            if key not in statements or _tells(s) > _tells(statements[key]):
                statements[key] = s
        if result.transactions:
            for t in result.transactions:
                t.document = doc.sha256
            key = result.receipt_key or doc.sha256
            receipts.setdefault(key, result.transactions)
            if document_type(result.parser) is DocumentKind.NOTICE:
                notices.add(key)
        bills += [(f"{doc.sha256}:{i}", invoice, doc.name) for i, invoice in enumerate(result.invoices)]
        documents.append(DocumentStatus(doc.name, doc.origin, _status(result), label(result.parser)))

    for a in told.values():
        accounts.setdefault(a.id, a)
    _drop_told_twice(receipts, notices)
    stmts = sorted(statements.values(), key=lambda s: (s.account, s.cut_date, s.currency))
    stmts = split_card_advances(stmts, accounts)
    stmts = end_at_next_opening(stmts)
    # The rows the ledger counts: a day two lists of an account cover comes from one of them. Fingerprints are given
    # to those rows only, so a row keeps its fingerprint (and the user's notes) whichever list brings it.
    counted = one_list_per_day(stmts)
    _fingerprint(counted, receipts, accounts)
    _link_foreign_currency(counted)
    days = covered_days(stmts)

    card_txns = [t for s in counted if not s.is_account and s.currency == TRY for t in s.transactions]
    account_txns = [t for s in counted if s.is_account for t in s.transactions]
    # Receipts add what no statement shows yet (a transfer made today) or ever will (a 2022 card payment,
    # old loan installments); a statement's own row stands for what it shows.
    lines = settle_receipts(receipts, counted, accounts, days, shut)
    receipt_txns = [line.txn for line in lines if line.status in (PROVISIONAL, NO_STATEMENT)]
    for line in lines:
        line.txn.provisional = line.status == PROVISIONAL
    name_from_receipts(lines)

    names = settings.get("ad_soyad") or sorted(holders)
    own = Own([names] if isinstance(names, str) else list(names), accounts)
    warnings: list[str] = []
    # A receipt's transfer (a FAST to the landlord, a payment between own accounts) resolves like a list row.
    free = _free_card_payments(card_txns, account_txns, accounts)
    _resolve_transfers(account_txns + receipt_txns, own, categorizer, counted, accounts, free)
    rates = _rates(account_txns)
    account_txns = _to_tl(account_txns, accounts, rates, warnings, book)
    receipt_txns = _to_tl(receipt_txns, accounts, rates, warnings, book)

    txns = card_txns + account_txns + receipt_txns
    for t in txns:
        categorizer.apply(t, accounts.get(t.account))
    txns.sort(key=lambda t: (t.date, t.account, t.description))
    # A quiet card's days without a statement count as covered, once every row (a payment to the card too) is known.
    quiet = quiet_cards(stmts, txns, lines, accounts, shut)
    days = with_quiet(days, quiet)
    # Bills and receipts of non-bank senders only mark the rows that paid them, and may name what such a row bought;
    # they add no row (F14).
    invoices = match_invoices(
        one_copy(bills), txns, settled_until({account: d for account, d in days.items() if account not in shut})
    )
    for found in invoices:
        if found.row is not None:
            categorizer.name_by(found.row, found.invoice.seller)
    return Dataset(
        accounts=accounts,
        statements=stmts,
        transactions=txns,
        documents=documents,
        groups=categorizer.groups,
        categories=categorizer.categories,
        coverage=_coverage(days),
        stretches=_stretches(days),
        warnings=warnings,
        rates={cur: sorted(found) for cur, found in rates.items()},
        ended=categorizer.ended,
        declared=categorizer.income,
        regular=categorizer.regular,
        receipts=lines,
        invoices=invoices,
        book=book,
        closed=shut,
        quiet=quiet,
        unmailed=set() if mailed is None else unmailed_cards(statements, accounts, delivered, mailed),
    )


# --- an account's balance today ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Start:
    """Where an account's forecast starts."""

    balance: Decimal  # today's balance as far as the documents tell
    stated: Decimal  # the balance the document printed
    on: date  # the day of that balance
    notice: bool  # a bank notice's balance after its row, not an account list's closing balance
    moves: int  # receipt and notice rows after it, counted in the balance
    through: date  # the newest day the balance knows of
    # Money that came in which no document tells yet (analysis.untold_in): the rows after the balance took an account
    # that cannot go below zero this far below it, so the balance is zero and this much came in first.
    untold: Decimal = Decimal(0)
    # Money that left for another own account after the balance, which only that account's documents show (gone_after);
    # below zero when more came in that way (currency bought).
    drawn: Decimal = Decimal(0)

    @property
    def told(self) -> Decimal:
        """The balance as the account's own documents' rows add up: before the money in no document tells yet, and
        before what only another account's documents show leaving it."""
        return self.balance - self.untold + self.drawn


def last_of_day(found: list[tuple[ReceiptLine, Decimal]]) -> tuple[ReceiptLine, Decimal]:
    """Of the notices one day brought (row, balance after it), the one printed last: the one no other row goes on
    from (its balance less the other row's amount gives the other's balance). When the order cannot be told, the one
    with the largest receipt key (a Vakıfbank notice's key ends in its query number)."""
    last = [
        (line, balance)
        for line, balance in found
        if not any(abs(balance - other.native - after) <= CENT for other, after in found if other is not line)
    ]
    return last[0] if len(last) == 1 else max(found, key=lambda pair: pair[0].key)


def start_of(ds: Dataset, account: str) -> Start | None:
    """Today's balance of an account as far as the documents tell: the newest balance a document prints, an account
    list's closing balance before a notice's on the same day (it closes the whole day), moved by the counted receipt
    and notice rows dated after it. Rows of that same day are taken to be in a notice's balance already. A list's
    closing balance holds only the rows the list shows: a provisional row of its last days is one it does not show
    (settle_receipts: the bank may book it after the list ends), so it moves the balance too, as in the ledger. Money
    that only another own account's documents show leaving it after that (gone_after) is taken off, Start.drawn. Rows that
    take an account which cannot go below zero below it tell money out only: the money that came in first is in no
    document yet (analysis.untold_in), so the balance is zero and Start.untold says how much came in."""
    start = _documented_start(ds, account)
    gone = gone_after(ds, account)
    if start is None or not gone:
        return start
    told = start.told - gone
    untold = untold_in(ds, account, told)
    return replace(start, balance=told + untold, untold=untold, drawn=gone)


def gone_after(ds: Dataset, account: str) -> Decimal:
    """What left the account after the balance its own documents tell, which only another own account's documents show,
    in its currency (drawn, traded); below zero when more came in."""
    moved = sum((-t.amount for t in drawn(ds).get(account, [])), Decimal(0))
    return moved + sum((took for _, took in traded(ds, account)), Decimal(0))


# A trade's two accounts as Garanti prints them: "Mobil DÖVİZ SATIŞ 9000001 - 1234567 EUR:54.44500".
_TRADE_SIDES = re.compile(r"(\d{6,})\s*-\s*(\d{6,})")


def _took(t: Transaction, target: Account, accounts: Mapping[str, Account]) -> Decimal | None:
    """What a trade told by its TL side took from a currency account, in its currency: above zero for currency sold,
    below zero for currency bought. None for any other row, one that prints no rate, and a trade of another account:
    the row names the account, else it is the bank's only one in that currency."""
    source = accounts.get(t.account)
    if t.kind != TransactionKind.OWN_TRANSFER or source is None or source.currency != TRY or source.bank != target.bank:
        return None
    printed = printed_rate(t)
    if printed is None or printed.currency != target.currency:
        return None
    sides = _TRADE_SIDES.search(t.description)
    if sides:
        if target.number.lstrip("0") not in {number.lstrip("0") for number in sides.groups()}:
            return None
    elif (
        sum(1 for a in accounts.values() if (a.type, a.bank, a.currency) == (target.type, target.bank, target.currency))
        > 1
    ):
        return None
    amount = printed.amount if printed.amount is not None else round_half_up(abs(t.amount) / printed.rate)
    return amount if t.amount < 0 else -amount


def traded(ds: Dataset, account: str) -> list[tuple[Transaction, Decimal]]:
    """The currency sold (or bought) for TL that only the TL account's documents show, oldest first: the TL row, and
    what it took from this account in its currency. The readers leave a trade's currency side out, as its TL side
    carries it, so the account's own list tells it in its balances alone. A trade after the list's last day is not in
    its balance; one of that day may be: a list is taken at a moment of its last day, and what its own rows leave of
    the way from its opening balance to its closing one is the trades it holds. Until v1.3.0 currency sold after the
    account's newest list was counted twice, as the currency and as the TL it brought."""
    target, start = ds.accounts[account], _documented_start(ds, account)
    if target.type != AccountType.FX or start is None:
        return []
    trades = [(t, took) for t in ds.transactions if (took := _took(t, target, ds.accounts)) is not None]
    after = [trade for trade in trades if trade[0].date > start.on]
    lists = [s for s in ds.statements if s.account == account and s.is_account and s.cut_date == start.on]
    if not start.notice and len(lists) == 1:
        after = [*_not_in_list(lists[0], trades), *after]
    return after


def _not_in_list(s: Statement, trades: Sequence[tuple[Transaction, Decimal]]) -> list[tuple[Transaction, Decimal]]:
    """The trades of a list's last day made after the list was taken: those that must be left out for its rows and
    the other trades to lead from its opening balance to its closing one. None when that cannot be told."""
    last = [trade for trade in trades if trade[0].date == s.cut_date]
    if not last or len(last) > 6 or s.previous is None or s.total is None or s.start is None:
        return []
    before = [took for t, took in trades if s.start <= t.date < s.cut_date]
    held = s.previous - s.total - sum((_native(t) for t in s.transactions), Decimal(0)) - sum(before, Decimal(0))
    for count in range(len(last) + 1):
        for left_out in combinations(last, count):
            kept = sum((took for t, took in last if all(t is not other for other, _ in left_out)), Decimal(0))
            if abs(held - kept) <= CENT * (len(before) + len(last) + 1):  # each trade's TL amount is rounded
                return list(left_out)
    return []


def _documented_start(ds: Dataset, account: str) -> Start | None:
    """start_of as the account's own documents tell it, before what only another account's documents show
    (gone_after)."""
    currency = ds.accounts[account].currency
    lists = [s for s in ds.statements if s.account == account and s.is_account and s.currency == currency]
    closing = max((s for s in lists if s.total is not None), key=lambda s: s.cut_date, default=None)
    lines = [line for line in ds.receipts if line.txn.account == account]
    printed = [(line, line.txn.balance) for line in lines if line.txn.balance is not None]
    newest = max((line.txn.date for line, _ in printed), default=None)
    if closing is not None and closing.total is not None and (newest is None or closing.cut_date >= newest):
        on, stated, notice = closing.cut_date, closing.total, False
    elif newest is not None:
        _, stated = last_of_day([(line, balance) for line, balance in printed if line.txn.date == newest])
        on, notice = newest, True
    else:
        return None
    after = [
        line
        for line in lines
        if (line.status in (PROVISIONAL, NO_STATEMENT) and line.txn.date > on)
        or (not notice and line.status == PROVISIONAL and line.txn.date <= on)
    ]
    told = stated - sum((line.native for line in after), Decimal(0))
    through = max([on, *(line.txn.date for line in after)])
    untold = untold_in(ds, account, told)
    return Start(told + untold, stated, on, notice, len(after), through, untold)
