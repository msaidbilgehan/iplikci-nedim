"""The balances ahead (F09; docs/domain/interpretation.md, "Nakit akışı öngörüsü"): day by day, per bank account in
TL, for the next 60 days. An estimate (tahmin), always labelled as one.

* The start is today's balance as far as the documents tell: the newest balance a document prints (an account list's
  closing balance, or a bank notice's balance after its row) moved by the receipts and notices that came after it.
* On top of it come the calendar's items the account pays or receives: the regular and periodic payments last paid
  from it, the income last paid into it, the loans' installments and the cards' due dates it pays (in full or in part,
  as the user paid the card's statements before). What the user pays is paid whether the documents tell the account or
  not: a card nobody is seen paying, a seller's first bill or a payment from an account whose balance no document
  prints is counted on the account most is paid from, and its basis says so.
* The account's other money out is spread evenly over each month's days: the median month of its last six complete
  months. Its card payments are a median apart, and fall on the days they are paid: the due dates the cards' next
  statements will have. What came in outside the series is not counted on: irregular income is never projected.
* The days between the balance a document printed and today count too, up to as many days as the forecast looks
  ahead: what was expected on them (a salary paid on the 1st, read on the 2nd from the list of the 31st) is in
  today's balance unless a document says otherwise, and so is a card's payment its own statement shows before the
  account's list does. The items and the spread of those days are counted before today's, and a note says so.
* What the documents passed without showing is late, not gone: it is expected on the first day they do not reach, for
  LATE days.
"""

from calendar import monthrange
from collections import defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from decimal import Decimal
from itertools import pairwise
from statistics import median

from .analysis import MOST_INTEREST, Dataset, Start, cards_named, own_sides, start_of, whole
from .domain.codes import CARD_TYPES, AccountType, PaymentKind, TransactionKind
from .domain.labels import format_amount
from .domain.models import TRY, Account, Statement, Transaction
from .domain.money import round_half_up
from .domain.text import fold
from .insights import FULL, Insights, Series, month_name, month_of, pct
from .upcoming import HORIZON, Due, horizon_end, newest_statements

ESTIMATE = "tahmin"  # what every forecast is labelled (F09)
ZERO = Decimal(0)
# The accounts with a balance from day to day; foreign currency and gold move with their rates and are left out.
BANK_TYPES = (AccountType.CURRENT, AccountType.OVERDRAFT, AccountType.DEPOSIT)
# The accounts the forecast leaves out, as their value moves with a rate or a market (app.now.outside lists them).
OUTSIDE_TYPES = frozenset({AccountType.FX, AccountType.GOLD, AccountType.BROKERAGE})
CARD_PAYMENTS = (TransactionKind.CARD_PAYMENT, TransactionKind.CARD_PAYMENT_NO_STATEMENT)
# A card's own row of a payment to it: a transfer from another bank is an own transfer once the ledger has paired it.
_ONTO_CARD = (*CARD_PAYMENTS, TransactionKind.OWN_TRANSFER)
# A balance this much older than the newest document says nothing about today (interpretation.md, "Eski belge").
STALE_DAYS = 180
GAP_DAYS = HORIZON  # the days before today a forecast fills in at most, as many as it looks ahead
_BASE_MONTHS = 6  # the complete months the money spread over the days is the median month of
_STATEMENTS = 6  # the card statements whose payments tell how the user pays the card
IN_FULL = Decimal("0.99")  # a statement paid this much of before the next cut was paid in full
_DUE_AFTER = 10  # the days from a cut to its due date when none of the card's statements prints one
LATE = 10  # days a payment or an income the documents do not show on its day is still expected: a weekend, a holiday


@dataclass(frozen=True)
class Spread:
    """Money out the documents tie to no day: the median month, spread evenly over each month's days."""

    monthly: Decimal
    months: tuple[str, ...]  # the complete months it is the median of
    after: date | None = None  # only on the days after this one (card payments after the last due date known)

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
    cards: Spread | None  # card payments beyond the due dates known: the median month
    notes: list[str]  # what the forecast assumes, in Turkish, each with its window and numbers
    # The card payments to come on the days they are expected: each card at its next statements' due dates
    # (card_payments, statements_to_come). No statement asks them yet, so they are no items of the calendar.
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
    """The first day the forecast needs the calendar's items from: LATE days before the earliest day an account's
    balance does not know of yet, as what its documents passed without showing may still come (_still_expected)."""
    known = [*starts(ds)[0].values(), *_outside_starts(ds).values()]
    return min([today, *(_begin(start, today) for start in known)]) - timedelta(days=LATE)


