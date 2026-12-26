"""The balances ahead (F09; docs/domain/interpretation.md, "Nakit akışı öngörüsü"): day by day, per bank account in
TL, for the next 60 days. An estimate (tahmin), always labelled as one.

* The start is today's balance as far as the documents tell: the newest balance a document prints (an account list's
  closing balance, or a bank notice's balance after its row) moved by the receipts and notices that came after it.
* On top of it come the calendar's items the account pays or receives: the regular and periodic payments last paid
  from it, the income last paid into it, the loans' installments and the cards' due dates it pays (in full or in part,
  as the user paid the card's statements before, less what was paid of it already). What the user pays is paid whether
  the documents tell the account or not: a card nobody is seen paying, a seller's first bill or a payment from an
  account whose balance no document prints is counted on the account most is paid from, and its basis says so.
* The statements the cards have not sent yet are paid on the days they will be due, each card at what it was paid in
  its last periods (card_usual), less what was paid of them before they came.
* The account's other money out is spread evenly over each month's days: the median month of its last six complete
  months. What came in outside the series is not counted on: irregular income is never projected.
* The days between the balance a document printed and today count too, up to as many days as the forecast looks
  ahead: what was expected on them (a salary paid on the 1st, read on the 2nd from the list of the 31st) is in
  today's balance unless a document says otherwise, and so is a payment another document tells before the account's
  list does: a card's own statement or receipt, a loan's receipt. The items and the spread of those days are counted
  before today's, and a note says so.
* What the documents passed without showing is late, not gone: it is expected on the first day they do not reach, for
  LATE days; what a card's statement asks for CARD_LATE days, as it is owed until a document shows it paid.
"""

from calendar import monthrange
from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from decimal import Decimal
from itertools import pairwise
from statistics import median

from .analysis import CARD_PAYMENTS, DUE_AFTER, MOST_INTEREST, Dataset, Start, names_a_card, start_of, whole
from .domain.codes import CARD_TYPES, AccountType, PaymentKind, TransactionKind
from .domain.dates import add_months
from .domain.labels import format_amount
from .domain.models import TRY, Account, Statement, Transaction
from .domain.money import round_half_up
from .domain.text import fold
from .insights import FULL, Insights, Series, card_stands, month_name, month_of, payments_after, pct
from .upcoming import HORIZON, Due, horizon_end, loan_receipts, newest_statements

ESTIMATE = "tahmin"  # what every forecast is labelled (F09)
ZERO = Decimal(0)
# The accounts with a balance from day to day; foreign currency and gold move with their rates and are left out.
BANK_TYPES = (AccountType.CURRENT, AccountType.OVERDRAFT, AccountType.DEPOSIT)
# The accounts the forecast leaves out, as their value moves with a rate or a market (app.now.outside lists them).
OUTSIDE_TYPES = frozenset({AccountType.FX, AccountType.GOLD, AccountType.BROKERAGE})
# A card's own row of a payment to it: a transfer from another bank is an own transfer once the ledger has paired it.
_ONTO_CARD = (*CARD_PAYMENTS, TransactionKind.OWN_TRANSFER)
# A balance this much older than the newest document says nothing about today (interpretation.md, "Eski belge").
STALE_DAYS = 180
GAP_DAYS = HORIZON  # the days before today a forecast fills in at most, as many as it looks ahead
_BASE_MONTHS = 6  # the complete months the money spread over the days is the median month of
_STATEMENTS = 6  # the card statements whose payments tell how the user pays the card
IN_FULL = Decimal("0.99")  # a statement paid this much of before the next cut was paid in full
LATE = 10  # days a payment or an income the documents do not show on its day is still expected: a weekend, a holiday
# Days what a card's statement asks is still expected after its due date: about when the next one carries what was not
# paid of it. A bill is no such debt: a card whose statement has not come may have paid it.
CARD_LATE = 30


@dataclass(frozen=True)
class Spread:
    """Money out the documents tie to no day: the median month, spread evenly over each month's days."""

    monthly: Decimal
    months: tuple[str, ...]  # the complete months it is the median of
    after: date | None = None  # only on the days after this one (_untied)

    def on(self, day: date) -> Decimal:
        if self.after is not None and day <= self.after:
            return ZERO
        return self.monthly / monthrange(day.year, day.month)[1]


@dataclass(frozen=True)
class PaidShare:
    """How the user paid a card's statements before the next cut."""

    share: Decimal  # the median share of a statement's balance paid, 1 in full
    full: int  # statements paid in full
    of: int  # statements looked at


@dataclass(frozen=True)
class CardUsual:
    """What a card is paid from one cut to the next, as its last periods tell it (card_usual)."""

    amount: Decimal  # the median period's payments
    periods: int  # periods looked at
    is_in_parts: bool  # the user pays a statement in two payments or more

    def left(self, paid: Decimal, held: Decimal) -> Decimal:
        """What is still to come of a statement not seen yet. It asks the usual amount less held, the user's money the
        card held before its purchases. Of that, once paid went to the card since its cut: the rest when the user pays
        in parts, or when less than half was paid. Else that payment was the whole statement, whatever it asked."""
        asked = max(self.amount - held, ZERO)
        rest = max(asked - paid, ZERO)
        return rest if self.is_in_parts or paid * 2 < asked else ZERO


@dataclass(frozen=True)
class Earned:
    """What a deposit earns, as its documents' interest rows tell (earned): their net sum over the balances that
    earned it, a day's for one TL. A balance that moved (money taken out for a card's statement) earns its own."""

    rate: Decimal  # net interest a day, for one TL of the balance
    total: Decimal  # the rows' net interest
    first: date  # the first posting at this rate
    last: date
    daily: Decimal  # at the balance the forecast starts from
    before: Decimal | None = None  # the rate a day the postings before first were paid at, when it was another


@dataclass
class AccountForecast:
    account: str
    label: str
    start: Start
    days: list[tuple[date, Decimal]]  # the balance at each day's end, from today
    items: list[Due]  # the calendar's items it pays or receives, as counted (a card due at the share the user pays)
    spend: Spread | None  # money out outside the series, card payments apart
    cards: Spread | None  # what its card payments come to in the median month: to say, not what is counted
    notes: list[str]  # what the forecast assumes, in Turkish, each with its window and numbers
    # The card payments to come on the days they are expected: each card at its next statements' due dates
    # (statements_to_come). No statement asks them yet, so they are no items of the calendar.
    card_dues: list[Due] = field(default_factory=list[Due])
    # The balance at the end of each day before today its documents do not reach yet, as expected (_begin).
    before: list[tuple[date, Decimal]] = field(default_factory=list[tuple[date, Decimal]])
    interest: Decimal | None = None  # overdraft interest on the days below zero, only at a rate a document prints
    overdraft: bool = False  # an overdraft account (KMH): below zero is its credit in use
    funded: bool = False  # topped up from the user's own accounts for what it pays (funded_by_own)
    earned: Earned | None = None  # a deposit's net interest a day, added to every day

    @property
    def negative(self) -> tuple[date, Decimal] | None:
        """The first day the balance is below zero, and the balance that day."""
        return next(((day, balance) for day, balance in self.days if balance < 0), None)

    @property
    def warning(self) -> tuple[date, Decimal] | None:
        """The first day below zero as a warning: none for an overdraft account, whose balance below zero is the
        credit in use, nor for one the user tops up from their own accounts, which goes as low as the transfers the
        forecast does not project (the accounts' total still counts both: Forecast.total_negative)."""
        return None if self.overdraft or self.funded else self.negative

    @property
    def lowest(self) -> tuple[date, Decimal]:
        return min(self.days, key=lambda point: point[1])

    @property
    def end(self) -> Decimal:
        return self.days[-1][1]


