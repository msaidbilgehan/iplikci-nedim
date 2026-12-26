"""The dashboard (F06) for the Pano screen: the net worth, this month against the typical month, the payments due
within a week, the open alerts, the last seven months' closing, how fresh each account's documents are and how much
there is to see to. Every card says what it shows in one Turkish sentence (`say`, the plain view's comment) and where
it leads (`link`), and İplikçi Nedim has his say on it all (`sayings`, app.sayings). Amounts are minor units with
their currency (architecture §16)."""

from datetime import date

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from ...app import dashboard, sayings
from ...app.analysis import Analysis, account_labels
from ...app.dashboard import AlertKind, AlertLevel, MonthStatus, TodoKind
from ...app.links import Link
from ...app.now import Certainty, RateSource
from ...app.workspace import Busy
from ..context import Context, context_of
from ..guard import Principal
from ..models import (
    AccountRefOut,
    LinkOut,
    MoneyOut,
    PaceOut,
    SavingPartOut,
    SayingOut,
    UntoldOut,
    account_ref,
    link_out,
    money,
    pace_out,
    saving_part_out,
    saying_out,
    untold_out,
)
from ..problems import Problem
from .accounts import FreshnessOut, freshness_out
from .deps import only
from .feed import UnknownOut
from .outlook import CalendarItemOut, calendar_item

router = APIRouter(dependencies=[Depends(only(Principal.BROWSER, Principal.CLIENT))])


class PartOut(BaseModel):
    """An account's share of the net worth."""

    account: AccountRefOut
    value: MoneyOut  # in TL; below zero for a debt (a card's, an overdraft)
    certainty: Certainty


class InCurrencyOut(BaseModel):
    """The net worth in another unit: at the providers' newest selling rate (what buying it would cost), else at the
    newest rate the documents print."""

    currency: str  # EUR, USD, or GR: grams of gold
    amount: MoneyOut | None  # null without a rate
    rate: str | None  # TL for one unit, as a decimal number ("34.5012")
    rate_day: date | None  # the day it is of: the providers' bulletin, or the row that printed it
    note: str  # where the rate comes from, or why there is none
    rate_source: RateSource | None = None  # null without a rate


class NetWorthOut(BaseModel):
    """The balances of "Şu an" and the cards' debts, added up: the assets less the debts and the money in no document
    tells yet (untold), of what has a TL value."""

    total: MoneyOut
    assets: MoneyOut
    debts: MoneyOut  # above zero
    certainty: Certainty  # provisional when a part is
    parts: list[PartOut]  # the largest first
    left_out: list[UnknownOut]  # the accounts without a TL value (gold has no price in the documents), and why
    currencies: list[InCurrencyOut]  # EUR, USD, gram gold
    note: str  # what it rests on
    say: str
    link: LinkOut  # the accounts
    untold: list[UntoldOut]  # money in no document tells yet, taken off the total


class ThisMonthOut(BaseModel):
    """The month's spending so far against the typical month (complete months only)."""

    pace: PaceOut
    say: str
    link: LinkOut  # the month's page


class DueSoonOut(BaseModel):
    """The calendar's payments within a week that the user sees to: a card's due date, a bill, a loan's installment, a
    regular or periodic payment made from an account (one a card pays comes with its statement)."""

    items: list[CalendarItemOut]  # by day
    total: MoneyOut
    end: date  # the last day looked at
    say: str
    link: LinkOut  # the calendar


class AlertOut(BaseModel):
    """Something that asks for attention now."""

    kind: AlertKind
    level: AlertLevel
    title: str
    text: str  # what is wrong and what to do, in Turkish, with its numbers
    count: int  # how many things it stands for: documents, accounts
    account: AccountRefOut | None  # the account it concerns
    link: LinkOut


class OpenAlertsOut(BaseModel):
    items: list[AlertOut]  # the critical first
    say: str
    link: LinkOut  # the notifications


class WaitingOut(BaseModel):
    """An account some of whose days in the month are still to come."""

    account: AccountRefOut
    waiting_for: str  # in a few Turkish words: "19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek"
    to_fetch: bool  # its document is there and nothing brings it by itself: the user downloads it


class ClosingOut(BaseModel):
    """A month's closing (F11)."""

    month: str  # YYYY-MM
    status: MonthStatus
    summary: str  # the closing in one Turkish sentence, after the status' label
    expense: MoneyOut  # the spending: purchases, refunds, interest and fees
    # What went out and is gone: the spending, what was sent to people and the loan principal repaid.
    out: MoneyOut
    people: MoneyOut  # what was sent to people, part of out
    debt: MoneyOut  # the loan principal repaid, part of out
    # What was set aside: BES and investments, currency, gold, deposits and investment accounts; below zero what was
    # taken out of the savings (currency sold, a deposit drawn).
    saving: MoneyOut
    saving_parts: list[SavingPartOut]  # the saving's parts, the largest first
    income: MoneyOut | None  # null when no account list covers enough of the month to know it
    # The income less what went out and what was saved; below zero when more went out. As the month-end page says.
    left: MoneyOut | None
    # Where the income comes from, or why it may be short ("gelir eksik olabilir: …"): a month a list covers only in
    # part has an income, but not a certain one.
    income_note: str
    provisional: int  # rows only receipts and notices show
    unmatched: int  # receipt and notice rows the statements covering their days do not show
    waiting: list[WaitingOut]  # the accounts that hold the month open
    # An ended month little of which is still to come, by what the same days held in the complete months before it: its
    # figures read as they stand and it is shown as the finished month it is, with what will be added in words. In no
    # average until it closes.
    nearly_complete: bool
    # When an ended month should close: the cut of the last card statement it waits for. Null when no day can be
    # promised (an account list to download, a missing document, a check, a late statement) and for any other month.
    closes_by: date | None
    link: LinkOut