def _still_expected(item: Due, start: Start, today: date) -> Due | None:
    """The item as an account counts it: on its own day where its documents do not reach it; on the first day they do
    not reach when its list shows the day without it, for LATE days. None after them, and for a day before a balance a
    notice prints: that balance knows of the day, but no document tells its rows."""
    begin = _begin(start, today)
    if item.day >= begin:
        return item
    if start.notice or item.day > start.on or (begin - item.day).days > LATE:
        return None
    basis = f"{item.basis}; {_day(item.day)} günü bekleniyordu, o günü gösteren belgede yok"
    return replace(item, day=begin, late=item.day, basis=basis)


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


def card_paid(ds: Dataset) -> Callable[[Transaction], str]:
    """The card a bank account's row pays (its id): the one whose last digits it names, else the one whose own statement
    shows the same payment (analysis.own_sides: a transfer from another bank too), else its bank's only card; "" for a
    row that pays none, or tells none of them (a bank with two cards, a row that names neither)."""
    cards = {card.id: card for card in ds.accounts.values() if card.type in CARD_TYPES}
    sides = own_sides(ds.transactions, ds.accounts)

    def card_of(t: Transaction) -> str:
        source = ds.accounts.get(t.account)
        if t.amount <= 0 or source is None or source.id in cards:
            return ""
        other = sides.get(t.fingerprint)
        shown = other.account if other is not None and other.account in cards else ""
        if t.kind not in CARD_PAYMENTS:
            return shown
        named = cards_named(t, ds.accounts)
        if named and shown not in named:
            return next(card for card in cards if card in named)
        at_bank = [card.id for card in cards.values() if card.bank == source.bank]
        return shown or (at_bank[0] if len(at_bank) == 1 else "")

    return card_of


def card_payers(ds: Dataset, card_of: Callable[[Transaction], str]) -> dict[str, str]:
    """The bank account that paid each card last, by the card; the cards no row pays (card_paid) are not in it."""
    return {card: t.account for t in ds.transactions if (card := card_of(t))}  # by day: the last one is the newest


def _paid_on(ds: Dataset, card_of: Callable[[Transaction], str]) -> dict[str, list[date]]:
    """The days each card was paid on, by the card, as the accounts' rows and the card's own tell."""
    days: dict[str, list[date]] = defaultdict(list)
    for t in ds.transactions:
        account = ds.accounts.get(t.account)
        on_card = account is not None and account.type in CARD_TYPES
        if card := (t.account if t.kind in _ONTO_CARD else "") if on_card else card_of(t):
            days[card].append(t.date)
    return days


def paid_to_cards(
    ds: Dataset, account: str, months: Collection[str], card_of: Callable[[Transaction], str]
) -> dict[str, Decimal]:
    """What the account's card payments of those months brought each card, by the card; under "" what went to a card
    the rows do not tell."""
    found: dict[str, Decimal] = defaultdict(Decimal)
    for t in ds.transactions:
        if t.account == account and t.kind in CARD_PAYMENTS and t.amount > 0 and month_of(t.date) in months:
            found[card_of(t)] += t.amount
    return dict(found)