@dataclass
class Forecast:
    today: date
    end: date
    accounts: list[AccountForecast]
    # The calendar's items no account's line counts: what a card pays (it comes with the card's statement), what enters
    # or leaves a foreign currency or brokerage account, and everything while no TL account has a balance.
    elsewhere: list[Due]
    skipped: list[tuple[str, str]]  # (account, why it has no forecast), by the accounts' labels
    notes: list[str]  # what every account's forecast assumes, in Turkish
    label: str = ESTIMATE
    # The income expected into the foreign currency, gold and brokerage accounts the forecast leaves out, from the
    # days their own documents do not reach yet: money the user converts as they need, in TL at today's rate; none of
    # the TL lines counts it.
    outside_income: list[Due] = field(default_factory=list[Due])
    # What the user pays beside the accounts' lines (among elsewhere, but for what a card pays): from a foreign
    # currency account, or anything while no TL account has a balance. The money in hand counts it.
    loose: list[Due] = field(default_factory=list[Due])

    def summed(self) -> list[tuple[date, Decimal]]:
        """The accounts' summed balance at each day's end, from today: the transfers between own accounts cancel out
        in it, an overdraft's credit in use counts as owed."""
        total: dict[date, Decimal] = defaultdict(Decimal)
        for account in self.accounts:
            for day, balance in account.days:
                total[day] += balance
        return sorted(total.items())

    @property
    def total_negative(self) -> tuple[date, Decimal] | None:
        """The first day the accounts' summed balance is below zero, when it starts at zero or above today."""
        days = self.summed()
        if not days or days[0][1] < 0:
            return None
        return next(((day, balance) for day, balance in days if balance < 0), None)

    @property
    def total_lowest(self) -> tuple[date, Decimal] | None:
        """The accounts' summed balance at its lowest within the forecast's days, on the first day it is that low."""
        return min(self.summed(), key=lambda point: point[1], default=None)

    @property
    def expects_income(self) -> bool:
        """Whether an income is expected into the accounts within the forecast's days (an item of money in)."""
        return any(item.amount < 0 for account in self.accounts for item in account.items)

    @property
    def earns_interest(self) -> bool:
        """Whether a deposit among the accounts earns interest the forecast counts."""
        return any(account.earned is not None for account in self.accounts)

    def coming(self, until: date) -> Decimal:
        """What the income expected into the accounts the forecast leaves out brings by until, in TL."""
        return -sum((item.amount for item in self.outside_income if item.day <= until), ZERO)

    def owed(self, until: date) -> Decimal:
        """What is paid beside the accounts' lines (loose) by until, less what comes in beside them, in TL."""
        return sum((item.amount for item in self.loose if item.day <= until), ZERO)

    @property
    def warnings(self) -> list[tuple[str, tuple[date, Decimal]]]:
        """(account, its first day below zero) for each account that warns of one (AccountForecast.warning), then
        ("", the total's) when the total goes below zero and says more than an account does: with one account, or
        one alone below zero, the total is that account's balance."""
        found = [(account.account, first) for account in self.accounts if (first := account.warning) is not None]
        total = self.total_negative
        if total is not None and all(first != total for _, first in found):
            found.append(("", total))
        return found

    def short(self, held: Decimal) -> tuple[date, Decimal] | None:
        """The first day the money in hand runs short, with what it comes to then: the accounts' summed balance with
        what the forecast leaves out (held: the foreign currency and investments at today's value) and what is expected
        into that and out of it by the day, below zero; None while it lasts."""
        for day, balance in self.summed():
            if (whole := balance + held + self.coming(day) - self.owed(day)) < 0:
                return day, whole
        return None

    def alarms(self, held: Decimal) -> list[tuple[str, tuple[date, Decimal]]]:
        """The warnings that call for the user (warnings), only when the money in hand runs short (short; held as
        there). Savings and foreign currency are money in hand as much as the TL accounts (the user's words,
        2026-11-30): an account or the TL accounts' total going below zero while they cover it is money to move or
        convert in time, which the Pano's forecast and the calendar say, never an alarm. Until v1.1.6 every warning
        was one: an emptied account whose typical spending the forecast spreads went "below zero today"."""
        return self.warnings if self.short(held) is not None else []


def _tl(value: Decimal) -> str:
    return f"{format_amount(value)} TL"


def _signed(value: Decimal) -> str:
    return ("+" if value > 0 else "−" if value < 0 else "") + _tl(abs(value))


def _day(d: date) -> str:
    return f"{d:%d.%m.%Y}"


def _yearly(rate: Decimal) -> str:
    """A daily rate for one TL as a year's percentage, one decimal: "14,6"."""
    return f"{rate * 365 * 100:.1f}".replace(".", ",")


def _window(months: Sequence[str]) -> str:
    return month_name(months[0]) if len(months) == 1 else f"{month_name(months[0])} – {month_name(months[-1])}"


# --- the start ---------------------------------------------------------------------------------------------------


def _newest_document(ds: Dataset) -> date | None:
    days = [s.cut_date for s in ds.statements] + [line.txn.date for line in ds.receipts]
    return max(days, default=None)


def starts(ds: Dataset) -> tuple[dict[str, Start], list[tuple[str, str]]]:
    """Where each TL bank account's forecast starts, and the accounts that have none with why, by their labels."""
    newest = _newest_document(ds)
    found: dict[str, Start] = {}
    skipped: list[tuple[str, str]] = []
    for account in sorted(ds.accounts.values(), key=lambda a: a.label):
        if account.type in (AccountType.FX, AccountType.GOLD) or (
            account.type in BANK_TYPES and account.currency != TRY
        ):
            skipped.append((account.id, "döviz ya da altın hesabı: değeri kurla değişir, öngörü TL hesapları içindir"))
            continue
        if account.type not in BANK_TYPES:
            continue
        if account.id in ds.closed:
            skipped.append((account.id, f"{_day(ds.closed[account.id])} tarihinde kapandı"))
            continue
        start = start_of(ds, account.id)
        if start is None:
            skipped.append((account.id, "bakiyesi hiçbir belgede yazmıyor"))
        elif newest is not None and (newest - start.on).days > STALE_DAYS:
            skipped.append((account.id, f"son bakiye {_day(start.on)} tarihli; bugünkü bakiyesi belgelerde yok"))
        else:
            found[account.id] = start
    return found, skipped


