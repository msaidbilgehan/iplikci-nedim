"""What the search box of the movements is asked for (F25): "kasım market", "2000 üstü", "geçen ay", "gelenler".

The box's syntax is domain.search's: a comma parts the search and a row needs one of the parts, the words of a part are
all needed, a quoted term is looked for as written. Here the words themselves are understood on top of it: a month, a
year or days ("kasım", "12 kasım", "son 30 gün"), an amount ("2000 üstü", "500 ile 1000 arası", "349,90") and what a
movement is ("gelenler", "taksit", "kenara"). Every other word is looked for in the row's own words. What the words
stand for is in a file of its own, rules/search.yaml.

A word may mean something and be a name too ("Kasım Yılmaz"), so the answer says how it was understood (Asked.said) and
gives the search that looks for the same words as written (Asked.literal). Without a today no word is understood: the
command line and MCP, which have filters of their own for days and amounts, search the words alone.

Pure: the rows are told by what Moved names, whatever holds them."""

import functools
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any, Protocol, cast

import yaml

from . import categorize
from .domain import search
from .domain.codes import Certainty, Necessity, SavingPart, TransactionKind
from .domain.dates import add_months
from .domain.labels import MONTHS
from .domain.text import fold

WORDS = Path(__file__).parent / "rules" / "search.yaml"


class Moved(Protocol):
    """What a search asks of a row, beside its words (app.rows.RowView has it)."""

    @property
    def day(self) -> date: ...
    @property
    def amount(self) -> Decimal: ...  # above zero, whichever way it goes
    @property
    def kind(self) -> TransactionKind: ...
    @property
    def category(self) -> str: ...
    @property
    def necessity(self) -> Necessity | None: ...
    @property
    def certainty(self) -> Certainty: ...
    @property
    def installment(self) -> str: ...
    @property
    def note(self) -> str: ...
    @property
    def tags(self) -> tuple[str, ...]: ...
    @property
    def saving_part(self) -> SavingPart | None: ...


Test = Callable[[Moved], bool]
Days = tuple[date, date]  # the first and the last, both in it


@dataclass(frozen=True, slots=True)
class Term:
    """One thing a part of the search needs of a row: a word in it, or what the word means."""

    written: str  # as typed, a quoted one in its quotes: "kasım", "geçen ay", "2000 üstü"
    said: str = ""  # how the answer names what was understood; "" for a word looked for as written
    text: str = ""  # folded: found when the row's words hold it; "" looks for none
    holds: Test | None = None  # or found when the row is this
    days: Days | None = None  # the days it names, when it names days

    def finds(self, row: Moved, words: str) -> bool:
        return (self.text != "" and self.text in words) or (self.holds is not None and self.holds(row))