def _dues_to_come(ds: Dataset, card: str, paid_on: Collection[date], start: date, end: date) -> list[tuple[date, str]]:
    """The due dates from start to end of the card's statements to come, each with why no statement asks for it: every
    cut after the newest statement's as that one tells it (Statement.cut_after), as many days on as the card's last
    statements gave; the newest statement's own when it asks something and prints no due date. A statement already
    paid (between its cut and the next, before it came itself), one the ledger does not wait for (Quiet) and a closed
    card's ask nothing. None for a card no statement shows."""
    newest = newest_statements(ds).get(card)
    if newest is None or card in ds.closed:
        return []
    skipped = {cut.day for cut in ds.quiet[card].skipped} if card in ds.quiet else set[date]()
    terms = [
        (s.due_date - s.cut_date).days
        for s in sorted(ds.statements, key=_cut)
        if s.account == card and not s.is_account and s.due_date is not None
    ][-_STATEMENTS:]
    given = timedelta(days=round(median(terms)) if terms else _DUE_AFTER)
    is_undated = newest.due_date is None and newest.total is not None and newest.total > 0
    found: list[tuple[date, str]] = []
    k, cut = (0, newest.cut_date) if is_undated else (1, newest.cut_after(1).day)
    while (day := cut + given) <= end:
        after = newest.cut_after(k + 1).day
        if day >= start and cut not in skipped and not any(cut < paid <= after for paid in paid_on):
            found.append((day, "ekstresi henüz yok" if k else "ekstresi son ödeme gününü yazmıyor"))
        k, cut = k + 1, after
    return found


def card_payments(
    ds: Dataset,
    account: str,
    cards: Spread,
    paid: Mapping[str, Decimal],
    paid_on: Mapping[str, Collection[date]],
    start: date,
    end: date,
) -> tuple[list[Due], Spread | None]:
    """The median month's card payments on the days they will be paid, and what stays spread over the days.

    Each card the account paid in the months of the median (paid: paid_to_cards) takes its share of them, on every due
    date to come of its statements after the newest one: the newest statement, paid or not, stands for itself. A card
    closed since takes its share with it. What went to a card the rows do not tell, or whose statements no document
    shows, stays spread (on the days after cards.after)."""
    whole_ = sum(paid.values(), ZERO)
    if whole_ <= 0:
        return [], cards
    found: list[Due] = []
    left = cards.monthly
    months = f"{_window(cards.months)} arasındaki {len(cards.months)} tam ayın"
    for card, amount in paid.items():
        share = cards.monthly * amount / whole_
        if card in ds.closed:
            left -= share
            continue
        if not card or newest_statements(ds).get(card) is None or round_half_up(share) <= 0:
            continue
        left -= share
        found += [
            _to_pay(ds, card, account, day, share, f"{why}: {months} kart ödemelerinin medyanından bu karta düşen pay")
            for day, why in _dues_to_come(ds, card, paid_on.get(card, ()), start, end)
        ]
    rest = replace(cards, monthly=left) if round_half_up(left) > 0 else None
    return sorted(found, key=lambda item: (item.day, item.title)), rest


def statements_to_come(
    ds: Dataset, card: str, account: str, paid_on: Collection[date], start: date, end: date
) -> list[Due]:
    """The next statements of a card no account's card payments tell of (one nobody is seen paying, or paid by a
    transfer from another bank), on the days they are paid: each at the median of what the card's last statements show
    paid. None for a card not in use: its newest statement is empty (no row, nothing to pay), or came STALE_DAYS ago."""
    newest = newest_statements(ds).get(card)
    if newest is None or (start - newest.cut_date).days > STALE_DAYS:
        return []
    if not newest.transactions and newest.total is not None and newest.total <= 0:
        return []
    statements = sorted((s for s in ds.statements if s.account == card and s.currency == TRY), key=_cut)
    paid = [paid_in(s) for s in statements[1:]][-_STATEMENTS:]  # the first one's payments are of a debt not seen
    usual = median(paid) if paid else ZERO
    if round_half_up(usual) <= 0:
        return []
    basis = f"kartın son {len(paid)} ekstresinde görünen ödemelerin medyanı"
    return [
        _to_pay(ds, card, account, day, usual, f"{why}: {basis}")
        for day, why in _dues_to_come(ds, card, paid_on, start, end)
    ]


def _to_pay(ds: Dataset, card: str, account: str, day: date, amount: Decimal, basis: str) -> Due:
    title = ds.accounts[card].label
    return Due(day, PaymentKind.CARD_DUE, title, account, round_half_up(amount), basis, debt=card)


def _cut(s: Statement) -> date:
    return s.cut_date