class LastMonthsOut(BaseModel):
    months: list[ClosingOut]  # the current month and the six before it with documents, the oldest first
    say: str
    link: LinkOut  # the oldest ended month still open, else the newest ended one


class DataFreshnessOut(BaseModel):
    accounts: list[FreshnessOut]  # the open accounts, the most behind first
    say: str
    link: LinkOut  # the accounts


class TodoCountOut(BaseModel):
    kind: TodoKind
    count: int  # the to-do list's items of the kind
    link: LinkOut


class TodoSummaryOut(BaseModel):
    kinds: list[TodoCountOut]  # only the kinds with something to see to, in the list's order
    total: int  # the items on the to-do list, as /api/todos counts them
    say: str
    link: LinkOut  # the to-do list


class DashboardOut(BaseModel):
    today: date
    as_of: date  # the newest statement's end
    net_worth: NetWorthOut
    month: ThisMonthOut
    due: DueSoonOut
    alerts: OpenAlertsOut
    closing: LastMonthsOut
    freshness: DataFreshnessOut
    todo: TodoSummaryOut
    # İplikçi Nedim's lines on what the cards show: the first is the one to show, the rest follow for "Başka bir söz".
    sayings: list[SayingOut]


def _analysis(context: Context) -> Analysis:
    try:
        return context.analysis.get()
    except Busy as exc:
        raise Problem(503, "busy", str(exc)) from exc


def _link(found: Link) -> LinkOut:
    out = link_out(found)
    assert out is not None  # link_out gives None only for no link, and every card has one
    return out


def _net_worth(found: dashboard.NetWorth, labels: dict[str, str]) -> NetWorthOut:
    return NetWorthOut(
        total=money(found.total),
        assets=money(found.assets),
        debts=money(found.debts),
        certainty=found.certainty,
        parts=[
            PartOut(account=account_ref(p.account, labels), value=money(p.value), certainty=p.certainty)
            for p in found.parts
        ],
        left_out=[UnknownOut(account=account_ref(u.account, labels), reason=u.reason) for u in found.left_out],
        currencies=[
            InCurrencyOut(
                currency=c.currency,
                amount=None if c.amount is None else money(c.amount, c.currency),
                rate=None if c.rate is None else str(c.rate),
                rate_day=c.rate_day,
                note=c.note,
                rate_source=c.rate_source,
            )
            for c in found.currencies
        ],
        note=found.note,
        say=found.say,
        link=_link(found.link),
        untold=[untold_out(u, labels) for u in found.untold],
    )


def alert_out(alert: dashboard.Alert, labels: dict[str, str]) -> AlertOut:
    return AlertOut(
        kind=alert.kind,
        level=alert.level,
        title=alert.title,
        text=alert.text,
        count=alert.count,
        account=account_ref(alert.account, labels) if alert.account else None,
        link=_link(alert.link),
    )


def _alerts(found: dashboard.OpenAlerts, labels: dict[str, str]) -> OpenAlertsOut:
    return OpenAlertsOut(
        items=[alert_out(alert, labels) for alert in found.items],
        say=found.say,
        link=_link(found.link),
    )


def _closing(c: dashboard.Closing, labels: dict[str, str]) -> ClosingOut:
    return ClosingOut(
        month=c.month,
        status=c.status,
        summary=c.summary,
        expense=money(c.expense),
        out=money(c.out),
        people=money(c.people),
        debt=money(c.debt),
        saving=money(c.saving),
        saving_parts=[saving_part_out(p) for p in c.saving_parts],
        income=None if c.income is None else money(c.income),
        left=None if c.left is None else money(c.left),
        income_note=c.income_note,
        provisional=c.provisional,
        unmatched=c.unmatched,
        waiting=[
            WaitingOut(account=account_ref(w.account, labels), waiting_for=w.what, to_fetch=w.to_fetch)
            for w in c.waiting
        ],
        nearly_complete=c.nearly_complete,
        closes_by=c.closes_by,
        link=_link(c.link),
    )


@router.get("/api/dashboard")
def dashboard_now(request: Request) -> DashboardOut:
    """The dashboard's cards as of today."""
    context = context_of(request)
    a = _analysis(context)
    found = dashboard.dashboard(context.ws, a, context.today())
    labels = account_labels(a)
    month, due, closing, fresh, todo = found.month, found.due, found.closing, found.freshness, found.todo
    return DashboardOut(
        today=found.today,
        as_of=found.as_of,
        net_worth=_net_worth(found.net_worth, labels),
        month=ThisMonthOut(pace=pace_out(month.pace), say=month.say, link=_link(month.link)),
        due=DueSoonOut(
            items=[calendar_item(item, labels) for item in due.items],
            total=money(due.total),
            end=due.end,
            say=due.say,
            link=_link(due.link),
        ),
        alerts=_alerts(found.alerts, labels),
        closing=LastMonthsOut(
            months=[_closing(c, labels) for c in closing.months], say=closing.say, link=_link(closing.link)
        ),
        freshness=DataFreshnessOut(
            accounts=[freshness_out(f, labels) for f in fresh.accounts], say=fresh.say, link=_link(fresh.link)
        ),
        todo=TodoSummaryOut(
            kinds=[TodoCountOut(kind=t.kind, count=t.count, link=_link(t.link)) for t in todo.kinds],
            total=todo.total,
            say=todo.say,
            link=_link(todo.link),
        ),
        sayings=[saying_out(s) for s in sayings.sayings(a, found, found.today)],
    )
