"""What waits for the user (F24): their name while the program does not know it, a payment to make in the next days, a
place that charged twice, a payment that came after the user ended it, a refund they asked for, a payer who may be their
salary, an intake or a backup that stopped, and the to-do list's items (F19). Each is a question with its answers; the
interface asks them one at a time, the most pressing first.

An answered question stays answered: its key names what it is about (a card's due day, a bill, the very two rows),
and the keys the user answered are kept with the to-do list's (todos.ignore), so another browser or an undo finds the
same."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from enum import StrEnum

from ..domain.codes import SeriesStatus, TransactionKind, UnusualKind
from ..domain.models import Transaction
from ..domain.text import fold
from ..insights import month_of
from ..settings import config
from ..storage import annotations
from . import assessment, dashboard, in_hand, outlook, todos
from .analysis import Analysis
from .in_hand import Move
from .outlook import IncomeCandidate, SeriesView
from .rows import Rows, RowView, certainty_of, view
from .todos import Todo
from .workspace import Workspace

__all__ = ["Question", "QuestionKind", "questions"]

DUE_DAYS = 3  # a payment the user makes is asked about this many days before its day
RECENT_DAYS = 30  # what was charged twice, or after it was ended, is asked about for this long
REFUND_DAYS = 15  # a refund the user waits for is asked about this many days after they said so, and said so again
INCOME_DAYS = 62  # a payer is asked about by what came in these days
LEAST_TWICE = Decimal(100)  # the same bus fare twice a day is a day out, not a mistake
AWAITED_REFUND = "iade bekleniyor"  # the tag "İade isteyeceğim" puts on a row
# The alerts that say something stopped: only the user can start it again. The others are questions of their own (the
# to-do list's), the thread's own words (a shortfall) or the assessment's findings.
_STOPPED = frozenset(
    {
        dashboard.AlertKind.MAIL_STOPPED,
        dashboard.AlertKind.BRIDGE_SILENT,
        dashboard.AlertKind.BACKUP_FAILED,
        dashboard.AlertKind.SYNC_FAILED,
    }
)


class QuestionKind(StrEnum):
    NAME = "name"  # how the banks write the user's name, while the settings have none
    DUE = "due"  # a payment the user makes themselves: a card's statement, a bill
    STOPPED = "stopped"  # the e-mail intake, the extension, a backup or the sync folder stopped working
    AFTER_CANCEL = "after_cancel"  # a payment came after the month the user ended it
    TWICE = "twice"  # a place took the same amount twice on one day
    REFUND = "refund"  # did the refund they asked for come?
    INCOME = "income"  # does this payer pay every month? Asked while no income that carries the month is known
    TODO = "todo"  # an item of the to-do list


@dataclass(frozen=True, slots=True)
class Question:
    key: str  # what it is about: the same thing keeps its key, answered or not
    kind: QuestionKind
    due: Move | None = None  # DUE
    alert: dashboard.Alert | None = None  # STOPPED
    series: SeriesView | None = None  # AFTER_CANCEL: the payment that goes on
    rows: tuple[
        RowView, ...
    ] = ()  # TWICE: the rows; AFTER_CANCEL: the newest payment; REFUND: the row, then its refund
    noted_at: str = ""  # REFUND: when the user said they wait for it (ISO), as the row's note has it
    income: IncomeCandidate | None = None  # INCOME
    todo: Todo | None = None  # TODO


def _name(ws: Workspace, a: Analysis) -> list[Question]:
    """Asked once there are movements: the name is what tells money moved between the user's own accounts from money
    sent to somebody (docs/domain/ledger.md). The setup wizard asks for it too."""
    if config.load(ws.layout.settings).identity.names or not a.dataset.transactions:
        return []
    return [Question("name", QuestionKind.NAME)]


def _due(found: in_hand.InHand) -> list[Question]:
    """What a document asks for by a day soon, and what the documents passed its day without: it was not paid as far
    as they tell. The day it is due names it, whatever day it is counted on (Move.late); a seller may have two bills
    due on one."""
    soon = found.today + timedelta(days=DUE_DAYS)
    return [
        Question(f"due:{m.bill or f'{m.title}:{(m.late or m.day).isoformat()}'}", QuestionKind.DUE, due=m)
        for m in found.moves
        if m.expected and m.asked and (m.late or found.today <= m.day) and m.day <= soon
    ]


def _stopped(ws: Workspace, a: Analysis, today: date, listed: list[Todo], at: datetime | None) -> list[Question]:
    return [
        # A question of the day it is asked: answered today, it is asked again tomorrow while it stands. A failed
        # backup and a failed rehearsal are two alerts of one kind: the title tells them apart.
        Question(f"stopped:{alert.kind}:{fold(alert.title)}:{today.isoformat()}", QuestionKind.STOPPED, alert=alert)
        for alert in dashboard.alerts(ws, a, today, listed, at).items
        if alert.kind in _STOPPED
    ]


def _after_cancel(rows: Rows, series: Iterable[SeriesView], today: date) -> list[Question]:
    found: list[Question] = []
    for s in series:
        last = s.rows[-1]
        if s.status is not SeriesStatus.PAID_AFTER_CANCEL or (today - last.day).days > RECENT_DAYS:
            continue
        row = rows.find(last.fingerprint)
        shown = (row.view,) if row is not None else ()
        key = f"after:{fold(s.payee)}:{last.fingerprint}"
        found.append(Question(key, QuestionKind.AFTER_CANCEL, series=s, rows=shown))
    return found


def _shown(t: Transaction) -> RowView:
    return view(t, certainty_of(t))


def _twice(a: Analysis, today: date) -> list[Question]:
    """The same amount taken again on one day by one place, lately and not for small change. Two subscriptions of one
    price at one place are two payments, not one taken twice: their rows are in running series."""
    ins = a.insights
    regular = {t.fingerprint for s in (*ins.series, *ins.periodic) if s.running for t in s.payments}
    again = {
        u.row.fingerprint: u.row
        for u in assessment.unusual(a.dataset, ins, today)
        if u.kind is UnusualKind.POSSIBLE_DUPLICATE
        and (today - u.row.day).days <= RECENT_DAYS
        and u.row.amount >= LEAST_TWICE
        and u.row.fingerprint not in regular
    }
    groups: dict[tuple[str, date, Decimal, str], list[RowView]] = {}
    for t in a.dataset.transactions:
        if t.kind is TransactionKind.PURCHASE and t.fingerprint:
            groups.setdefault((t.account, t.date, t.amount, fold(t.merchant)), []).append(_shown(t))
    found: list[Question] = []
    for same in groups.values():
        if len(same) > 1 and any(r.fingerprint in again for r in same):
            key = "twice:" + "+".join(sorted(r.fingerprint for r in same))
            found.append(Question(key, QuestionKind.TWICE, rows=tuple(same)))
    return found


def _refunds(ws: Workspace, a: Analysis, today: date, settled: Mapping[str, str]) -> list[Question]:
    """The rows the user waits a refund for, once REFUND_DAYS went by since they said so, or since they last answered
    that they still wait; with the refund of the same place and amount that came since, when one did."""
    with ws.db() as db:
        noted = {fp: found for fp, found in annotations.every(db).items() if AWAITED_REFUND in found.tags}
    found: list[Question] = []
    for t in a.dataset.transactions:
        note = noted.get(t.fingerprint)
        if note is None:
            continue
        said = date.fromisoformat(note.updated_at[:10]) if note.updated_at else t.date
        back = next(
            (
                r
                for r in a.dataset.transactions
                if r.kind is TransactionKind.REFUND
                and r.amount == -t.amount
                and r.date >= t.date
                and fold(r.merchant) == fold(t.merchant)
            ),
            None,
        )
        about = f"refund:{t.fingerprint}:"
        waited = [date.fromisoformat(at[:10]) for key, at in settled.items() if key.startswith(about)]
        if back is None and (today - max([said, *waited])).days < REFUND_DAYS:
            continue
        rows = (_shown(t),) if back is None else (_shown(t), _shown(back))
        # Each answer that they still wait is a round, which the key names: taking it back asks the same again.
        rounds = "geldi" if back is not None else len(waited)
        found.append(Question(f"{about}{rounds}", QuestionKind.REFUND, rows=rows, noted_at=note.updated_at))
    return found


def _income(
    a: Analysis, found: in_hand.InHand, candidates: Iterable[IncomeCandidate], settled: Mapping[str, str]
) -> list[Question]:
    """The payer who brought the most lately, enough to carry the month, in two months of the last three; or in one,
    while the account's documents tell little more than a month. Asked about only while no income that carries the
    month is known: said to pay every month, it gives the picture its next salary. One said not to is passed over for
    the next."""
    if found.income is not None:
        return []
    since = found.today - timedelta(days=INCOME_DAYS)
    for c in candidates:
        key = f"income:{fold(c.payee)}"
        paid = [
            t
            for t in a.dataset.transactions
            if t.kind is TransactionKind.INCOME and t.amount < 0 and fold(t.merchant) == fold(c.payee)
        ]
        months = {month_of(t.date) for t in paid if month_of(t.date) >= month_of(since)}
        if key in settled or not months:
            continue
        brought = -sum((t.amount for t in paid if month_of(t.date) in months), Decimal(0)) / len(months)
        first = min(t.date for t in a.dataset.transactions if t.account == c.account)
        if (len(months) > 1 or first > since) and brought >= found.needed:
            return [Question(key, QuestionKind.INCOME, income=c)]
    return []


def questions(ws: Workspace, a: Analysis, today: date, at: datetime | None = None) -> list[Question]:
    """What waits for the user, the most pressing first; what they answered or took off the to-do list is left out."""
    listed = todos.items(ws, a, today)
    settled = todos.settled(ws)
    hand = in_hand.in_hand(a, today)
    regular = outlook.subscriptions(a)
    asked = [
        *_name(ws, a),
        *_due(hand),
        *_stopped(ws, a, today, listed, at),
        *_after_cancel(Rows(a.dataset), regular.series, today),
        *_twice(a, today),
        *_refunds(ws, a, today, settled),
        *_income(a, hand, regular.candidates, settled),
        *(Question(t.key, QuestionKind.TODO, todo=t) for t in listed),
    ]
    return [q for q in asked if q.key not in settled]