def paid_in(s: Statement) -> Decimal:
    """What a card's statement shows paid onto the card."""
    return -sum((t.amount for t in s.transactions if t.kind in _ONTO_CARD and t.amount < 0), ZERO)


def paid_share(ds: Dataset, card: str) -> PaidShare | None:
    """How much of each of its last six statements the card was paid before the next cut, as the next statement
    shows the payments."""
    statements = sorted(
        (s for s in ds.statements if s.account == card and not s.is_account and s.currency == TRY),
        key=lambda s: s.cut_date,
    )
    shares: list[Decimal] = []
    for before, after in pairwise(statements):
        if before.total is None or before.total <= 0:
            continue
        shares.append(min(Decimal(1), max(ZERO, paid_in(after) / before.total)))
    shares = shares[-_STATEMENTS:]
    if not shares:
        return None
    return PaidShare(median(shares), sum(1 for s in shares if s >= IN_FULL), len(shares))


def _card_due(ds: Dataset, item: Due) -> Due:
    """A card's due date as it is paid: in full, or at the share of its statements the user paid."""
    share = paid_share(ds, item.account)
    if share is None:
        return replace(item, basis=f"{item.basis}; geçmiş ödemesi belgelerde yok, tamamı sayıldı")
    if share.share >= IN_FULL:
        basis = f"{item.basis}; son {share.of} ekstreden {share.full} tanesinin tamamı ödendi, tamamı sayıldı"
        return replace(item, basis=basis)
    amount = min(item.amount, max(item.minimum or ZERO, round_half_up(item.amount * share.share)))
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
    cards: Mapping[str, str]  # card_payers

    def of_card(self, card: str) -> str:
        """The account a card's payments are counted on; "" while no account has a balance."""
        payer = self.cards.get(card, "")
        return payer if payer in self.found else self.main()

    def main(self, among: Collection[str] | None = None) -> str:
        """The account most is paid from, the one that holds the most among those nothing is paid from; "" for none."""
        accounts = self.found if among is None else among
        return max(accounts, key=lambda a: (self.monthly[a], self.found[a].balance), default="")

    def of(self, item: Due) -> _Payer | None:
        """The account an item leaves or enters: the one the documents tell; else the account most is paid from, as
        what is owed is paid from somewhere. None while no account has a balance."""
        account = item.account
        if item.kind == PaymentKind.CARD_DUE:
            account = self.cards.get(item.account, "")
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


def _told_by_cards(ds: Dataset, payers: _Payers) -> list[Due]:
    """The card payments no account's list shows yet, on the account that pays the card: the card's statement comes by
    e-mail, a receipt the same day, the account's own list once a month. The money has left the account all the same."""
    sides = own_sides(ds.transactions, ds.accounts)
    items: list[Due] = []
    for t in ds.transactions:
        card = ds.accounts.get(t.account)
        if t.kind not in CARD_PAYMENTS or card is None or card.type not in CARD_TYPES or t.fingerprint in sides:
            continue
        if t.amount > 0 and not t.provisional:
            continue  # a receipt is booked on the card as money out; one a list or a statement shows is told by it
        payer = payers.of_card(card.id)
        if payer and t.date > payers.found[payer].on:
            where = "ekstresinde" if t.amount < 0 else "ödeme dekontunda"
            basis = f"kartın {where} {_day(t.date)} günü ödenmiş görünüyor; hesabın o günkü dökümü henüz gelmedi"
            items.append(_to_pay(ds, card.id, payer, t.date, abs(t.amount), basis))
    return items


# --- the forecast ------------------------------------------------------------------------------------------------


def _cards_note(cards: Spread, placed: Sequence[Due], rest: Spread | None) -> str:
    """What the card payments were counted as: the median month, on the cards' due days; the rest spread."""
    text = f"Kart ödemeleri: aynı ayların medyanı, ayda {_tl(cards.monthly)}"
    if placed:
        days = ", ".join(f"{item.title} {_day(item.day)} {_tl(item.amount)}" for item in placed)
        text += f"; kartların beklenen son ödeme günlerinde sayıldı ({days})"
    if rest is not None:
        text += f"; hangi karta gittiği belli olmayan {_tl(rest.monthly)}" if placed else ""
        if rest.after is not None:
            text += f"{' ' if placed else '; '}bilinen son ödeme tarihinden ({_day(rest.after)}) sonrasına yayıldı"
        elif placed:
            text += " günlere yayıldı"
    return text + "."


