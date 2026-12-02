"""Narodowy Bank Polski's gold price (ADR-0026): what a gram of gold is worth, for the gold accounts.

None of the exchange rate providers gives gold: TCMB's bulletin, ECB's reference rates and Frankfurter's copy of them
are currencies only, and EVDS's gold series is a monthly average two months late. NBP, Poland's central bank,
publishes on every Polish business day the price of 1 g of gold of 1000/1000 fineness it calculates, in złoty, and
its middle rates of the currencies (table A) the same day: both from 2 January 2013, as JSON, without a key. Only the
span goes out (ADR-0009):

    /api/cenyzlota/2026-11-02/2026-12-02?format=json
        [{"data": "2026-11-02", "cena": 503.71}, ...]
    /api/exchangerates/rates/a/usd/2026-11-02/2026-12-02?format=json
        {"table": "A", "currency": "dolar amerykański", "code": "USD",
         "rates": [{"no": "212/A/NBP/2026", "effectiveDate": "2026-11-02", "mid": 4.0479}, ...]}

A span is asked 93 days at a time, NBP's limit for one enquiry, from a week before its first day, as Frankfurter's is:
the answer then holds a business day before the span, so a span that begins on a Polish holiday is known to have had
no price that day. A span without any price is answered 404.

A gram's price in TL is its złoty price over the dollar's złoty rate (a gram's worth in dollars at the market) times
the dollar's TL rate of that day in the rate book, TCMB's buying and selling (else the reference rate): gold is
valued as the currencies are. The dollar rather than the lira, because NBP writes the lira's rate to four decimals,
three significant digits (0.0802), and a gram's price would move in steps of a tenth of a percent.
"""

import json
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import cast

from .. import egress
from ..domain.codes import RateSource
from ..domain.models import GOLD
from ..domain.money import round_half_up
from ..settings.config import Settings
from . import provider
from .book import Quote
from .provider import ProviderError

HOST = egress.NBP
NAME = "NBP"
EARLIEST = date(2013, 1, 2)  # NBP's first gold price
SPAN = timedelta(days=92)  # a request covers at most 93 days, both ends included
LEAD = timedelta(days=7)  # asked before a span's first day
DOLLAR = "USD"
_DIGITS = 8  # a gram's worth in dollars, kept to this many decimals before it is turned into TL


@dataclass(frozen=True, slots=True)
class Grams:
    """A span's gold prices: a gram's worth in dollars by day, and the days the answer covers, first to last. A
    business day between them without a price had none published (a Polish holiday); a day after the last the
    answer does not tell of (today's price before NBP publishes it)."""

    dollars: dict[date, Decimal]  # on the days NBP gave both the gold price and the dollar's rate
    first: date
    last: date


def gold_path(start: date, end: date) -> str:
    return f"/api/cenyzlota/{start.isoformat()}/{end.isoformat()}?format=json"


def dollar_path(start: date, end: date) -> str:
    return f"/api/exchangerates/rates/a/usd/{start.isoformat()}/{end.isoformat()}?format=json"


def spans(start: date, end: date) -> list[tuple[date, date]]:
    """start..end in the pieces asked one request each (with LEAD days before each), the oldest first."""
    pieces: list[tuple[date, date]] = []
    while start <= end:
        pieces.append((start, min(end, start + SPAN - LEAD)))
        start += SPAN - LEAD + timedelta(days=1)
    return pieces


def _json(data: bytes, what: str) -> object:
    try:
        return json.loads(data, parse_float=Decimal, parse_int=Decimal)  # a number exactly as written
    except (ValueError, RecursionError) as exc:  # a JSONDecodeError, a UnicodeDecodeError; too deep a nesting
        raise ProviderError(f"NBP {what} yanıtı okunamadı: JSON değil") from exc


def _day(value: object, what: str) -> date:
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        raise ProviderError(f"NBP {what} yanıtında bir tarih okunamadı") from None


def _price(value: object, what: str) -> Decimal:
    if not isinstance(value, Decimal) or not value.is_finite() or value <= 0:
        raise ProviderError(f"NBP {what} yanıtında okunamayan bir değer var")
    return value


def parse_gold(data: bytes) -> dict[date, Decimal]:
    """An answer's gold prices, złoty for a gram, by day."""
    found = _json(data, "altın")
    if not isinstance(found, list):
        raise ProviderError("NBP altın yanıtı beklenen biçimde değil")
    prices: dict[date, Decimal] = {}
    for item in cast(list[object], found):
        if not isinstance(item, dict):
            raise ProviderError("NBP altın yanıtı beklenen biçimde değil")
        row = cast(dict[str, object], item)
        prices[_day(row.get("data"), "altın")] = _price(row.get("cena"), "altın")
    return prices


def parse_dollar(data: bytes) -> dict[date, Decimal]:
    """An answer's middle rates of the dollar, złoty for a dollar, by day."""
    found = _json(data, "dolar")
    if not isinstance(found, dict):
        raise ProviderError("NBP dolar yanıtı beklenen biçimde değil")
    table = cast(dict[str, object], found)
    rates = table.get("rates")
    if table.get("code") != DOLLAR or not isinstance(rates, list):
        raise ProviderError("NBP yanıtı doların kurunu vermiyor")
    mids: dict[date, Decimal] = {}
    for item in cast(list[object], rates):
        if not isinstance(item, dict):
            raise ProviderError("NBP dolar yanıtı beklenen biçimde değil")
        row = cast(dict[str, object], item)
        mids[_day(row.get("effectiveDate"), "dolar")] = _price(row.get("mid"), "dolar")
    return mids


def _answer(path: str, settings: Settings) -> bytes | None:
    """What path holds; None for a 404, NBP's answer for a span without any value."""
    status, data = provider.get(HOST, path, settings, NAME)
    if status == 404:
        return None
    if status != 200:
        raise ProviderError(f"NBP {status} yanıtı verdi")
    return data


def gold(start: date, end: date, settings: Settings) -> dict[date, Decimal]:
    """The gold prices of start - LEAD .. end, złoty for a gram; none when NBP has none in those days."""
    data = _answer(gold_path(start - LEAD, end), settings)
    return {} if data is None else parse_gold(data)


def dollar(start: date, end: date, settings: Settings) -> dict[date, Decimal]:
    """The dollar's middle rates of start - LEAD .. end, złoty for a dollar."""
    data = _answer(dollar_path(start - LEAD, end), settings)
    return {} if data is None else parse_dollar(data)


def grams(start: date, end: date, prices: dict[date, Decimal], rates: dict[date, Decimal]) -> Grams | None:
    """A gram's worth in dollars on the days of start..end that have both a gold price and the dollar's rate, and
    the days the answers cover; None when they cover none of those days."""
    if not prices:
        return None
    first, last = max(start, min(prices)), min(end, max(prices))
    if first > last:
        return None
    dollars: dict[date, Decimal] = {}
    for day, price in prices.items():
        if first <= day <= last and day in rates:
            try:
                dollars[day] = round_half_up(price / rates[day], _DIGITS)
            except InvalidOperation:
                raise ProviderError("NBP yanıtında okunamayan bir değer var") from None
    return Grams(dollars, first, last)


def quote(day: date, dollars: Decimal, usd: Quote) -> Quote:
    """A gram's price in TL on day: its worth in dollars at the dollar's TL buying and selling rates, to the kuruş."""
    return Quote(day, GOLD, round_half_up(dollars * usd.buying), round_half_up(dollars * usd.selling), RateSource.NBP)
