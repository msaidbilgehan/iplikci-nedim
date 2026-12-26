"""What the movements a search keeps come to (F25): what came, what went and what was put aside, in all, by day for the
year's picture and by month; where what went was spent; and what a usual month of them is.

The figures are the month-end's (month_end.Totals): what came is income; what went is the spending net of refunds, the
money sent to people and the loan principal repaid; what was put aside is insights.saving_of's, below zero when the
savings gave more than they took. An own transfer or a card's payment moves money between the user's own pockets: it is
told apart, as what was moved."""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum

from ..categorize import group_slot
from ..domain.codes import DEFAULT_EXPENSE_KINDS, TransactionKind
from ..insights import complete_months, month_of, shift, span
from ..month_end import first_day, last_day
from .analysis import Analysis
from .rows import Direction, RowView
from .transactions import Filter, every_row, select

__all__ = ["Day", "Month", "Place", "Side", "Summary", "Sums", "Usual", "Where", "summary"]

ZERO = Decimal(0)
WENT = frozenset({*DEFAULT_EXPENSE_KINDS, TransactionKind.P2P_TRANSFER, TransactionKind.LOAN_PRINCIPAL})
SHOWN = 12  # the months the picture shows
USUAL_MOST = 12  # and the complete months a usual one is measured on, at most
USUAL_LEAST = 2  # one month is not a usual one
MOST_PLACES = 20


class Side(StrEnum):
    """What money did."""

    WENT = "went"
    CAME = "came"
    ASIDE = "aside"  # into the savings
    MOVED = "moved"  # between the user's own accounts and cards


@dataclass(slots=True)
class Sums:
    """What some movements come to, in TL. Rows never counted are listed but in no sum."""

    count: int = 0  # every movement, those between the user's own pockets among them
    came: Decimal = ZERO
    came_count: int = 0
    went: Decimal = ZERO  # net of refunds: below zero when more came back than went
    went_count: int = 0  # the refunds among them
    aside: Decimal = ZERO  # below zero: taken out of the savings
    aside_count: int = 0
    moved: Decimal = ZERO  # whichever way, of the movements that neither came nor went

    def add(self, row: RowView) -> None:
        self.count += 1
        if not row.counted:
            return
        signed = row.amount if row.direction is Direction.OUT else -row.amount
        if row.kind is TransactionKind.INCOME:
            self.came -= signed
            self.came_count += 1
        elif row.kind in WENT:
            self.went += signed
            self.went_count += 1
        else:
            self.moved += row.amount
        self.aside += row.saving
        self.aside_count += row.saving_part is not None

    def of(self, side: Side) -> Decimal:
        return {Side.WENT: self.went, Side.CAME: self.came, Side.ASIDE: self.aside, Side.MOVED: self.moved}[side]

    @property
    def main(self) -> Side | None:
        """What these movements are about: what was put aside when each of them is of the savings (an income into a
        currency account is both), else what went, else what came, else what was moved; None when all that is told is
        money given back."""
        if self.aside_count and self.aside_count == self.count:
            return Side.ASIDE
        return next((side for side in (Side.WENT, Side.CAME, Side.MOVED) if self.of(side) > 0), None)


@dataclass(frozen=True, slots=True)
class Day:
    day: date
    sums: Sums


@dataclass(frozen=True, slots=True)
class Month:
    month: str
    sums: Sums


@dataclass(frozen=True, slots=True)
class Where:
    """What went on one category: its rows are the search's narrowed to it."""

    category: str
    slot: int  # its group's colour slot
    amount: Decimal
    count: int


@dataclass(frozen=True, slots=True)
class Place:
    """What went to one place or person, or came from one."""

    name: str
    is_merchant: bool  # the rules name it, so the merchant filter finds its rows; else its name is searched
    amount: Decimal
    count: int


@dataclass(frozen=True, slots=True)
class Usual:
    """What a month of these movements usually comes to: the mean over complete months, those without any among them."""

    side: Side  # of what the movements are about (Sums.main)
    amount: Decimal
    months: int


@dataclass(frozen=True, slots=True)
class Summary:
    today: date
    all: Sums
    first: date | None  # the oldest movement's day, whatever the search keeps; None with no movement at all
    shown: tuple[str, str]  # the first and the last month of the picture
    days: list[Day] = field(default_factory=list[Day])  # the picture's days that have some, oldest first
    months: list[Month] = field(default_factory=list[Month])  # every month that has some, newest first
    where: list[Where] = field(default_factory=list[Where])  # the largest first
    places: list[Place] = field(default_factory=list[Place])  # behind what they are about, the largest first
    usual: Usual | None = None