def _begin(start: Start, today: date) -> date:
    """The first day an account's forecast counts: the day after the balance a document printed, today at the latest.
    The days before today the documents do not reach yet count as expected: the receipts and notices after the
    balance tell some of those days' moves, and a series' payment they tell already moves the series' next day on.
    A balance older than GAP_DAYS is not carried over that many days of guesses: the forecast starts from it today."""
    if (today - start.on).days > GAP_DAYS:
        return today
    return min(today, start.on + timedelta(days=1))


def is_outside(account: Account) -> bool:
    """An account the forecast leaves out, as its value moves with a rate or a market."""
    return account.type in OUTSIDE_TYPES or (account.type in BANK_TYPES and account.currency != TRY)


def _outside_starts(ds: Dataset) -> dict[str, Start]:
    """The newest balance of each foreign currency and gold account: the income expected into it counts after it."""
    found: dict[str, Start] = {}
    for account in ds.accounts.values():
        if is_outside(account) and account.id not in ds.closed and (start := start_of(ds, account.id)) is not None:
            found[account.id] = start
    return found


def counted_from(ds: Dataset, today: date) -> date:
    """The first day the forecast needs the calendar's items from: CARD_LATE days before the earliest day an account's
    balance does not know of yet, as what its documents passed without showing may still come (_still_expected)."""
    known = [*starts(ds)[0].values(), *_outside_starts(ds).values()]
    return min([today, *(_begin(start, today) for start in known)]) - timedelta(days=CARD_LATE)


def _still_expected(item: Due, start: Start, today: date) -> Due | None:
    """The item as an account counts it: on its own day where its documents do not reach it; on the first day they do
    not reach when its list shows the day without it, for LATE days, or CARD_LATE when a card's statement asks for it.
    None after them, and for a day before a balance a notice prints: that balance knows of the day, but no document
    tells its rows."""
    begin = _begin(start, today)
    if item.day >= begin:
        return item
    if start.notice or item.day > start.on or (begin - item.day).days > (CARD_LATE if _is_statement(item) else LATE):
        return None
    basis = f"{item.basis}; {_day(item.day)} günü bekleniyordu, o günü gösteren belgede yok"
    return replace(item, day=begin, late=item.day, basis=basis)


def _is_statement(item: Due) -> bool:
    """Whether a card's statement in hand asks for the item by its day."""
    return item.kind == PaymentKind.CARD_DUE and item.asks


# --- money out spread over the days ------------------------------------------------------------------------------


def spreads(ds: Dataset, ins: Insights, account: str) -> tuple[Spread | None, Spread | None]:
    """The account's money out outside the series per month, (spending, card payments): each the median month of the
    last six complete months its documents cover in full. Series payments come as items; a transfer between own
    accounts is left out, as its other side is not projected; so are payments to merchants the user listed as ended."""
    covered = ds.coverage.get(account, {})
    months = [m for m in ins.timeline.window[-_BASE_MONTHS:] if covered.get(m, 0) >= FULL]
    if not months:
        return None, None
    groups: tuple[Iterable[Series], ...] = (ins.series, ins.periodic, ins.income)
    in_series = {id(t) for group in groups for s in group for t in s.payments}
    spend, cards = dict.fromkeys(months, ZERO), dict.fromkeys(months, ZERO)
    for t in ds.transactions:
        month = month_of(t.date)
        if (
            t.account != account
            or month not in spend
            or t.amount <= 0
            or id(whole(ds, t)) in in_series  # a split payment's parts are in its series too
            or t.kind == TransactionKind.OWN_TRANSFER
            or fold(t.merchant) in ds.ended
        ):
            continue
        (cards if t.kind in CARD_PAYMENTS else spend)[month] += t.amount
    found = [Spread(median(totals.values()), tuple(months)) for totals in (spend, cards)]
    return found[0], (found[1] if found[1].monthly > 0 else None)


@dataclass(frozen=True)
class _Untied:
    """An account's card payments that fall on no card's due day, each the median month of its complete months."""

    elsewhere: Spread | None = None  # to cards no statement tells of: on every day, as its other money out
    # To a card the rows do not tell: on the days after the last due date known, as until then the statements in hand
    # may be what these payments pay.
    unknown: Spread | None = None

    def on(self, day: date) -> Decimal:
        return sum((s.on(day) for s in (self.elsewhere, self.unknown) if s is not None), ZERO)


def _last_due(payers: "_Payers", account: str, items: Iterable[Due], today: date) -> date | None:
    """The last due date to come of the newest statements the account pays, paid or not, of what it pays (items) or of
    the cards it paid last: until then those statements may be what its payments to a card the rows do not tell are
    for."""
    days = [item.day for item in items if _is_statement(item)]
    for card, s in newest_statements(payers.ds).items():
        if s.due_date is not None and payers.cards.get(card) == account:
            days.append(s.due_date)
    begin = _begin(payers.found[account], today)
    return max((day for day in days if day >= begin), default=None)


def _untied(ds: Dataset, account: str, cards: Spread | None, after: date | None) -> _Untied:
    """The account's card payments of cards' months that no statement to come stands for (statements_to_come takes
    the cards with a statement of their own)."""
    if cards is None:
        return _Untied()
    told = newest_statements(ds)
    elsewhere, unknown = dict.fromkeys(cards.months, ZERO), dict.fromkeys(cards.months, ZERO)
    for t in ds.transactions:
        month = month_of(t.date)
        if t.account != account or t.kind not in CARD_PAYMENTS or t.amount <= 0 or month not in unknown:
            continue
        paid = ds.paid_cards.get(t.fingerprint)
        if paid is None:
            (elsewhere if names_a_card(t, ds.accounts)[0] else unknown)[month] += t.amount
        elif paid.card not in told and paid.card not in ds.closed:
            elsewhere[month] += t.amount

    def spread(totals: Mapping[str, Decimal], after: date | None = None) -> Spread | None:
        monthly = median(totals.values())
        return Spread(monthly, cards.months, after) if round_half_up(monthly) > 0 else None

    return _Untied(spread(elsewhere), spread(unknown, after))


def funded_by_own(ds: Dataset, account: str, months: Sequence[str]) -> tuple[Decimal, Decimal] | None:
    """(money in from the user's own accounts, all money out) over months when the transfers in are at least half of
    what went out: the user tops the account up for what it pays (a card paid from an account the salary never reaches
    directly). None otherwise."""
    into = out = ZERO
    for t in ds.transactions:
        if t.account != account or month_of(t.date) not in months:
            continue
        if t.amount < 0 and t.kind == TransactionKind.OWN_TRANSFER:
            into -= t.amount
        elif t.amount > 0:
            out += t.amount
    return (into, out) if out > 0 and into * 2 >= out else None


# --- who pays what -----------------------------------------------------------------------------------------------


