"""What waits for the user (F24) for the home page: the questions with what each is about, the most pressing first. An
answer that only settles one goes to /api/todos/ignored with its key; the others are what they change: a category rule,
a note on a row, a document, a monthly income (/api/rules, /api/transactions, /api/uploads)."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from ...app import questions
from ...app.analysis import account_labels
from ...app.questions import AWAITED_REFUND, QuestionKind
from ...app.workspace import Busy
from ..context import context_of
from ..guard import Principal
from ..models import RowOut, row_out
from ..problems import Problem
from .dashboard import AlertOut, alert_out
from .deps import only
from .in_hand import HandMoveOut, hand_move_out
from .outlook import IncomeCandidateOut, SeriesOut, income_candidate_out, series_out
from .todos import TodoOut, todo_out

router = APIRouter(dependencies=[Depends(only(Principal.BROWSER, Principal.CLIENT))])


class QuestionOut(BaseModel):
    key: str  # what it is about; settled by it
    kind: QuestionKind
    due: HandMoveOut | None  # due: the payment
    alert: AlertOut | None  # stopped: what stopped, and what to do
    series: SeriesOut | None  # after_cancel: the payment that goes on
    rows: list[RowOut]  # twice: the rows; after_cancel: the newest payment; refund: the row, then the refund that came
    noted_at: str  # refund: when the user said they wait for it, for an answer taken back; "" for the others
    income: IncomeCandidateOut | None  # income: who paid, and what declaring it as monthly would start from
    todo: TodoOut | None  # todo: the item


class QuestionsOut(BaseModel):
    items: list[QuestionOut]
    refund_tag: str  # the tag that says the user waits for a row's refund


@router.get("/api/questions")
def question_list(request: Request) -> QuestionsOut:
    context = context_of(request)
    try:
        a = context.analysis.get()
        found = questions.questions(context.ws, a, context.today())
    except Busy as e:
        raise Problem(409, "busy", str(e)) from e
    labels = account_labels(a)
    return QuestionsOut(
        items=[
            QuestionOut(
                key=q.key,
                kind=q.kind,
                due=hand_move_out(q.due, labels) if q.due is not None else None,
                alert=alert_out(q.alert, labels) if q.alert is not None else None,
                series=series_out(q.series, labels) if q.series is not None else None,
                rows=[row_out(row, labels) for row in q.rows],
                noted_at=q.noted_at,
                income=income_candidate_out(q.income, labels) if q.income is not None else None,
                todo=todo_out(q.todo) if q.todo is not None else None,
            )
            for q in found
        ],
        refund_tag=AWAITED_REFUND,
    )
