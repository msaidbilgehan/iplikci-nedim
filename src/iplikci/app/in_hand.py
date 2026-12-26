"""The money in hand, day by day (F23): from the last income that carries the month to the next one, what there was,
what comes in, what is paid, and what is left when everything expected is paid. The interface draws it as a bundle of
threads: an income's join it, a payment's leave it.

What counts is what the user holds: the TL accounts with the foreign currency and the investments at today's value
(their words, 2026-11-30: savings and foreign currency are money in hand too), or, asked for, the TL accounts alone.
A currency sold for TL moves within it and changes nothing.

* The days the documents tell come back from today's balances, row by row: a foreign account's rows at the TL value
  the ledger gives them, its balance at today's rate all along, so the line moves only when money does. What moved
  between two of the accounts changes nothing, also when only one of them shows it (analysis.drawn), and money no
  document tells yet, which another account still shows (now.untold), counts once, as in the net worth.
* The days they do not reach are the cash-flow forecast's (forecast.Forecast), with what it leaves out at today's
  value and the income expected into that; nothing is estimated here a second time. They begin after today, or on the
  day of the first payment or income that was expected before today and is in no document yet: a list downloaded once
  a month leaves the weeks since it to the forecast (guess_from).
* The days the money has to last run to the day before the next income that carries the month; on its own day, that
  day alone. With none known, the next 30 days are looked at, and the picture says so.
* While no counted account has a balance (a card's statement came first), what is in hand is not known, and nothing is
  said of what is left (InHand.is_known).
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import ROUND_CEILING, Decimal
from enum import StrEnum

from ..analysis import Dataset, drawn
from ..categorize import FX_CATEGORY
from ..domain.codes import AccountType, PaymentKind, TransactionKind
from ..domain.models import Transaction
from ..domain.text import fold
from ..forecast import BANK_TYPES, Forecast, is_on_card, is_outside
from ..insights import SAVINGS_ACCOUNTS
from ..upcoming import Due
from . import now, outlook, reach
from .analysis import Analysis
from .links import Link, Screen

__all__ = ["Counted", "InHand", "Move", "MoveKind", "Sale", "TlShort", "in_hand"]

AHEAD = 30  # the days looked at, today the first, when no income that carries the month is known
BEHIND = 21  # the days shown before today when no income of the last weeks stands out
AFTER = 7  # the days shown after the next income, so that the picture says it goes on
LOOK_BACK = 40  # how far back the last income that carries the month is looked for
# An income carries the month when it brings at least this share of what the next 30 days take: a salary, not the
# interest of a deposit or the rent of a garage.
CARRIES = Decimal("0.2")
ZERO = Decimal(0)
_ROUND_SALE = Decimal(10)  # a sale is told in whole tens of the currency, as one would type it at the bank


class Counted(StrEnum):
    """What the money in hand is: everything with a TL value, or the TL accounts alone."""

    ALL = "all"
    TL = "tl"


class MoveKind(StrEnum):
    INCOME = "income"
    CARD = "card"  # a card's statement paid, or expected to be
    PAYMENT = "payment"  # a regular payment, a bill, a loan's installment
    SPENDING = "spending"  # paid from the account itself: a purchase, a fee, cash; a refund comes in
    PEOPLE = "people"
    SAVING = "saving"  # set aside where these accounts do not hold it (a pension, a fund): still the user's
    CURRENCY = "currency"  # currency bought or sold, with the TL accounts alone
    OWN = "own"  # to or from an own account that is not among these


_KINDS = {
    TransactionKind.INCOME: MoveKind.INCOME,
    TransactionKind.P2P_TRANSFER: MoveKind.PEOPLE,
    TransactionKind.LOAN_PRINCIPAL: MoveKind.PAYMENT,
    TransactionKind.INVESTMENT: MoveKind.SAVING,
    TransactionKind.CARD_PAYMENT: MoveKind.CARD,
    TransactionKind.CARD_PAYMENT_NO_STATEMENT: MoveKind.CARD,
    TransactionKind.OWN_TRANSFER: MoveKind.OWN,
    TransactionKind.TRANSFER_CANDIDATE: MoveKind.OWN,
}


@dataclass(frozen=True, slots=True)
class Move:
    """Money that came into the hand or left it, or is expected to."""

    day: date
    kind: MoveKind
    title: str
    amount: Decimal  # in TL: above zero money out, below zero money in
    account: str
    expected: bool  # it has not happened yet, as far as the documents tell
    asked: bool = False  # expected, and a document asks for it: a statement's due date, a bill
    minimum: Decimal | None = None  # a card due's minimum payment
    whole: Decimal | None = None  # what a card's statement asks in all, when amount is the part the user usually pays
    late: date | None = None  # the day it was expected on, when the documents passed that day without it
    bill: str = ""  # the bill it is (upcoming.Due.bill)
    basis: str = ""  # what an expected one rests on
    row: str = ""  # a past one's fingerprint
    series: str = ""  # the regular payment or income an expected one continues
    link: Link | None = None


@dataclass(frozen=True, slots=True)
class Sale:
    """How much of which foreign currency covers what the TL accounts will be short of."""

    account: str
    currency: str
    amount: Decimal  # in it, rounded up to whole tens
    value: Decimal  # in TL at today's rate


@dataclass(frozen=True, slots=True)
class TlShort:
    """The TL accounts run short within the days looked at, while other money may cover them."""

    day: date  # the first day their total is below zero
    missing: Decimal  # above zero: the most they are below it within the days
    sale: Sale | None  # None when no single foreign account covers it


@dataclass(frozen=True, slots=True)
class InHand:
    today: date
    start: date  # the first day of the picture
    end: date  # the last one
    last: date  # the last day the money has to last: the day before the next income, or the 30th day
    guess_from: date  # the first day of the picture that is an estimate; the day after today at the latest
    counted: Counted
    is_known: bool  # a counted account has a balance: without one there is no saying what is in hand, or left
    now: Decimal  # today, as far as the documents tell
    opening: Decimal  # at the end of the day before start: what the first day's income joined
    days: list[tuple[date, Decimal]]  # at each day's end, from start to end; today's before what is expected today
    moves: list[Move]  # by day, the expected ones among them on the days they are expected
    # The payments up to last that a card pays: they leave the hand with the card's statement, so no move tells them.
    on_cards: list[Due]
    income: Move | None  # the next income that carries the month
    came: Move | None  # the last one, on the picture's first day
    left: Decimal  # the least there is from today to last: what is left when everything expected is paid
    left_day: date
    daily: Decimal  # what a usual day takes beside the payments listed
    other: Decimal  # of now: the foreign currency and the investments, at today's value
    unvalued: tuple[str, ...]  # held accounts without a TL value, counted nowhere
    short: TlShort | None  # the TL accounts alone, whichever is counted
    needed: Decimal  # the least an income brings to carry the month (CARRIES)
    notes: list[str]


def _is_trade(t: Transaction) -> bool:
    """Currency or gold bought or sold for TL: the readers keep its TL side only (insights.saving_of)."""
    return t.kind == TransactionKind.OWN_TRANSFER and t.category == FX_CATEGORY


def _taken(ds: Dataset, t: Transaction, counted: Counted) -> Decimal:
    """What a row of a held account takes from the money in hand; zero for money that only moves within it."""
    if counted is Counted.TL:
        return t.amount
    if _is_trade(t):
        return ZERO
    is_savings = ds.accounts[t.account].type in SAVINGS_ACCOUNTS
    return ZERO if is_savings and t.kind == TransactionKind.INVESTMENT else t.amount


def _held(a: Analysis, fc: Forecast, counted: Counted) -> tuple[set[str], Decimal, tuple[str, ...]]:
    """The accounts counted, closed ones among them (their money left them within the days shown), what the foreign
    currency and the investments are worth today, and the accounts without a TL value."""
    ds = a.dataset
    found = {account.account for account in fc.accounts}
    types = set(BANK_TYPES)
    other = ZERO
    unvalued: list[str] = []
    if counted is Counted.ALL:
        types |= {AccountType.FX, AccountType.GOLD, AccountType.BROKERAGE}
        for balance in now.outside(a, fc):
            if balance.value is None:
                unvalued.append(balance.account)
                continue
            found.add(balance.account)
            other += balance.value
    gone = reach.closed(reach.last_seen(ds), ds.closed)
    found |= {
        account
        for account in gone
        if account in ds.accounts
        and ds.accounts[account].type in types
        and (counted is Counted.ALL or ds.accounts[account].currency == "TRY")
    }
    return found, other, tuple(unvalued)


def _past(ds: Dataset, held: set[str], counted: Counted, since: date, today: date) -> list[Transaction]:
    """The rows of the held accounts from since to today that move the money in hand, oldest first. An own transfer
    only the receiving account shows, placed on the one that must have paid it (analysis.drawn), moves within it: that
    one's balance has it taken off already."""
    within = {id(t) for account, rows in drawn(ds).items() if account in held for t in rows}
    return [
        t
        for t in ds.transactions
        if t.account in held and since <= t.date <= today and id(t) not in within and _taken(ds, t, counted) != 0
    ]