def card_payers(ds: Dataset) -> dict[str, str]:
    """The bank account that paid each card last, by the card (Dataset.paid_cards); the cards no row pays are not in
    it."""
    paid = ds.paid_cards
    return {paid[t.fingerprint].card: t.account for t in ds.transactions if t.fingerprint in paid}  # the last by day


def paid_outside(ds: Dataset, accounts: Collection[str]) -> set[str]:
    """The cards paid from where no document looks (another person's account, cash): the newest payment a card's
    statement shows is on none of the accounts, though the documents of every one of them cover its day."""
    newest: dict[str, Transaction] = {}
    for t in ds.transactions:  # by day: the last one is the newest
        account = ds.accounts.get(t.account)
        is_payment = t.kind in CARD_PAYMENTS or (t.kind == TransactionKind.OWN_TRANSFER and t.fingerprint in ds.sides)
        if t.amount < 0 and is_payment and account is not None and account.type in CARD_TYPES:
            newest[t.account] = t
    covered = [ds.stretches.get(account, []) for account in accounts]
    return {
        card
        for card, t in newest.items()
        if covered
        and t.fingerprint not in ds.sides
        and all(any(first <= t.date <= last for first, last in stretches) for stretches in covered)
    }


def card_usual(ds: Dataset, card: str) -> CardUsual | None:
    """What the card is paid from one cut to the next: the median of its last _STATEMENTS periods. A period's payments
    are what its statement shows paid; before the first statement in hand, what the paying accounts' rows tell, in the
    periods their documents cover. By the card's own periods, not by the month: a card due on the 31st is paid twice
    in one month and not at all in the next. None for a card nothing is seen paid on: a new card's first statement."""
    statements = _statements(ds, card)
    if not statements:
        return None
    periods = [[-t.amount for t in _paid_onto(s)] for s in statements]
    if not periods[0]:
        del periods[0]  # a new card's first statement has no payment to show
    if len(periods) < _STATEMENTS:
        periods = [*_periods_before(ds, card, statements[0].cut_date, _STATEMENTS - len(periods)), *periods]
    periods = periods[-_STATEMENTS:]
    amount = median(sum(paid, ZERO) for paid in periods) if periods else ZERO
    if round_half_up(amount) <= 0:
        return None
    return CardUsual(amount, len(periods), median(len(paid) for paid in periods) >= 2)


def _periods_before(ds: Dataset, card: str, cut: date, most: int) -> list[list[Decimal]]:
    """The payments of the card's periods before its first statement's (cut: that one's cut), oldest first, as the
    accounts' rows tell them: at most most periods, a month each, back to the first with a payment, those the
    documents of an account that pays the card cover."""
    rows = [(paid.day, t) for t in ds.transactions if (paid := ds.paid_cards.get(t.fingerprint)) and paid.card == card]
    payers = {t.account for _, t in rows}
    found: list[list[Decimal]] = []
    for k in range(1, most + 1):
        first, last = add_months(cut, -k - 1) + timedelta(days=1), add_months(cut, -k)
        months = {month_of(first), month_of(last)}
        if not any(all(ds.coverage.get(a, {}).get(month, 0) >= FULL for month in months) for a in payers):
            continue
        found.insert(0, [t.amount for day, t in rows if first <= day <= last])
    while found and not found[0]:
        del found[0]
    return found


def _days_to_pay(ds: Dataset, card: str) -> timedelta:
    """The days the card's statements give from the cut to the due date: the median of the last ones that print it."""
    given = [(s.due_date - s.cut_date).days for s in _statements(ds, card) if s.due_date is not None][-_STATEMENTS:]
    return timedelta(days=round(median(given)) if given else DUE_AFTER)


def _is_in_use(newest: Statement, today: date) -> bool:
    """Whether a card is still paid, as its newest statement tells: not when it is empty (no row, nothing to pay), nor
    once STALE_DAYS have passed without another."""
    is_empty = not newest.transactions and newest.total is not None and newest.total <= 0
    return not is_empty and (today - newest.cut_date).days <= STALE_DAYS


def statements_to_come(ds: Dataset, card: str, today: date, start: date, end: date) -> list[Due]:
    """The card's payments no statement in hand asks for, due from start to end, as the calendar has a card's due date
    (account: the card): each statement after the newest at what the card is usually paid (card_usual), less what was
    paid since its cut, before it came itself (CardUsual.left), and less the user's money the card holds, which its
    purchases take first (card_stands); and the newest one's own when it asks something and prints no due date. Its days are the cuts the newest statement tells (Statement.cut_after) and as many days on as
    the card's statements give. Nothing for a card not in use (_is_in_use), a closed one, or a statement the ledger
    does not wait for (Quiet)."""
    newest = newest_statements(ds).get(card)
    if newest is None or card in ds.closed or not _is_in_use(newest, today):
        return []
    paid = [
        (told.day if (told := ds.paid_cards.get(t.fingerprint)) else t.date, t.amount)
        for t in payments_after(ds, card, newest.cut_date)
    ]
    given, cut = _days_to_pay(ds, card), newest.cut_after(1).day
    found: list[Due] = []
    if newest.due_date is None and newest.total is not None:
        already = sum((amount for day, amount in paid if day <= cut), ZERO)
        why = "ekstresi son ödeme gününü yazmıyor"
        if newest.total > already and start <= newest.cut_date + given <= end:
            item = _to_pay(ds, card, card, newest.cut_date + given, newest.total - already, why)
            found.append(_card_due(ds, replace(item, paid=already)))
    skipped = {cut.day for cut in ds.quiet[card].skipped} if card in ds.quiet else set[date]()
    usual, k, held = card_usual(ds, card), 1, card_stands(ds, newest).credit
    while usual is not None and (day := cut + given) <= end:
        after = newest.cut_after(k + 1).day
        already = sum((amount for when, amount in paid if cut < when <= after), ZERO)
        left, taken = usual.left(already, held), min(held, usual.amount)
        if day >= start and cut not in skipped and round_half_up(left) > 0:
            many = f"son {usual.periods} dönemde ödenenlerin medyanı" if usual.periods > 1 else "son dönemde ödenen"
            basis = f"ekstresi henüz yok: karta {many} {_tl(usual.amount)}"
            basis += f", bu dönem için ödenen {_tl(already)} düşüldü" if already else ""
            basis += f", kartta duran {_tl(taken)} düşüldü" if taken else ""
            found.append(_to_pay(ds, card, card, day, left, basis))
        k, cut, held = k + 1, after, held - taken
    return [item for item in found if item.amount > 0]


def _to_pay(ds: Dataset, card: str, account: str, day: date, amount: Decimal, basis: str) -> Due:
    title = ds.accounts[card].label
    return Due(day, PaymentKind.CARD_DUE, title, account, round_half_up(amount), basis, debt=card)


def _statements(ds: Dataset, card: str) -> list[Statement]:
    """The card's TL statements, oldest first."""
    found = [s for s in ds.statements if s.account == card and not s.is_account and s.currency == TRY]
    return sorted(found, key=_cut)