def _others_note(others: Sequence[Due]) -> str:
    """The card payments expected that the account's own rows do not tell of (statements_to_come)."""
    by_day = sorted(others, key=lambda item: (item.day, item.title))
    days = ", ".join(f"{item.title} {_day(item.day)} {_tl(item.amount)}" for item in by_day)
    return f"Bu hesabın hareketlerinde görünmeyen kart ödemeleri, kartların kendi ekstrelerinden: {days}."


def _notes(
    start: Start,
    spend: Spread | None,
    cards: Spread | None,
    placed: Sequence[Due],
    others: Sequence[Due],
    rest: Spread | None,
) -> list[str]:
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
    if cards is not None:
        notes.append(_cards_note(cards, placed, rest))
    if others:
        notes.append(_others_note(others))
    return notes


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
    elsewhere: list[Due] = field(default_factory=list[Due])
    outside_income: list[Due] = field(default_factory=list[Due])
    loose: list[Due] = field(default_factory=list[Due])


def _is_on_card(ds: Dataset, item: Due) -> bool:
    """Whether a card pays the item: it reaches the accounts with the card's statement."""
    account = ds.accounts.get(item.account)
    return item.kind != PaymentKind.CARD_DUE and account is not None and account.type in CARD_TYPES


def _place(ds: Dataset, items: Iterable[Due], payers: _Payers, today: date, end: date) -> _Placed:
    """Each item on the account it leaves or enters, as that account counts it (_still_expected), or in the list that
    says why no account's line does."""
    abroad = _outside_starts(ds)
    found = _Placed()
    for item in items:
        taken = _card_due(ds, item) if item.kind == PaymentKind.CARD_DUE else item
        account = ds.accounts.get(item.account)
        is_abroad = account is not None and is_outside(account)
        payer = None if is_abroad or _is_on_card(ds, item) else payers.of(item)
        if payer is not None:
            basis = f"{taken.basis}; {payer.said}" if payer.said else taken.basis
            placed = _still_expected(
                replace(taken, account=payer.account, basis=basis), payers.found[payer.account], today
            )
            # An account only taken for the payer shows nothing of a payment it did not make: that is not late.
            if placed is not None and placed.day <= end and (payer.is_told or placed.late is None):
                found.counted[payer.account].append(placed)
            continue
        if item.day >= today:  # what nobody's balance takes is listed as the calendar lists it: from today on
            found.elsewhere.append(item)
        if is_abroad and item.account in abroad:
            placed = _still_expected(item, abroad[item.account], today)
        else:
            placed = taken if item.day >= today and not _is_on_card(ds, item) else None
        if placed is not None:
            (found.outside_income if is_abroad and placed.amount < 0 else found.loose).append(placed)
    for item in _told_by_cards(ds, payers):
        if _begin(payers.found[item.account], today) <= item.day <= end:
            found.counted[item.account].append(item)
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
    card_of = card_paid(ds)
    usual = {account: spreads(ds, ins, account) for account in found}
    monthly = {account: sum((s.monthly for s in both if s is not None), ZERO) for account, both in usual.items()}
    payers = _Payers(ds, found, monthly, card_payers(ds, card_of))
    placed = _place(ds, items, payers, today, end)
    # The cards the accounts' own card payments tell of take their share of those; the others their own statements'.
    paid = {
        account: paid_to_cards(ds, account, cards.months, card_of) if cards is not None else {}
        for account, (_, cards) in usual.items()
    }
    paid_on = _paid_on(ds, card_of)
    newest = newest_statements(ds)
    others: dict[str, list[Due]] = defaultdict(list)
    for card in sorted(newest.keys() - {card for by_card in paid.values() for card in by_card}):
        payer = payers.of_card(card)
        begin = _begin(found[payer], today) if payer else today
        others[payer] += statements_to_come(ds, card, payer, paid_on.get(card, ()), begin, end)
    # Each card's due date, by card: the calendar's while the newest statement asks something, that statement's once it
    # is paid (the payment is in its payer's balance then).
    dues = {card: s.due_date for card, s in newest.items() if s.due_date is not None}
    dues |= {item.account: item.day for item in items if item.kind == PaymentKind.CARD_DUE}
    rates = overdraft_rates or {}
    accounts = [
        _account(
            ds,
            start,
            _Counted(account, placed.counted[account], usual[account], paid[account], paid_on, others[account]),
            today,
            end,
            dues,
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
    if by_card := sum(1 for item in placed.elsewhere if _is_on_card(ds, item)):
        notes.append(f"Kartla ödenen {by_card} kalem kartın ekstresine girer; hesaptan kart ödemesiyle çıkar.")
    outside = placed.outside_income
    if outside:
        notes.append(
            f"Döviz ve yatırım hesaplarına {len(outside)} gelir bekleniyor, bugünkü kurla toplam "
            f"{_tl(-sum((item.amount for item in outside), ZERO))}: TL hesaplarına bozdurdukça geçer, bu yüzden TL "
            "çizgisinde yok."
        )
    loose = sorted([*placed.loose, *others[""]], key=lambda item: (item.day, item.kind, item.title))
    return Forecast(today, end, accounts, placed.elsewhere, skipped, notes, outside_income=outside, loose=loose)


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
    items: list[Due]  # the calendar's items it pays or receives
    usual: tuple[Spread | None, Spread | None]  # spreads: money out outside the series, card payments
    paid: Mapping[str, Decimal]  # what its card payments of the spread's months brought each card (paid_to_cards)
    paid_on: Mapping[str, Collection[date]]  # the days each card was paid on, whoever paid
    others: list[Due]  # the card payments to come its rows do not tell of (statements_to_come)


def _account(
    ds: Dataset,
    start: Start,
    counted: _Counted,
    today: date,
    end: date,
    dues: Mapping[str, date],
    rate: Decimal | None,
) -> AccountForecast:
    begin = _begin(start, today)
    account, items, (spend, cards) = counted.account, counted.items, counted.usual
    placed: list[Due] = []
    rest: Spread | None = None
    if cards is not None:
        # Its card payments stand for the statements to come of the cards it paid. Until the latest due date of those
        # cards' newest statements, the statements stand for them, paid or not, whichever account pays them (the dues
        # it pays are among its items): a card paid lately from another account than before is not paid twice, and a
        # statement paid before its due date leaves the forecast as it was.
        known = [day for card, day in dues.items() if card in counted.paid]
        known += [item.day for item in items if item.kind == PaymentKind.CARD_DUE]
        if known := [day for day in known if day >= begin]:
            cards = replace(cards, after=max(known))
        # They fall on the days they will be paid, not a little every day: a card's payment leaves at its due date
        # (until v1.3.0 the whole median was spread over the days, and the line only ever sank).
        placed, rest = card_payments(ds, account, cards, counted.paid, counted.paid_on, begin, end)
    by_day: dict[date, Decimal] = defaultdict(Decimal)
    for item in [*items, *placed, *counted.others]:
        by_day[item.day] += item.amount
    gained = earned(ds, account, start)
    earning = gained.rate if gained is not None else ZERO  # a deposit's interest a day, for one TL
    balance, day, spread_before = start.balance, begin, ZERO
    points: list[tuple[date, Decimal]] = []
    filled: list[tuple[date, Decimal]] = []
    while day <= end:
        spread = sum((s.on(day) for s in (spend, rest) if s is not None), ZERO)
        balance += max(balance, ZERO) * earning - by_day[day] - spread  # the day's interest on what it starts with
        if day >= today:
            points.append((day, round_half_up(balance)))
        else:
            filled.append((day, round_half_up(balance)))
            spread_before += spread
        day += timedelta(days=1)
    notes = _notes(start, spend, cards, placed, counted.others, rest)
    before = [item for item in [*items, *placed, *counted.others] if item.day < today]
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
        sorted([*placed, *counted.others], key=lambda item: (item.day, item.title)),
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