def _within(rows: Iterable[Transaction], held: set[str], by_print: dict[str, Transaction]) -> list[Transaction]:
    """The rows without the transfers whose other side is a held account too: they only move the money in hand."""
    left: list[Transaction] = []
    for t in rows:
        other = by_print.get(t.reason.pair) if t.kind == TransactionKind.OWN_TRANSFER and t.reason.pair else None
        if other is None or other.account not in held:
            left.append(t)
    return left


def _told(ds: Dataset, rows: Iterable[Transaction]) -> list[Move]:
    """The rows as moves; what paid a card is told by the card, a transfer from another bank too. The own transfers
    whose other side the ledger could not tell are one move a day, what they come to: two halves of one transfer (a
    fee between them) are nothing, a deposit emptied without a row of its own is money that came in."""
    found: list[Move] = []
    own: dict[date, list[Transaction]] = {}
    for t in rows:
        paid = ds.paid_cards.get(t.fingerprint)
        if t.kind == TransactionKind.OWN_TRANSFER and paid is None and not _is_trade(t):
            own.setdefault(t.date, []).append(t)
            continue
        kind = MoveKind.CURRENCY if _is_trade(t) else _KINDS.get(t.kind, MoveKind.SPENDING)
        title = t.merchant or t.counterparty or t.description
        if paid is not None:
            kind, title = MoveKind.CARD, ds.accounts[paid.card].label
        link = Link(Screen.TRANSACTION, t.fingerprint) if t.fingerprint else None
        found.append(Move(t.date, kind, title, t.amount, t.account, False, row=t.fingerprint, link=link))
    for day, transfers in own.items():
        net = sum((t.amount for t in transfers), ZERO)
        gross = sum((abs(t.amount) for t in transfers), ZERO)
        if abs(net) * 20 > gross:  # less than a twentieth of what moved: a fee, a rate
            largest = max(transfers, key=lambda t: abs(t.amount))
            link = Link(Screen.TRANSACTION, largest.fingerprint) if largest.fingerprint else None
            title = "Kendi hesaplarınız"
            found.append(
                Move(day, MoveKind.OWN, title, net, largest.account, False, row=largest.fingerprint, link=link)
            )
    return sorted(found, key=lambda m: (m.day, m.amount, m.title))