def _cut(s: Statement) -> date:
    return s.cut_date


def _paid_onto(s: Statement) -> list[Transaction]:
    """The rows of the payments a card's statement shows."""
    return [t for t in s.transactions if t.kind in _ONTO_CARD and t.amount < 0]


def paid_in(s: Statement) -> Decimal:
    """What a card's statement shows paid onto the card."""
    return -sum((t.amount for t in _paid_onto(s)), ZERO)


def paid_share(ds: Dataset, card: str) -> PaidShare | None:
    """How much of each of its last six statements the card was paid before the next cut, as the next statement
    shows the payments."""
    shares: list[Decimal] = []
    for before, after in pairwise(_statements(ds, card)):
        if before.total is None or before.total <= 0:
            continue
        shares.append(min(Decimal(1), max(ZERO, paid_in(after) / before.total)))
    shares = shares[-_STATEMENTS:]
    if not shares:
        return None
    return PaidShare(median(shares), sum(1 for s in shares if s >= IN_FULL), len(shares))


def _card_due(ds: Dataset, item: Due) -> Due:
    """A card's due date as it is paid: in full, or at the share of its statements the user pays, less what was paid
    of this one already (Due.paid): nothing more once that share and the minimum payment are paid, or all but the
    kuruş of it (IN_FULL)."""
    if item.paid >= (item.amount + item.paid) * IN_FULL:
        return replace(item, amount=ZERO)
    share = paid_share(ds, item.account)
    if share is None:
        return replace(item, basis=f"{item.basis}; geçmiş ödemesi belgelerde yok, tamamı sayıldı")
    if share.share >= IN_FULL:
        basis = f"{item.basis}; son {share.of} ekstreden {share.full} tanesinin tamamı ödendi, tamamı sayıldı"
        return replace(item, basis=basis)
    usual = round_half_up((item.amount + item.paid) * share.share) - item.paid
    amount = min(item.amount, max(item.minimum or ZERO, usual))
    basis = f"{item.basis}; son {share.of} ekstrede ödenen payın medyanı ekstrenin {pct(share.share)}"
    return replace(item, amount=amount, basis=basis, whole=item.amount)


@dataclass(frozen=True)
class _Payer:
    """The account the forecast counts an item on."""

    account: str
    is_told: bool  # the documents tell it; else the account most is paid from stands in for it
    said: str = ""  # how it was chosen, for the item's basis


@dataclass(frozen=True)
class _Payers:
    """Which account pays what: the cards' payers as the rows tell them, and the account most is paid from."""

    ds: Dataset
    found: Mapping[str, Start]  # the accounts with a forecast
    monthly: Mapping[str, Decimal]  # what each of them pays in a usual month, series apart
    cards: Mapping[str, str]  # card_payers, but for the cards paid from outside now
    outside: Collection[str]  # paid_outside

    def of_payment(self, card: str, day: date) -> str:
        """The account a payment of day to a card left, when no account's list shows it: the one that pays the card,
        while its list does not reach the day; else, of those whose lists do not, the one most is paid from. "" when
        every list shows the day without it: the money came from where no document looks."""
        waiting = [account for account, start in self.found.items() if start.on < day]
        usual = self.cards.get(card, "")
        return usual if usual in waiting else self.main(waiting)

    def main(self, among: Collection[str] | None = None) -> str:
        """The account most is paid from, the one that holds the most among those nothing is paid from; "" for none."""
        accounts = self.found if among is None else among
        return max(accounts, key=lambda a: (self.monthly[a], self.found[a].balance), default="")

    def of(self, item: Due) -> _Payer | None:
        """The account an item leaves or enters: the one the documents tell; else the account most is paid from, as
        what is owed is paid from somewhere. None while no account has a balance."""
        account = item.account
        if item.kind == PaymentKind.CARD_DUE:
            account = self.cards.get(item.debt or item.account, "")
        elif item.kind == PaymentKind.LOAN:
            bank = self.ds.accounts[item.account].bank
            same = [a for a in self.found if self.ds.accounts[a].bank == bank]
            if same:
                payer, alone = self.main(same), len(same) == 1
                how = "bankanın tek TL hesabı" if alone else "bankanın TL hesaplarından en çok ödeme yapılanı"
                return _Payer(payer, alone, f"ödeyen hesap {self.ds.accounts[payer].label} sayıldı ({how})")
        if account in self.found:
            return _Payer(account, True)
        main = self.main()
        if not main:
            return None
        label = self.ds.accounts[main].label
        if item.amount < 0:
            return _Payer(main, False, f"geldiği hesabın bakiyesi belgelerde yok, {label} hesabına sayıldı")
        said = f"hangi hesaptan ödendiği belgelerde yok, en çok ödeme yapılan {label} hesabından sayıldı"
        return _Payer(main, False, said)


def _told_elsewhere(ds: Dataset, ins: Insights, payers: _Payers) -> list[Due]:
    """The payments another document tells before the paying account's own does, on the account they left ("" while no
    account has a balance): a card's, which its statement shows or its receipt tells, by e-mail or the same day; a
    loan's installment, which its receipt tells. The account's list comes once a month: until then the money has left
    it all the same."""
    items: list[Due] = []
    for t in ds.transactions:
        card = ds.accounts.get(t.account)
        if t.kind not in CARD_PAYMENTS or card is None or card.type not in CARD_TYPES or card.id in payers.outside:
            continue
        if t.fingerprint in ds.sides:
            continue
        # A receipt is booked on the card as money out; once a list or a statement shows it, that row stands for it.
        where = "ekstresinde" if t.amount < 0 else "ödeme dekontunda"
        basis = f"kartın {where} {_day(t.date)} günü ödenmiş görünüyor; hesabın o günkü dökümü henüz gelmedi"
        payer = payers.of_payment(card.id, t.date)
        if payer or not payers.found:
            items.append(_to_pay(ds, card.id, payer, t.date, abs(t.amount), basis))
    for loan, receipts in loan_receipts(ds, ins.series).items():
        for rows in receipts:
            day, amount = min(t.date for t in rows), sum((t.amount for t in rows), ZERO)
            basis = f"taksit dekontu {_day(day)} günü ödendiğini söylüyor; hesabın o günkü dökümü henüz gelmedi"
            item = Due(day, PaymentKind.LOAN, ds.accounts[loan].label, loan, amount, basis, debt=loan)
            payer = payers.of(item)
            if payer is None:
                items.append(replace(item, account=""))
            elif day > payers.found[payer.account].on:
                items.append(replace(item, account=payer.account))
    return items


# --- the forecast ------------------------------------------------------------------------------------------------


