"""The money in hand, day by day (F23), for the interface's thread: from the last income that carries the month to the
next one, with what came in, what was paid and what is expected. Amounts are minor units with their currency; money in
or out is said in words, not by a sign (architecture §16)."""

from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from ...app import in_hand
from ...app.analysis import account_labels
from ...app.in_hand import Counted, Move, MoveKind
from ...app.rows import Direction, direction
from ...app.workspace import Busy
from ..context import context_of
from ..guard import Principal
from ..models import AccountRefOut, LinkOut, MoneyOut, account_ref, link_out, money
from ..problems import Problem
from .deps import only
from .outlook import BalanceOut

router = APIRouter(dependencies=[Depends(only(Principal.BROWSER, Principal.CLIENT))])


class HandMoveOut(BaseModel):
    """Money that came into the hand or left it, or is expected to."""

    day: date
    kind: MoveKind
    title: str
    amount: MoneyOut  # above zero; direction says which way
    direction: Direction
    account: AccountRefOut
    expected: bool  # it has not happened yet, as far as the documents tell
    asked: bool  # expected, and a document asks for it: a statement's due date, a bill
    minimum: MoneyOut | None  # a card due's minimum payment
    whole: MoneyOut | None  # what a card's statement asks in all, when amount is the part the user usually pays
    late: date | None  # the day it was expected on, when the documents passed that day without it
    basis: str  # what an expected one rests on
    row: str  # a past one's fingerprint; "" for an expected one
    series: str  # the regular payment or income an expected one continues; "" for none
    link: LinkOut | None


class SaleOut(BaseModel):
    """How much of which foreign currency covers what the TL accounts will be short of."""

    account: AccountRefOut
    amount: MoneyOut  # in its currency, rounded up to whole tens
    value: MoneyOut  # in TL at today's rate


class TlShortOut(BaseModel):
    """The TL accounts run short within the days looked at, while other money may cover them."""

    day: date  # the first day their total is below zero
    missing: MoneyOut  # the most they are below it within the days, above zero
    sale: SaleOut | None  # null when no single foreign account covers it


class OnCardsOut(BaseModel):
    """The payments expected up to last that the cards pay: they leave the hand with the cards' statements, so they are
    none of the moves."""

    count: int
    amount: MoneyOut  # what they come to


class InHandOut(BaseModel):
    today: date
    start: date  # the picture's first day: the last income's, or three weeks back
    end: date
    last: date  # the last day the money has to last: the day before the next income, or the 30th day
    guess_from: date  # the first day that is an estimate: after today, or the first one with something unseen yet
    counted: Counted
    is_known: bool  # a counted account has a balance: without one there is no saying what is in hand, or left
    now: MoneyOut  # today, as far as the documents tell; the line's today counts what was expected since them too
    opening: MoneyOut  # at the end of the day before start: what the first day's income joined
    days: list[BalanceOut]  # at each day's end, from start to end
    moves: list[HandMoveOut]
    on_cards: OnCardsOut
    income: HandMoveOut | None  # the next income that carries the month; null when none is known
    came: HandMoveOut | None  # the last one
    left: MoneyOut  # the least there is from today to last: what is left when everything expected is paid
    left_day: date
    daily: MoneyOut  # what a usual day takes beside the payments listed
    other: MoneyOut  # of now: the foreign currency and the investments, at today's value
    unvalued: list[AccountRefOut]  # held accounts without a TL value, counted nowhere
    short: TlShortOut | None  # the TL accounts alone, whichever is counted
    notes: list[str]  # what the estimate rests on


def hand_move_out(m: Move, labels: dict[str, str]) -> HandMoveOut:
    return HandMoveOut(
        day=m.day,
        kind=m.kind,
        title=m.title,
        amount=money(abs(m.amount)),
        direction=direction(m.amount),
        account=account_ref(m.account, labels),
        expected=m.expected,
        asked=m.asked,
        minimum=money(m.minimum) if m.minimum is not None else None,
        whole=money(m.whole) if m.whole is not None else None,
        late=m.late,
        basis=m.basis,
        row=m.row,
        series=m.series,
        link=link_out(m.link),
    )


@router.get("/api/in-hand")
def the_money_in_hand(request: Request, counted: Counted = Counted.ALL) -> InHandOut:
    """The money in hand from the last income that carried the month to the next one, and what is left before it:
    everything with a TL value, or the TL accounts alone (counted=tl)."""
    context = context_of(request)
    try:
        a = context.analysis.get()
    except Busy as e:
        raise Problem(409, "busy", str(e)) from e
    labels = account_labels(a)
    found = in_hand.in_hand(a, context.today(), counted)

    short = None
    if found.short is not None:
        sale = found.short.sale
        short = TlShortOut(
            day=found.short.day,
            missing=money(found.short.missing),
            sale=SaleOut(
                account=account_ref(sale.account, labels),
                amount=money(sale.amount, sale.currency),
                value=money(sale.value),
            )
            if sale is not None
            else None,
        )
    return InHandOut(
        today=found.today,
        start=found.start,
        end=found.end,
        last=found.last,
        guess_from=found.guess_from,
        counted=found.counted,
        is_known=found.is_known,
        now=money(found.now),
        opening=money(found.opening),
        days=[BalanceOut(day=day, balance=money(value)) for day, value in found.days],
        moves=[hand_move_out(m, labels) for m in found.moves],
        on_cards=OnCardsOut(
            count=len(found.on_cards), amount=money(sum((d.amount for d in found.on_cards), Decimal(0)))
        ),
        income=hand_move_out(found.income, labels) if found.income is not None else None,
        came=hand_move_out(found.came, labels) if found.came is not None else None,
        left=money(found.left),
        left_day=found.left_day,
        daily=money(found.daily),
        other=money(found.other),
        unvalued=[account_ref(account, labels) for account in found.unvalued],
        short=short,
        notes=found.notes,
    )