def _leads_to(item: Due) -> Link:
    """Where an expected payment or income is told in full: its series, its bill, or the card or the loan it pays off."""
    if item.series:
        return Link(Screen.SUBSCRIPTION, item.series)
    if item.bill:
        return Link(Screen.INVOICE, item.bill)
    return Link(Screen.ACCOUNT, item.debt or item.account)


def _expected(item: Due) -> Move:
    kind = {PaymentKind.INCOME: MoveKind.INCOME, PaymentKind.CARD_DUE: MoveKind.CARD}.get(item.kind, MoveKind.PAYMENT)
    return Move(
        day=item.day,
        kind=kind,
        title=item.title,
        amount=item.amount,
        account=item.account,
        expected=True,
        asked=item.asks,
        minimum=item.minimum,
        whole=item.whole,
        late=item.late,
        bill=item.bill,
        basis=item.basis,
        series=item.series,
        link=_leads_to(item),
    )


def _beside(ds: Dataset, fc: Forecast, counted: Counted) -> list[Due]:
    """What the forecast expects beside the TL accounts' lines (Forecast.outside_income, loose): the foreign currency
    accounts' own only while they count."""
    if counted is Counted.ALL:
        return [*fc.outside_income, *fc.loose]
    return [item for item in fc.loose if item.account not in ds.accounts or not is_outside(ds.accounts[item.account])]