def _cards_notes(to_come: Sequence[Due], untied: _Untied) -> list[str]:
    """What the card payments no statement asks for yet were counted as."""
    notes: list[str] = []
    if to_come:
        days = ", ".join(f"{item.title} {_day(item.day)} {_tl(item.amount)}" for item in to_come)
        notes.append(
            "Kart ödemeleri: ekstresi henüz gelmemiş dönemler, karta son dönemlerde ödenenlerin medyanıyla beklenen son "
            f"ödeme günlerinde sayıldı ({days})."
        )
    if (elsewhere := untied.elsewhere) is not None:
        notes.append(
            f"Ekstresi belgelerde olmayan kartlara ödenenler: {_window(elsewhere.months)} arasındaki tam ayların "
            f"medyanı, ayda {_tl(elsewhere.monthly)}, günlere yayıldı."
        )
    if (unknown := untied.unknown) is not None:
        since = f"bilinen son ödeme tarihinden ({_day(unknown.after)}) sonrasına" if unknown.after else "günlere"
        notes.append(
            f"Hangi karta gittiği belli olmayan ödemeler: aynı ayların medyanı, ayda {_tl(unknown.monthly)}, "
            f"{since} yayıldı."
        )
    return notes


def _notes(start: Start, spend: Spread | None, to_come: Sequence[Due], untied: _Untied) -> list[str]:
    where = "banka bildirimindeki bakiye" if start.notice else "hesap dökümünün kapanış bakiyesi"
    first = f"Başlangıç: {_day(start.on)} tarihli {where} {_tl(start.stated)}"
    if start.moves:
        first += f"; sonraki {start.moves} dekont ve bildirimle {_signed(start.told - start.stated)}"
    if start.drawn:
        first += f"; sonra başka bir hesabınıza {_tl(start.drawn)} geçti (yalnızca o hesabın belgesi gösteriyor)"
    if start.untold:
        first += (
            f". Ek hesabı olmayan bir hesap eksiye düşmez: arada belgelerde olmayan en az {_tl(start.untold)} girmiş "
            f"olmalı; başlangıç {_tl(start.balance)} sayıldı"
        )
    notes = [f"{first}; {_day(start.through)} sonrasının hareketleri belgelerde yok."]
    if spend is None:
        notes.append("Seri dışı çıkışlar tahmin edilmedi: hesabın belgeleri son tam ayları tam kapsamıyor.")
    else:
        notes.append(
            f"Seri dışı çıkışlar: {_window(spend.months)} arasındaki {len(spend.months)} tam ayın medyanı, ayda "
            f"{_tl(spend.monthly)}, günlere yayıldı."
        )
    return [*notes, *_cards_notes(to_come, untied)]


def _gap_note(start: Start, begin: date, today: date, items: Sequence[Due], spread: Decimal) -> str:
    """What the forecast counted for the days before today the documents do not reach yet; "" for nothing."""
    if (today - start.on).days > GAP_DAYS:
        return f"Son bakiye {(today - start.on).days} gün önceki: aradaki günler tahmin edilmedi, öngörü o bakiyeden başlıyor."
    if not items and not spread:
        return ""
    last = today - timedelta(days=1)
    days = f"{_day(begin)} günü" if begin == last else f"{_day(begin)}–{_day(last)} arası"
    parts = [f"{len(items)} kalem ({_signed(-sum((item.amount for item in items), ZERO))})"] if items else []
    if spread:
        parts.append(f"seri dışı çıkışlardan {_tl(spread)}")
    return f"{days} için belgelerin henüz göstermediği beklenenler de sayıldı: {' ve '.join(parts)}."


def _interest(account: AccountForecast, rate: Decimal | None) -> tuple[Decimal | None, str]:
    """Overdraft interest on the days below zero at a monthly rate a document prints; none without one."""
    below = [-balance for _, balance in account.days if balance < 0]
    if not below:
        return None, ""
    if rate is None:
        return None, "KMH faiz oranı belgelerde yazmadığı için faiz tahmin edilmedi."
    interest = round_half_up(sum(below, ZERO) * rate * 12 / 365)
    shown = f"{rate * 100:.2f}".replace(".", ",")
    return interest, f"KMH faizi: belgedeki aylık %{shown} oranıyla, eksi günler için yaklaşık {_tl(interest)}."


@dataclass
class _Placed:
    """The calendar's items where the forecast counts them (Forecast tells what each list is)."""

    counted: dict[str, list[Due]] = field(default_factory=lambda: defaultdict[str, list[Due]](list))  # by account
    to_come: dict[str, list[Due]] = field(default_factory=lambda: defaultdict[str, list[Due]](list))  # card_dues
    elsewhere: list[Due] = field(default_factory=list[Due])
    outside_income: list[Due] = field(default_factory=list[Due])
    loose: list[Due] = field(default_factory=list[Due])


def is_on_card(ds: Dataset, item: Due) -> bool:
    """Whether a card pays the item: it reaches the accounts with the card's statement."""
    account = ds.accounts.get(item.account)
    return item.kind != PaymentKind.CARD_DUE and account is not None and account.type in CARD_TYPES


def _on_payer(item: Due, payer: _Payer, payers: _Payers, today: date) -> Due | None:
    """The item on the account that pays it, as that account counts it (_still_expected). An account only taken for
    the payer shows nothing of a payment it did not make: that is not late. But what a card's statement asks is owed
    until a document shows it paid, whoever pays it, unless the card is paid from outside."""
    basis = f"{item.basis}; {payer.said}" if payer.said else item.basis
    placed = _still_expected(replace(item, account=payer.account, basis=basis), payers.found[payer.account], today)
    if placed is None or placed.late is None or payer.is_told:
        return placed
    return placed if _is_statement(item) and item.debt not in payers.outside else None


def _beside_accounts(item: Due, abroad: Mapping[str, Start], today: date) -> Due | None:
    """What is paid while no TL account has a balance: from the money in the foreign currency accounts, as the newest
    of their documents tells (_still_expected)."""
    if not abroad:
        return item if item.day >= today else None
    placed = _still_expected(item, max(abroad.values(), key=lambda start: start.on), today)
    return placed if placed is None or placed.late is None or _is_statement(item) else None


def _place(ds: Dataset, ins: Insights, items: Iterable[Due], payers: _Payers, today: date, end: date) -> _Placed:
    """Each item on the account it leaves or enters, or in the list that says why no account's line does."""
    abroad = _outside_starts(ds)
    found = _Placed()
    for item in items:
        taken = _card_due(ds, item) if item.kind == PaymentKind.CARD_DUE else item
        if taken.amount == 0:
            continue  # a partial payer who has paid the usual share of the statement
        account = ds.accounts.get(item.account)
        is_abroad = account is not None and is_outside(account)
        payer = None if is_abroad or is_on_card(ds, item) else payers.of(item)
        if payer is not None:
            placed = _on_payer(taken, payer, payers, today)
            if placed is not None and placed.day <= end:
                found.counted[payer.account].append(placed)
            continue
        if item.day >= today:  # what nobody's balance takes is listed as the calendar lists it: from today on
            found.elsewhere.append(item)
        if is_abroad and item.account in abroad:
            placed = _still_expected(item, abroad[item.account], today)
        else:
            placed = None if is_on_card(ds, item) else _beside_accounts(taken, abroad, today)
        if placed is not None and placed.day <= end:
            (found.outside_income if is_abroad and placed.amount < 0 else found.loose).append(placed)
    since = counted_from(ds, today)
    for card in sorted(newest_statements(ds)):
        for item in statements_to_come(ds, card, today, since, end):
            payer = payers.of(item)
            if payer is not None:
                placed, on = _on_payer(item, payer, payers, today), found.to_come[payer.account]
            else:
                placed, on = _beside_accounts(item, abroad, today), found.loose
            if placed is not None:
                on.append(placed)
    for item in _told_elsewhere(ds, ins, payers):
        if item.account and _begin(payers.found[item.account], today) <= item.day <= end:
            found.counted[item.account].append(item)
        elif not item.account and any(start.on < item.day for start in abroad.values()):
            found.loose.append(item)  # it left a currency account whose own list has not reached the day
    return found