def summary(a: Analysis, f: Filter, today: date) -> Summary:
    """What the rows a filter keeps come to."""
    rows = select(a, f)
    everything = Sums()
    days: defaultdict[date, Sums] = defaultdict(Sums)
    months: defaultdict[str, Sums] = defaultdict(Sums)
    for row in rows:
        for sums in (everything, days[row.day], months[month_of(row.day)]):
            sums.add(row)
    shown = _shown(f, months, today)
    start, end = first_day(shown[0]), last_day(shown[1])
    return Summary(
        today=today,
        all=everything,
        first=min((row.day for row in every_row(a)), default=None),
        shown=shown,
        days=[Day(day, days[day]) for day in sorted(days) if start <= day <= end],
        months=[Month(month, months[month]) for month in sorted(months, reverse=True)],
        where=_where(rows, a.dataset.groups),
        places=_places(rows, everything.main),
        usual=_usual(f, everything, months, complete_months(a.dataset)),
    )


def _shown(f: Filter, months: Iterable[str], today: date) -> tuple[str, str]:
    """The picture's twelve months. The last ones with today's, when they hold the days asked for (or the newest
    movement found, when no day is); else the calendar year that holds them, else the twelve months up to their end."""
    start, end = f.days
    now = month_of(today)
    last = min(month_of(end) if end < today else now, max(months, default=now))
    first = min(month_of(start), last) if start > date.min else last
    windows = (shift(now, 1 - SHOWN), now), (f"{last[:4]}-01", f"{last[:4]}-12"), (shift(last, 1 - SHOWN), last)
    return next((window for window in windows if window[0] <= first and last <= window[1]), windows[-1])


def _where(rows: Iterable[RowView], groups: list[str]) -> list[Where]:
    """What went by category; one whose refunds outweigh what went is left out, as nothing went on it."""
    amounts: defaultdict[str, Decimal] = defaultdict(Decimal)
    counts: defaultdict[str, int] = defaultdict(int)
    slots: dict[str, int] = {}
    for row in rows:
        if row.counted and row.kind in WENT:
            amounts[row.category] += row.amount if row.direction is Direction.OUT else -row.amount
            counts[row.category] += 1
            slots.setdefault(row.category, group_slot(groups, row.group))
    found = [Where(name, slots[name], amount, counts[name]) for name, amount in amounts.items() if amount > 0]
    return sorted(found, key=lambda w: (-w.amount, w.category))


def _places(rows: Iterable[RowView], side: Side | None) -> list[Place]:
    """Whom what went was paid to, or what came was paid by, when that is what the rows are about."""
    if side is not Side.WENT and side is not Side.CAME:
        return []
    found: defaultdict[tuple[str, bool], Sums] = defaultdict(Sums)
    for row in rows:
        if row.counted and (row.kind is TransactionKind.INCOME if side is Side.CAME else row.kind in WENT):
            found[row.merchant or row.title, row.merchant != ""].add(row)
    places = [Place(name, known, sums.of(side), sums.count) for (name, known), sums in found.items()]
    places.sort(key=lambda p: (-p.amount, p.name))
    return [place for place in places if place.amount > 0][:MOST_PLACES]


def _usual(f: Filter, everything: Sums, months: Mapping[str, Sums], complete: set[str]) -> Usual | None:
    """A usual month of what the movements are about: from the first month that has some to the last complete one, the
    last twelve at most (interpretation.md: averages are of complete months only). None where the days asked hold
    fewer than two of them whole."""
    side = everything.main
    if side is None or everything.of(side) <= 0:
        return None
    measured = [m for m in span(min(months), max(complete, default="")) if m in complete and _covers(f, m)]
    measured = measured[-USUAL_MOST:]
    if len(measured) < USUAL_LEAST:
        return None
    total = sum((months[m].of(side) for m in measured if m in months), ZERO)
    return Usual(side, total / len(measured), len(measured))


def _covers(f: Filter, month: str) -> bool:
    """Whether the filter asks for the whole month."""
    start, end = f.days
    return start <= first_day(month) and last_day(month) <= end