def _ahead(fc: Forecast, beside: Iterable[Due]) -> list[Move]:
    """What the forecast expects to come in and to be paid: from today on, and on the days before it that the
    documents do not reach yet."""
    found = [_expected(item) for account in fc.accounts for item in account.items]
    found += [_expected(item) for item in beside]
    # Two accounts may pay one card: it is one payment on its due day.
    cards: dict[tuple[date, str], Move] = {}
    for item in (item for account in fc.accounts for item in account.card_dues):
        m, was = _expected(item), cards.get((item.day, item.title))
        cards[item.day, item.title] = m if was is None else replace(was, amount=was.amount + m.amount)
    return sorted([*found, *cards.values()], key=lambda m: (m.day, m.amount, m.title))


def _out_by(items: Iterable[Due], day: date) -> Decimal:
    return sum((item.amount for item in items if item.day <= day), ZERO)


def _line(fc: Forecast, beside: Sequence[Due], known: Decimal) -> list[tuple[date, Decimal]]:
    """What is in hand at each day's end as the forecast expects it, today's first: known today, then what the TL
    accounts' lines move by and what is expected beside them."""
    summed, starting = dict(fc.summed()), sum((account.start.balance for account in fc.accounts), ZERO)
    days = [fc.today + timedelta(days=n) for n in range((fc.end - fc.today).days + 1)]
    return [(day, known + summed.get(day, ZERO) - starting - _out_by(beside, day)) for day in days]


def _next_income(moves: Iterable[Move], today: date, needed: Decimal) -> Move | None:
    """The next income that carries the month: of the payer whose payment is the largest, the first from today on
    that no document shows yet."""
    coming = [m for m in moves if m.kind is MoveKind.INCOME and m.day >= today and -m.amount >= needed]
    if not coming:
        return None
    main = min(coming, key=lambda m: m.amount)
    return min((m for m in coming if (m.series or m.title) == (main.series or main.title)), key=lambda m: m.day)


def _until_today(
    fc: Forecast, taken: Mapping[date, Decimal], known: Decimal, start: date, unseen: Sequence[Due] | None
) -> list[tuple[date, Decimal]]:
    """The money in hand at the end of each day from start to today: what is known today with what moved after the day
    (taken, by day) put back. With something expected that no document shows yet, an account's days past its documents
    are the forecast's, today among them, and what is expected beside the accounts (unseen) comes on its day; None when
    every day is told."""
    filled = [] if unseen is None else [dict(account.before) | dict(account.days[:1]) for account in fc.accounts]
    found: list[tuple[date, Decimal]] = []
    since, day = ZERO, fc.today
    while day >= start:
        held = known - _out_by(unseen or (), day)
        for account, days in zip(fc.accounts, filled, strict=False):
            held += days.get(day, account.start.balance) - account.start.balance
        found.append((day, held + since))
        since += taken.get(day, ZERO)
        day -= timedelta(days=1)
    return found[::-1]


def _last_income(moves: Iterable[Move], coming: Move | None, needed: Decimal) -> Move | None:
    """The last income that carried the month: the newest payment of the next one's payer, else of the payer that
    brought the largest one. A payment that brought less than half of it (a salary's smaller part, a refund) is not
    it."""
    incomes = [m for m in moves if m.kind is MoveKind.INCOME and m.amount < 0]
    large = min((m for m in incomes if -m.amount >= needed), key=lambda m: m.amount, default=None)
    for main in (coming, large):
        if main is None:
            continue
        own = [m for m in incomes if fold(m.title) == fold(main.title) and m.amount * 2 <= main.amount]
        if own:
            return max(own, key=lambda m: m.day)
    return None