def forecast(
    ds: Dataset,
    ins: Insights,
    today: date,
    items: Sequence[Due],
    days: int = HORIZON,
    overdraft_rates: Mapping[str, Decimal] | None = None,
) -> Forecast:
    """The balances of the bank accounts in TL from today on, for days days, with the calendar's items from
    counted_from(ds, today) on: an account counts those dated after the newest day its balance knows of, the days
    before today among them too, and those that are late (_still_expected). Overdraft rates (monthly, by account) come
    from the documents; none prints one yet, so no interest is estimated."""
    end = horizon_end(today, days)
    found, skipped = starts(ds)
    usual = {account: spreads(ds, ins, account) for account in found}
    monthly = {account: sum((s.monthly for s in both if s is not None), ZERO) for account, both in usual.items()}
    outside = paid_outside(ds, found)
    cards = {card: account for card, account in card_payers(ds).items() if card not in outside}
    payers = _Payers(ds, found, monthly, cards, outside)
    placed = _place(ds, ins, items, payers, today, end)
    rates = overdraft_rates or {}
    accounts = [
        _account(
            ds,
            start,
            _Counted(
                account,
                placed.counted[account],
                usual[account],
                sorted(placed.to_come[account], key=lambda item: (item.day, item.title)),
                _untied(ds, account, usual[account][1], _last_due(payers, account, placed.counted[account], today)),
            ),
            today,
            end,
            rates.get(account),
        )
        for account, start in found.items()
    ]
    notes = [
        "Bu bir tahmindir: belgelerdeki son bakiyeden ve geçmiş ödemelerden çıkarıldı.",
        "Düzenli ödemeler en son hangi hesaptan ödendiyse oradan, gelirler en son hangi hesaba geldiyse oraya sayıldı.",
        "Seri dışındaki düzensiz gelirler ve kendi hesaplarınız arasındaki transferler öngörüye girmez.",
    ]
    if uncounted := _uncounted(ds, ins, today):
        notes.append(uncounted)
    if by_card := sum(1 for item in placed.elsewhere if is_on_card(ds, item)):
        notes.append(f"Kartla ödenen {by_card} kalem kartın ekstresine girer; hesaptan kart ödemesiyle çıkar.")
    abroad = placed.outside_income
    if abroad:
        notes.append(
            f"Döviz ve yatırım hesaplarına {len(abroad)} gelir bekleniyor, bugünkü kurla toplam "
            f"{_tl(-sum((item.amount for item in abroad), ZERO))}: TL hesaplarına bozdurdukça geçer, bu yüzden TL "
            "çizgisinde yok."
        )
    loose = sorted(placed.loose, key=lambda item: (item.day, item.kind, item.title))
    return Forecast(today, end, accounts, placed.elsewhere, skipped, notes, outside_income=abroad, loose=loose)


_UNCOUNTED_DAYS = 90  # how far back the income the forecast does not expect again is named
_UNCOUNTED_NAMED = 3  # the payers named by name; the rest are counted


def _uncounted(ds: Dataset, ins: Insights, today: date) -> str:
    """The income of the last _UNCOUNTED_DAYS the forecast does not expect again, by payer, the most first: no
    running series made of it, or one that ended. A deposit's interest is counted (earned), not money that came into
    it from someone; "" for none. The user can say an income comes every month (`_düzenli_gelir`): a salary that just
    started has no series yet."""
    since = today - timedelta(days=_UNCOUNTED_DAYS - 1)
    running = {fold(s.merchant) for s in ins.income if s.running}
    ended = {fold(s.merchant) for s in ins.income if not s.running} | set(ds.ended)
    totals: dict[str, Decimal] = defaultdict(Decimal)
    names: dict[str, str] = {}
    for t in ds.transactions:
        account = ds.accounts.get(t.account)
        if (
            t.kind != TransactionKind.INCOME
            or t.amount >= 0
            or not since <= t.date <= today
            or account is None
            or (account.type == AccountType.DEPOSIT and _posted_interest(t))
            or fold(t.merchant or t.description) in running
        ):
            continue
        key = fold(t.merchant or t.description)
        totals[key] -= t.amount
        names.setdefault(key, t.merchant or t.description)
    if not totals:
        return ""
    ranked = sorted(totals, key=lambda key: (-totals[key], key))
    named = [
        f"{names[key]} {_tl(totals[key])}" + (" (bitti)" if key in ended else "") for key in ranked[:_UNCOUNTED_NAMED]
    ]
    rest = len(ranked) - len(named)
    listed = ", ".join(named) + (f" ve {rest} kaynak daha" if rest else "")
    return (
        f"Son {_UNCOUNTED_DAYS} günde ({_day(since)}–{_day(today)}) gelen ama öngörünün yeniden beklemediği gelirler: "
        f"{listed}. Her ay düzenli gelmedikleri ya da bittikleri için sayılmadılar; her ay geleceğini bildiğiniz bir "
        "geliri düzenli ödemelerinize ekleyebilirsiniz."
    )


_INTEREST_DAYS = 30  # a deposit's daily interest is read from its interest rows of this many days at most
_INTEREST_LEAST = 3  # and of this many days at least
# A posting that pays a fifth more or less for each TL than the postings after it was paid at another rate: banks
# change a deposit's rate (a new customer's rate ends, the policy rate moves), and the rows tell it only by their size.
_RATE_CHANGE = Decimal("0.2")
# The most a TL of a deposit earns in a day. A posting that pays more for the balances it is found to pay for pays for
# more than the documents show (a term's interest paid at its end, days a missing list leaves out): it tells no rate.
_MOST_A_DAY = MOST_INTEREST / 365


def _posted_interest(t: Transaction) -> bool:
    """Whether a row is interest a bank posted: income as its document reads it (the interest, the tax withheld from
    it). Money that came in from someone, or from an own account whose other side no document shows, is income the
    ledger worked out of a transfer (reason.transfer): it is no interest, whatever account it came into. Until v1.2.1
    every income row of a deposit was its interest, and a transfer into it, taken for a day's interest, made the
    forecast grow by a third a day."""
    return t.kind == TransactionKind.INCOME and t.reason.transfer is None