@dataclass(frozen=True, slots=True)
class Part:
    """One of the search's parts: a row is found by it when it has every one of its terms."""

    text: str  # as written, as domain.search names it
    terms: tuple[Term, ...]

    def finds(self, row: Moved, words: str) -> bool:
        return all(term.finds(row, words) for term in self.terms)

    @property
    def said(self) -> str:
        """What it was understood as: "Kasım 2026 + “market”"."""
        found: list[str] = []
        plain: list[str] = []  # the words looked for as written, told together
        for term in self.terms:
            if term.said:
                found.append(term.said)
            else:
                plain.append(term.written)
        return " + ".join(found + ([f"“{' '.join(plain).replace('"', '')}”"] if plain else []))

    @property
    def days(self) -> Days | None:
        """The days all its terms leave; None when it names none."""
        named = [term.days for term in self.terms if term.days is not None]
        return (max(a for a, _ in named), min(b for _, b in named)) if named else None


@dataclass(frozen=True, slots=True)
class Asked:
    """A search as it was understood; one of no parts finds every row."""

    parts: tuple[Part, ...] = ()

    def finds(self, row: Moved, words: str) -> bool:
        """Whether one of the parts finds a row whose words, folded, are these."""
        return not self.parts or any(part.finds(row, words) for part in self.parts)

    @property
    def is_understood(self) -> bool:
        """Whether some word stood for more than itself."""
        return any(term.said for part in self.parts for term in part.terms)

    @property
    def said(self) -> str:
        """What it was understood as, its parts as alternatives: "Kasım 2026 + “market” ya da Taksitliler"."""
        return " ya da ".join(part.said for part in self.parts)

    @property
    def literal(self) -> str:
        """The search that looks for the same words as they are written: what was understood stands in quotes."""
        return ", ".join(
            " ".join(f'"{term.written}"' if term.said else term.written for term in part.terms) for part in self.parts
        )

    @property
    def undated(self) -> str:
        """The search without the days it names, for the same movements of other days: "kasım market" is "market"."""
        parts = (" ".join(term.written for term in part.terms if term.days is None) for part in self.parts)
        return ", ".join(part for part in parts if part)

    @property
    def days(self) -> tuple[date | None, date | None]:
        """The days its parts reach over together, open where one of them names none."""
        named = [part.days for part in self.parts]
        if not named or any(days is None for days in named):
            return None, None
        reach = [days for days in named if days is not None]
        return min(a for a, _ in reach), max(b for _, b in reach)


# --- the file of words ----------------------------------------------------------------------------------------

Phrase = tuple[str, ...]  # a phrase's words, folded

_TRAITS: dict[str, Test] = {
    "kenara": lambda row: row.saving_part is not None,
    "taksitli": lambda row: row.installment != "",
    "geçici": lambda row: row.certainty is Certainty.PROVISIONAL,
    "notlu": lambda row: row.note != "",
    "belirsiz": lambda row: row.category == categorize.UNCATEGORIZED,
}


@dataclass(frozen=True, slots=True)
class Meaning:
    """What the file says a phrase is about a movement."""

    said: str
    holds: Test
    in_words: bool  # the word itself, printed in the row, finds it too


@dataclass(frozen=True, slots=True)
class Vocabulary:
    """rules/search.yaml, by phrase."""

    days: Mapping[Phrase, str]  # the phrase to its meaning's name: "geçen ay"
    spans: Mapping[Phrase, str]  # "gün", "hafta", "ay", "yıl"
    amounts: Mapping[str, frozenset[Phrase]]  # each of the file's own names to its phrases
    names: Mapping[Phrase, str]  # names that begin with a word of the others: looked for as written
    movements: Mapping[Phrase, Meaning]
    longest: int = field(default=1)  # the most words a phrase has


def _phrase(text: object) -> Phrase:
    return tuple(fold(str(text)).split())


def _of_kinds(kinds: frozenset[TransactionKind]) -> Test:
    return lambda row: row.kind in kinds


def _of_necessity(necessity: Necessity) -> Test:
    return lambda row: row.necessity is necessity


def _within(days: Days) -> Test:
    return lambda row: days[0] <= row.day <= days[1]


def _meaning(item: Mapping[str, Any]) -> Meaning:
    """One of the file's movements: a kind of row, a necessity or a trait."""
    if "tür" in item:
        holds = _of_kinds(frozenset(TransactionKind(kind) for kind in cast(list[str], item["tür"])))
    elif "gereklilik" in item:
        holds = _of_necessity(Necessity(str(item["gereklilik"])))
    else:
        holds = _TRAITS[str(item["özellik"])]
    return Meaning(str(item["ad"]), holds, bool(item.get("yazı", False)))


@functools.cache
def vocabulary() -> Vocabulary:
    """The words the shipped file explains."""
    data = cast(dict[str, Any], yaml.safe_load(WORDS.read_text(encoding="utf-8")))

    def by_phrase(section: str) -> dict[Phrase, str]:
        found = cast(dict[str, list[object]], data[section])
        return {_phrase(word): name for name, words in found.items() for word in words}

    amounts = cast(dict[str, list[object]], data["tutarlar"])
    movements: dict[Phrase, Meaning] = {}
    for item in cast(list[dict[str, Any]], data["hareketler"]):
        movements |= dict.fromkeys(map(_phrase, cast(list[object], item["sözler"])), _meaning(item))
    days = by_phrase("günler")
    names = {_phrase(name): str(name) for name in cast(list[object], data["adlar"])}
    return Vocabulary(
        days=days,
        spans=by_phrase("süreler"),
        amounts={name: frozenset(_phrase(word) for word in words) for name, words in amounts.items()},
        names=names,
        movements=movements,
        longest=max(len(phrase) for phrase in (*days, *movements, *names)),
    )


# --- reading ----------------------------------------------------------------------------------------------------

# A case ending after a month or a year: "kasımda", "kasım'daki", "2025'te". An ending that makes another word of it is
# left out: "Martı" is a company and "Martin" a name, neither is March.
_ENDING = r"(?:['’]\w{1,6}|[DT][AE](?:N|KI|KILER)?)?"
_MONTH = re.compile(rf"^({'|'.join(fold(name) for name in MONTHS)}){_ENDING}$")
_MONTH_NUMBER = {fold(name): number for number, name in enumerate(MONTHS, 1)}
_OF_MONTH = re.compile(r"^AY(?:I|ININ|INDA|INDAKI|INDAKILER)$")  # "kasım ayında"
_YEAR = re.compile(rf"^(20[1-9]\d){_ENDING}$")
_OF_YEAR = re.compile(r"^(?:YIL|SENE)S?(?:I|ININ|INDA|INDAKI|INDAKILER)$")  # "2025 yılında"
_DAY = re.compile(r"^(\d{1,2})(?:[-–](\d{1,2}))?$")  # before a month: "12 kasım", "12-15 kasım"
_DATE = re.compile(r"^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?$")
_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_COUNT = re.compile(r"^\d{1,3}$")
_LAST = "SON"
_WHOLE = r"\d{1,3}(?:\.\d{3})+|\d+"
_AMOUNT = re.compile(rf"^₺?({_WHOLE})(?:,(\d{{1,2}}))?(TL|₺|LIRA)?(?:['’]\w{{1,4}})?$")
_BETWEEN = re.compile(rf"^({_WHOLE})[-–]({_WHOLE})(?:TL|₺)?$")
_LIRA = re.compile(r"^(?:TL|₺|LIRA)(?:['’]?\w{1,4})?$")
_BOUND = re.compile(rf"^([<>])=?({_WHOLE})?$")
_LINKS = frozenset({"DEN", "DAN", "TEN", "TAN", "E", "A", "YE", "YA", "VE", "ILE", "-", "–"})  # beside an amount
_BEFORE_LEAST, _AFTER_LEAST = "en az, tutardan önce", "en az, tutardan sonra"
_BEFORE_MOST, _AFTER_MOST = "en çok, tutardan önce", "en çok, tutardan sonra"
_FACTORS = {"bin": Decimal(1000), "milyon": Decimal(1_000_000)}
_LATER = date(2099, 12, 31)  # a day by which every year _YEAR reads has come: what a name could ever mean


@dataclass(frozen=True, slots=True)
class _Word:
    written: str
    folded: str
    quoted: bool


Read = tuple[Term, int]  # a term and how many words it took


class _Reader:
    """Reads one part's words from the left, the longest thing each word can begin."""

    def __init__(self, words: Sequence[_Word], today: date):
        self.words = words
        self.today = today
        self.vocabulary = vocabulary()

    def terms(self) -> tuple[Term, ...]:
        found: list[Term] = []
        at = 0
        while at < len(self.words):
            term, used = self._at(at)
            found.append(term)
            at += used
        return tuple(found)

    def _at(self, at: int) -> Read:
        word = self.words[at]
        if not word.quoted and self._phrase(at, self.vocabulary.names) is None:
            for read in (self._days, self._bounds, self._movement):
                found = read(at)
                if found is not None:
                    return found
            exact = self._amount(at)
            if exact is not None:
                return self._sum(at, *exact)
            if word.folded.startswith("#") and len(word.folded) > 1:
                return self._tag(word), 1
        return _plain(word), 1

    def _word(self, at: int) -> str:
        """The folded word at a place, "" past the end and for a quoted one: nothing understood reaches into quotes."""
        return self.words[at].folded if at < len(self.words) and not self.words[at].quoted else ""

    def _said(self, at: int, used: int, said: str, *, text: str = "", holds: Test, days: Days | None = None) -> Read:
        written = " ".join(word.written for word in self.words[at : at + used])
        return Term(written, said, text, holds, days), used

    def _phrase[T](self, at: int, phrases: Mapping[Phrase, T]) -> tuple[T, int] | None:
        """The longest of the phrases the words from a place spell."""
        for size in range(self.vocabulary.longest, 0, -1):
            words = tuple(self._word(at + i) for i in range(size))
            if words in phrases:
                return phrases[words], size
        return None

    # -- days ------------------------------------------------------------------------------------
    def _days(self, at: int) -> Read | None:
        for read in (self._month, self._named_days, self._last_days, self._date, self._year):
            found = read(at)
            if found is not None:
                days, said, used = found
                return self._said(at, used, said, holds=_within(days), days=days)
        return None

    def _named_days(self, at: int) -> tuple[Days, str, int] | None:
        found = self._phrase(at, self.vocabulary.days)
        if found is None:
            return None
        name, used = found
        days = _relative(name, self.today)
        said = _span_said(days) if name.endswith((" ay", " yıl")) else name[0].upper() + name[1:]
        return days, said, used

    def _last_days(self, at: int) -> tuple[Days, str, int] | None:
        """ "son 30 gün", "son 3 ay", "son hafta"."""
        if self._word(at) != _LAST:
            return None
        counted = _COUNT.match(self._word(at + 1)) is not None
        count = int(self._word(at + 1)) if counted else 1
        unit = self.vocabulary.spans.get((self._word(at + 1 + counted),))
        if unit is None or count == 0:
            return None
        start = {
            "gün": self.today - timedelta(days=count - 1),
            "hafta": self.today - timedelta(days=7 * count - 1),
            "ay": add_months(self.today, -count) + timedelta(days=1),
            "yıl": add_months(self.today, -12 * count) + timedelta(days=1),
        }[unit]
        return (start, self.today), f"Son {count} {unit}" if counted else f"Son {unit}", 2 + counted

    def _month(self, at: int) -> tuple[Days, str, int] | None:
        """ "kasım", "kasım 2025", "geçen yıl kasım", "12 kasım", "12-15 kasım 2025": without a year the newest one that
        is not after today."""
        first = at
        year, used = self._year_at(at) or (None, 0)
        at += used
        between = _DAY.match(self._word(at))
        if between is not None:
            at += 1
        month = _MONTH.match(self._word(at))
        if month is None:
            return None
        at += 1
        if _OF_MONTH.match(self._word(at)):
            at += 1
        if year is None:
            year, used = self._year_at(at) or (None, 0)
            at += used
        number = _MONTH_NUMBER[month.group(1)]
        days = (
            self._days_of(number, year, int(between.group(1)), int(between.group(2) or between.group(1)))
            if between is not None
            else self._whole_month(number, year)
        )
        return None if days is None else (days, _span_said(days), at - first)

    def _whole_month(self, month: int, year: int | None) -> Days:
        if year is None:
            year = self.today.year if month <= self.today.month else self.today.year - 1
        start = date(year, month, 1)
        return start, add_months(start, 1) - timedelta(days=1)

    def _days_of(self, month: int, year: int | None, first: int, last: int) -> Days | None:
        """Days of a month by their numbers; None for days the month does not have."""
        for of in (year,) if year is not None else (self.today.year, self.today.year - 1):
            try:
                start, end = date(of, month, first), date(of, month, last)
            except ValueError:
                return None
            if start <= end and (year is not None or start <= self.today):
                return start, end
        return None

    def _date(self, at: int) -> tuple[Days, str, int] | None:
        """ "12.11.2026", "12.11", "2026-11-12"."""
        word = self._word(at)
        iso = _ISO.match(word)
        if iso is not None:
            try:
                day = date(int(iso.group(1)), int(iso.group(2)), int(iso.group(3)))
            except ValueError:
                return None
            return (day, day), _span_said((day, day)), 1
        found = _DATE.match(word)
        if found is None:
            return None
        year = int(found.group(3)) if found.group(3) else None
        if year is not None and year < 100:
            year += 2000
        number = int(found.group(2))
        days = self._days_of(number, year, int(found.group(1)), int(found.group(1))) if 1 <= number <= 12 else None
        return None if days is None else (days, _span_said(days), 1)

    def _year_at(self, at: int) -> tuple[int, int] | None:
        """The year the words from a place on say, and how many they are: "2025", "2025 yılının", "geçen yıl"; none
        in "2025 TL" and "2025 üstü", which are amounts."""
        found = _YEAR.match(self._word(at))
        if found is not None and (_LIRA.match(self._word(at + 1)) or self._bounds(at) is not None):
            return None
        if found is not None:
            used = 2 if _OF_YEAR.match(self._word(at + 1)) else 1
            return (int(found.group(1)), used) if int(found.group(1)) <= self.today.year else None
        name, used = self._phrase(at, self.vocabulary.days) or ("", 0)
        return (_relative(name, self.today)[0].year, used) if name.endswith(" yıl") else None

    def _year(self, at: int) -> tuple[Days, str, int] | None:
        found = self._year_at(at)
        if found is None:
            return None
        year, used = found
        return (date(year, 1, 1), date(year, 12, 31)), str(year), used

    # -- amounts ---------------------------------------------------------------------------------
    def _amount(self, at: int) -> tuple[Decimal, int, bool] | None:
        """An amount from a place on: its value, the words it took and whether it says it is money or to the kuruş
        ("2 bin", "1.250,50", "349 TL")."""
        found = _AMOUNT.match(self._word(at))
        if found is None:
            return None
        value = Decimal(found.group(1).replace(".", "") + "." + (found.group(2) or "0"))
        used, is_money = 1, found.group(3) is not None or found.group(2) is not None
        for name, factor in _FACTORS.items():
            if (self._word(at + used),) in self.vocabulary.amounts[name]:
                value, used, is_money = value * factor, used + 1, True
                break
        if _LIRA.match(self._word(at + used)):
            used, is_money = used + 1, True
        return value, used, is_money

    def _bounds(self, at: int) -> Read | None:
        """ "2000 üstü", "en az 2.000 TL", "500’den az", "> 2000", "1000 ile 2000 arası"."""
        return self._sign(at) or self._between(at) or self._before(at) or self._after(at)

    def _bound(self, at: int, used: int, least: Decimal | None, most: Decimal | None) -> Read:
        return self._said(
            at,
            used,
            _bounds_said(least, most),
            holds=lambda row: (least is None or row.amount >= least) and (most is None or row.amount <= most),
        )

    def _sign(self, at: int) -> Read | None:
        found = _BOUND.match(self._word(at))
        if found is None:
            return None
        if found.group(2):
            value, used = Decimal(found.group(2).replace(".", "")), 1
        else:
            amount = self._amount(at + 1)
            if amount is None:
                return None
            value, used = amount[0], 1 + amount[1]
        return self._bound(at, used, value, None) if found.group(1) == ">" else self._bound(at, used, None, value)

    def _between(self, at: int) -> Read | None:
        words = self.vocabulary.amounts["arasında"]
        single = _BETWEEN.match(self._word(at))
        if single is not None:
            end = at + 1 + bool(_LIRA.match(self._word(at + 1)))
            if (self._word(end),) not in words:
                return None
            low, high = (Decimal(text.replace(".", "")) for text in single.groups())
            return self._bound(at, end + 1 - at, min(low, high), max(low, high))
        first = self._amount(at)
        if first is None:
            return None
        middle = at + first[1]
        middle += self._word(middle) in _LINKS
        second = self._amount(middle)
        if second is None or (self._word(middle + second[1]),) not in words:
            return None
        low, high = sorted((first[0], second[0]))
        return self._bound(at, middle + second[1] + 1 - at, low, high)

    def _before(self, at: int) -> Read | None:
        for name in (_BEFORE_LEAST, _BEFORE_MOST):
            found = self._phrase(at, dict.fromkeys(self.vocabulary.amounts[name], name))
            amount = self._amount(at + found[1]) if found is not None else None
            if found is not None and amount is not None:
                used = found[1] + amount[1]
                least = name == _BEFORE_LEAST
                return self._bound(at, used, amount[0] if least else None, None if least else amount[0])
        return None

    def _after(self, at: int) -> Read | None:
        amount = self._amount(at)
        if amount is None:
            return None
        end = at + amount[1]
        end += self._word(end) in _LINKS  # "2000 den fazla", "2000 ve üstü"
        for name in (_AFTER_LEAST, _AFTER_MOST):
            if (self._word(end),) in self.vocabulary.amounts[name]:
                least = name == _AFTER_LEAST
                return self._bound(at, end + 1 - at, amount[0] if least else None, None if least else amount[0])
        return None

    def _sum(self, at: int, value: Decimal, used: int, is_money: bool) -> Read:
        """A number of its own: an amount to the kuruş, or its whole liras. One that does not say it is money may be a
        number the row prints as well."""

        def holds(row: Moved) -> bool:
            return row.amount == value if value % 1 else row.amount // 1 == value

        if is_money:
            return self._said(at, used, _tl(value), holds=holds)
        word = self.words[at]
        return Term(word.written, text=word.folded, holds=holds), 1

    # -- what a movement is -----------------------------------------------------------------------
    def _movement(self, at: int) -> Read | None:
        found = self._phrase(at, self.vocabulary.movements)
        if found is None:
            return None
        meaning, used = found
        text = " ".join(self._word(at + i) for i in range(used)) if meaning.in_words else ""
        return self._said(at, used, meaning.said, text=text, holds=meaning.holds)

    def _tag(self, word: _Word) -> Term:
        tag = word.folded[1:]
        return Term(word.written, f"#{word.written[1:]}", holds=lambda row: any(fold(own) == tag for own in row.tags))


def _relative(name: str, today: date) -> Days:
    """Days by the file's own name for them ("geçen ay"), reckoned from today."""
    monday = today - timedelta(days=today.weekday())
    month = today.replace(day=1)
    year = date(today.year, 1, 1)
    day = timedelta(days=1)
    return {
        "bugün": (today, today),
        "dün": (today - day, today - day),
        "bu hafta": (monday, monday + 6 * day),
        "geçen hafta": (monday - 7 * day, monday - day),
        "bu ay": (month, add_months(month, 1) - day),
        "geçen ay": (add_months(month, -1), month - day),
        "bu yıl": (year, date(today.year, 12, 31)),
        "geçen yıl": (date(today.year - 1, 1, 1), year - day),
    }[name]


def _span_said(days: Days) -> str:
    """ "2025", "Kasım 2026", "12 Kasım 2026", "12–15 Kasım 2026"."""
    start, end = days
    month = f"{MONTHS[start.month - 1]} {start.year}"
    if start == end:
        return f"{start.day} {month}"
    if start.day == 1 and end == add_months(start, 12) - timedelta(days=1):
        return str(start.year)
    if start.day == 1 and end == add_months(start, 1) - timedelta(days=1):
        return month
    return f"{start.day}–{end.day} {month}"


def _tl(value: Decimal) -> str:
    """ "1.250,50 TL", whole liras without the kuruş."""
    text = f"{value:,.2f}" if value % 1 else f"{value:,.0f}"
    return text.translate(str.maketrans(",.", ".,")) + " TL"


def _bounds_said(least: Decimal | None, most: Decimal | None) -> str:
    if least is not None and most is not None:
        return f"{_tl(least).removesuffix(' TL')}–{_tl(most)} arası"
    return f"{_tl(least)} ve üstü" if least is not None else f"{_tl(most or Decimal(0))} ve altı"


@functools.lru_cache(maxsize=128)  # a list's filter asks once for every row
def read(text: str, today: date | None) -> Asked:
    """A search box's text as asked on a day; without one, its words alone (domain.search)."""
    return Asked(tuple(Part(part.text, _terms(part, today)) for part in search.parse(text).parts))


def _terms(part: search.Part, today: date | None) -> tuple[Term, ...]:
    words = [_Word(*word) for word in zip(part.words, part.terms, part.quoted, strict=True)]
    if today is None:
        return tuple(_plain(word) for word in words)
    return _Reader(words, today).terms()


def _plain(word: _Word) -> Term:
    """A word looked for as it is written."""
    return Term(f'"{word.written}"' if word.quoted else word.written, text=word.folded)


def exactly(text: str) -> str:
    """A search that finds text as written (domain.search.exactly), whatever its words may mean: a link that searches
    for a name gives it so, or a payee called "Mart Kırtasiye" would list March."""
    found = search.exactly(text)
    return f'"{" ".join(text.split())}"' if found == text and read(text, _LATER).is_understood else found