def _short(a: Analysis, fc: Forecast, last: date) -> TlShort | None:
    """The TL accounts' total below zero from tomorrow to last, and the foreign currency that would cover it: the
    largest account that can alone."""
    below = [(day, balance) for day, balance in fc.summed() if fc.today < day <= last and balance < 0]
    if not below:
        return None
    missing = -min(balance for _, balance in below)
    sale: Sale | None = None
    held = sorted(
        (b for b in now.outside(a, fc) if b.type is AccountType.FX and b.rate and b.value),
        key=lambda b: b.value or ZERO,
        reverse=True,
    )
    for b in held:
        rate, value = b.rate or ZERO, b.value or ZERO
        if value >= missing:
            amount = min((missing / rate / _ROUND_SALE).to_integral_value(ROUND_CEILING) * _ROUND_SALE, b.balance)
            sale = Sale(b.account, b.currency, amount, amount * rate)
            break
    return TlShort(below[0][0], missing, sale)


def in_hand(a: Analysis, today: date, counted: Counted = Counted.ALL) -> InHand:
    """The money in hand from the last income that carried the month to the next one, a week more, and what is left
    before it. An estimate from today on, as the forecast it is made from."""
    ds = a.dataset
    fc = outlook.cash_flow(a, today).forecast
    held, other, unvalued = _held(a, fc, counted)
    # The TL accounts alone hold their balances whatever another account still shows.
    twice = [u for u in now.untold(now.balances(a)[0]) if u.account in held] if counted is Counted.ALL else []
    known = sum((account.start.balance for account in fc.accounts), ZERO) + other - sum((u.value for u in twice), ZERO)
    beside = _beside(ds, fc, counted)
    line = _line(fc, beside, known)
    ahead = _ahead(fc, beside)
    month = today + timedelta(days=AHEAD - 1)
    needed = CARRIES * sum((m.amount for m in ahead if m.amount > 0 and today <= m.day <= month), ZERO)
    daily = sum((s.on(today + timedelta(days=1)) for x in fc.accounts if (s := x.spend) is not None), ZERO)
    needed += CARRIES * daily * AHEAD
    income = _next_income(ahead, today, needed)
    last = max(today, income.day - timedelta(days=1)) if income is not None else month
    end = min(income.day + timedelta(days=AFTER) if income is not None else month, fc.end)

    by_print = {t.fingerprint: t for t in ds.transactions if t.fingerprint}
    rows = _past(ds, held, counted, today - timedelta(days=LOOK_BACK), today)
    told = _told(ds, _within(rows, held, by_print))
    unseen = [m for m in ahead if m.day < today]
    came = _last_income([*told, *unseen], income, needed)
    start = came.day if came is not None else today - timedelta(days=BEHIND)

    eve = start - timedelta(days=1)
    taken: dict[date, Decimal] = defaultdict(Decimal)
    for t in rows:
        taken[t.date] += _taken(ds, t, counted)
    (_, opening), *days = _until_today(fc, taken, known, eve, beside if unseen else None)
    if unseen:
        # What today brings and asks for is still to come: today stands before it, as where the documents reach it.
        days[-1] = (today, days[-1][1] + sum((m.amount for m in ahead if m.day == today), ZERO))
    days += [(day, value) for day, value in line if today < day <= end]
    # Tonight is a day's end too, once what is expected today is paid: it may be the least there is before a small
    # income of tomorrow. The income that carries the month is not there to pay what the days before it ask.
    tonight = line[0][1] + (income.amount if income is not None and income.day == today else ZERO)
    lasting = [*((day, value) for day, value in days if today <= day <= last), (today, tonight)]
    left_day, left = min(lasting, key=lambda point: point[1])
    return InHand(
        today=today,
        start=start,
        end=end,
        last=last,
        guess_from=min((m.day for m in unseen), default=today + timedelta(days=1)),
        counted=counted,
        is_known=bool(fc.accounts) or (counted is Counted.ALL and other > 0),
        now=known,
        opening=opening,
        days=days,
        moves=sorted((m for m in [*told, *ahead] if start <= m.day <= end), key=lambda m: (m.day, m.expected)),
        on_cards=[item for item in fc.elsewhere if is_on_card(ds, item) and item.amount > 0 and item.day <= last],
        income=income,
        came=came,
        left=left,
        left_day=left_day,
        daily=daily,
        other=other,
        unvalued=unvalued,
        short=_short(a, fc, last),
        needed=needed,
        notes=[*fc.notes, *([now.UNTOLD_NOTE] if twice else [])],
    )