@dataclass(frozen=True)
class _Posting:
    """A day's interest as the bank posted it, with the end-of-day balances that earned it."""

    day: date
    interest: Decimal  # net: the tax withheld from it counted in
    base: Decimal  # the sum of the balances at the end of the days it pays for


def _rate(postings: Sequence[_Posting]) -> Decimal:
    return sum((p.interest for p in postings), ZERO) / sum((p.base for p in postings), ZERO)


def _postings(rows: Sequence[Transaction], interest: Mapping[date, Decimal], start: Start) -> list[_Posting]:
    """Each posting day's interest over the balances it pays for. A bank posts the interest daily (a weekend's on the
    Monday), each posting for the end-of-day balances since the posting before it; the first for the day before it.
    The balances come back from the one the account's document prints, row by row."""
    first = min(interest)
    moved: dict[date, Decimal] = defaultdict(Decimal)
    for t in rows:
        moved[t.date] += t.amount  # above zero money out, as a row's
    held: dict[date, Decimal] = {}
    balance, day = start.stated, start.on
    while day >= first:
        balance += moved[day]  # the balance at the end of the day before
        held[day - timedelta(days=1)] = max(balance, ZERO)
        day -= timedelta(days=1)
    postings: list[_Posting] = []
    since = first - timedelta(days=1)
    for day in sorted(interest):
        base = sum((held[since + timedelta(days=n)] for n in range((day - since).days)), ZERO)
        postings.append(_Posting(day, interest[day], base))
        since = day
    return postings


def earned(ds: Dataset, account: str, start: Start) -> Earned | None:
    """What a deposit earns, from its documents: its interest rows (the interest the bank posted on it, the tax
    withheld from it counted in: _posted_interest) of the last _INTEREST_DAYS up to the day its newest balance is of,
    over the balances that earned them, at the rate the newest postings tell: older postings count only while they were
    paid at the same rate (_RATE_CHANGE), so a rate that fell (or rose) is the one carried on. A posting that pays more
    than a deposit earns (_MOST_A_DAY) tells no rate. None for any other account, or before _INTEREST_LEAST days of
    interest rows."""
    found = ds.accounts.get(account)
    if found is None or found.type != AccountType.DEPOSIT:
        return None
    until = start.on
    rows = [t for t in ds.transactions if t.account == account and t.date <= until]
    since = until - timedelta(days=_INTEREST_DAYS - 1)
    interest: dict[date, Decimal] = defaultdict(Decimal)
    for t in rows:
        if _posted_interest(t) and t.date >= since:
            interest[t.date] -= t.amount
    if sum(interest.values(), ZERO) <= 0 or (until - min(interest)).days + 1 < _INTEREST_LEAST:
        return None
    postings = [p for p in _postings(rows, interest, start) if 0 < p.base and p.interest <= p.base * _MOST_A_DAY]
    run: list[_Posting] = []
    while postings:
        now = postings[-1]
        if run and abs(now.interest / now.base - _rate(run)) > _rate(run) * _RATE_CHANGE:
            break
        run.insert(0, postings.pop())
    if not run or (rate := _rate(run)) <= 0:
        return None
    before = _rate(postings) if postings else None
    total = sum((p.interest for p in run), ZERO)
    return Earned(rate, total, run[0].day, until, max(start.balance, ZERO) * rate, before)


@dataclass(frozen=True)
class _Counted:
    """What an account's forecast counts beside its balance."""

    account: str
    items: list[Due]  # the calendar's items it pays or receives, and what another document tells of it
    usual: tuple[Spread | None, Spread | None]  # spreads: money out outside the series, card payments
    to_come: list[Due]  # its cards' statements to come, by day (statements_to_come)
    untied: _Untied  # its card payments no card's due day takes


def _account(
    ds: Dataset, start: Start, counted: _Counted, today: date, end: date, rate: Decimal | None
) -> AccountForecast:
    begin = _begin(start, today)
    account, items, (spend, cards) = counted.account, counted.items, counted.usual
    expected = [*items, *counted.to_come]
    by_day: dict[date, Decimal] = defaultdict(Decimal)
    for item in expected:
        by_day[item.day] += item.amount
    gained = earned(ds, account, start)
    earning = gained.rate if gained is not None else ZERO  # a deposit's interest a day, for one TL
    balance, day, spread_before = start.balance, begin, ZERO
    points: list[tuple[date, Decimal]] = []
    filled: list[tuple[date, Decimal]] = []
    while day <= end:
        spread = (spend.on(day) if spend is not None else ZERO) + counted.untied.on(day)
        balance += max(balance, ZERO) * earning - by_day[day] - spread  # the day's interest on what it starts with
        if day >= today:
            points.append((day, round_half_up(balance)))
        else:
            filled.append((day, round_half_up(balance)))
            spread_before += spread
        day += timedelta(days=1)
    notes = _notes(start, spend, counted.to_come, counted.untied)
    before = [item for item in expected if item.day < today]
    if gap := _gap_note(start, begin, today, before, round_half_up(spread_before)):
        notes.insert(1, gap)
    found = AccountForecast(
        account,
        ds.accounts[account].label,
        start,
        points,
        sorted(items, key=lambda item: (item.day, item.kind, item.title)),
        spend,
        cards,
        notes,
        counted.to_come,
        filled,
    )
    found.interest, note = _interest(found, rate)
    if note:
        found.notes.append(note)
    found.earned = gained
    if gained is not None:
        changed = ""
        if gained.before is not None:
            changed = (
                f" Oran {_day(gained.first)} tarihinde değişti: önceki günlerde işlenen faiz yıllık net yaklaşık "
                f"%{_yearly(gained.before)} ediyordu."
            )
        found.notes.append(
            f"Faiz geliri: {_day(gained.first)}–{_day(gained.last)} arasında işlenen net faiz {_tl(gained.total)}; "
            f"bakiyenin yıllık net getirisi yaklaşık %{_yearly(gained.rate)}.{changed} Öngörü her gün bakiyeye bu "
            f"oranla faiz ekler: bugünkü bakiyeyle günde {_tl(round_half_up(gained.daily))}."
        )
    found.overdraft = ds.accounts[account].type == AccountType.OVERDRAFT
    if found.overdraft:
        found.notes.append("Ek hesap (KMH): eksi bakiye kullanılan krediyi gösterir; eksiye düşmesi uyarı sayılmaz.")
    elif spend is not None and (topped := funded_by_own(ds, account, spend.months)) is not None:
        found.funded = True
        found.notes.append(
            f"Bu hesaba kendi hesaplarınızdan düzenli para aktarılıyor: {_window(spend.months)} arasında "
            f"{_tl(topped[0])} geldi, hesaptan {_tl(topped[1])} çıktı. Öngörü bu aktarmaları saymaz; bu hesabın eksi "
            "günleri uyarı sayılmaz."
        )
    return found
