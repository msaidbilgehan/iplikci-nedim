"""What waits for the user (F24): the questions of the home page, the most pressing first, each asked until it is
answered."""

from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from iplikci import demo
from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.app import dashboard, questions, setup, todos, transactions
from iplikci.app.analysis import Analysis, analyze
from iplikci.app.in_hand import InHand, MoveKind
from iplikci.app.in_hand import Move as Move_
from iplikci.app.links import Link, Screen
from iplikci.app.questions import AWAITED_REFUND, Question, QuestionKind
from iplikci.app.workspace import Workspace
from iplikci.domain.codes import Actor
from iplikci.fakes import CardRow, Move, garanti
from iplikci.storage import annotations

from conftest import RULES, add

BASE = "http://127.0.0.1:8643"
OWN_PAGE = {"Origin": BASE, "X-Iplikci": "1"}
BEARER = {"Authorization": "Bearer deneme"}


def of(ws: Workspace, today: date, kind: QuestionKind) -> list[Question]:
    return [q for q in questions.questions(ws, analyze(ws, today=today), today) if q.kind is kind]


def statement(ws: Workspace, rows: list[CardRow], cut: date = date(2026, 10, 5)) -> None:
    add(ws, f"ekstre-{cut}.pdf", garanti.bonus_statement(pages=[rows], cut=cut))


def bought(day: date, amount: str, text: str = "ORNEK MARKET KADIKOY") -> CardRow:
    return CardRow(day, text, Decimal(amount))


def monthly(ws: Workspace, text: str, amount: str, day: int, months: range) -> None:
    moves = [Move(date(2026, m, day), text, Decimal(amount)) for m in months]
    period = (date(2026, months[0], 1), date(2026, months[-1], 28))
    add(ws, "hareketler.xls", garanti.account_xls(moves, opening=Decimal(50000), period=period))


def test_the_demos_questions_come_with_the_payment_first(tmp_path):
    ws = Workspace.load(demo.build(tmp_path / "demo"))
    asked = questions.questions(ws, analyze(ws, today=demo.AS_OF), demo.AS_OF)
    assert [q.kind for q in asked] == [QuestionKind.DUE] * 2 + [QuestionKind.TODO] * 2
    (card, other, *_) = asked
    assert card.due is not None and (card.due.amount, card.due.minimum) == (Decimal("912.00"), Decimal("364.80"))
    # Nobody is seen paying the second card: it is asked about all the same.
    assert other.due is not None and (other.due.day, other.due.amount) == (date(2026, 11, 17), Decimal("1630.00"))


def test_the_name_is_asked_first_while_the_settings_have_none(ws):
    today = date(2026, 10, 8)
    assert of(ws, today, QuestionKind.NAME) == []  # nothing to tell apart yet
    statement(ws, [bought(date(2026, 10, 2), "450.00")])
    assert questions.questions(ws, analyze(ws, today=today), today)[0].kind is QuestionKind.NAME
    setup.set_identity(ws, ["Örnek Kişi"], [], Actor.USER)
    assert of(ws, today, QuestionKind.NAME) == []


def test_a_place_that_took_the_same_amount_twice_on_a_day_is_asked_about_until_the_user_answers(ws):
    day = date(2026, 10, 2)
    statement(ws, [bought(day, "450.00"), bought(day, "450.00"), bought(day, "60.00"), bought(day, "60.00")])
    (asked,) = of(ws, date(2026, 10, 8), QuestionKind.TWICE)  # small change taken twice is two fares, not a mistake
    assert [(r.day, r.amount) for r in asked.rows] == [(day, Decimal("450.00"))] * 2
    assert of(ws, date(2026, 11, 8), QuestionKind.TWICE) == []  # a month on it is no news
    todos.ignore(ws, [asked.key], True, Actor.USER)
    assert of(ws, date(2026, 10, 8), QuestionKind.TWICE) == []
    todos.ignore(ws, [asked.key], False, Actor.USER)
    assert len(of(ws, date(2026, 10, 8), QuestionKind.TWICE)) == 1


def test_two_subscriptions_of_one_price_are_no_payment_taken_twice(ws):
    moves = [Move(date(2026, m, 1), "ORNEK MARKET UYELIK", Decimal(-150)) for m in range(5, 11) for _ in range(2)]
    period = (date(2026, 5, 1), date(2026, 10, 15))
    add(ws, "hareketler.xls", garanti.account_xls(moves, opening=Decimal(50000), period=period))
    assert of(ws, date(2026, 10, 16), QuestionKind.TWICE) == []


def test_a_payment_that_came_after_the_user_ended_it_is_asked_about(ws):
    ws.rules.write_text(RULES + "  Örnek Kahve: 2026-08\n", encoding="utf-8")
    monthly(ws, "ORNEK KAHVE ABONELIK", "-200.00", 4, range(5, 11))
    (asked,) = of(ws, date(2026, 10, 20), QuestionKind.AFTER_CANCEL)
    assert asked.series is not None and asked.series.payee == "Örnek Kahve"
    assert [r.day for r in asked.rows] == [date(2026, 10, 4)]
    assert of(ws, date(2026, 12, 20), QuestionKind.AFTER_CANCEL) == []


def test_a_refund_the_user_waits_for_is_asked_about_after_a_while_or_once_it_came(ws):
    statement(ws, [bought(date(2026, 10, 2), "450.00")])
    a = analyze(ws, today=date(2026, 10, 8))
    row = next(t for t in a.dataset.transactions if t.amount == 450)
    subject = annotations.Subject(row.account, "Örnek Kart", "2026-10-02", 45000, "TRY", row.description)
    said = "2026-10-08T10:00:00+00:00"
    with ws.db() as db:
        annotations.put(db, annotations.Annotation(row.fingerprint, subject, tags=(AWAITED_REFUND,), updated_at=said))
    assert of(ws, date(2026, 10, 20), QuestionKind.REFUND) == []
    (asked,) = of(ws, date(2026, 10, 23), QuestionKind.REFUND)
    assert [r.fingerprint for r in asked.rows] == [row.fingerprint]
    # Answered "still waiting", it is asked again as long after the answer, not a day later.
    todos.ignore(ws, [asked.key], True, Actor.USER, at=datetime(2026, 11, 6, 9, 0, tzinfo=UTC))
    assert of(ws, date(2026, 11, 7), QuestionKind.REFUND) == of(ws, date(2026, 11, 20), QuestionKind.REFUND) == []
    (again,) = of(ws, date(2026, 11, 21), QuestionKind.REFUND)
    assert again.key != asked.key
    todos.ignore(ws, [asked.key], False, Actor.USER)  # the answer taken back, the same is asked as before it
    assert [q.key for q in of(ws, date(2026, 11, 7), QuestionKind.REFUND)] == [asked.key]
    # Said to have come by mistake, and taken back: the wait goes on from the day it began, so it is asked at once.
    assert asked.noted_at == said
    a = analyze(ws, today=date(2026, 11, 7))
    for tags, at in ((), ""), ((AWAITED_REFUND,), asked.noted_at):
        transactions.put_back(ws, a, [transactions.Earlier(row.fingerprint, None, tags, at)], Actor.USER)
    assert [q.key for q in of(ws, date(2026, 11, 7), QuestionKind.REFUND)] == [asked.key]
    # The refund came: shown beside the row, whenever that is.
    statement(ws, [bought(date(2026, 10, 9), "-450.00")], cut=date(2026, 11, 5))
    (back,) = of(ws, date(2026, 10, 12), QuestionKind.REFUND)
    assert [r.direction for r in back.rows] == ["out", "in"]


def test_a_payer_of_two_months_is_asked_about_only_while_no_salary_is_known(ws):
    payer = "ORNEK YAZILIM LTD den gelen havale"
    moves = [
        Move(date(2026, 9, 23), payer, Decimal(30000)),
        Move(date(2026, 10, 23), payer, Decimal(30500)),
        Move(date(2026, 10, 24), "AYSE ORNEK Havale", Decimal(20000)),
    ]
    period = (date(2026, 9, 1), date(2026, 10, 28))
    add(ws, "hareketler.xls", garanti.account_xls(moves, opening=Decimal(5000), period=period))
    (asked,) = of(ws, date(2026, 10, 29), QuestionKind.INCOME)
    assert asked.income is not None and (asked.income.parts, asked.income.day) == ((Decimal("30500.00"),), 23)
    ws.rules.write_text(
        RULES + f"\n_düzenli_gelir:\n  {asked.income.payee}:\n    tutar: 30500\n    gün: 23\n", encoding="utf-8"
    )
    assert of(ws, date(2026, 10, 29), QuestionKind.INCOME) == []


def test_a_payer_said_not_to_pay_monthly_makes_room_for_the_next(ws):
    """Until v1.3.0's review the first one stood in the way: nobody was asked about after it."""
    friend, work = "AYSE ORNEK den gelen havale", "ORNEK YAZILIM LTD den gelen havale"
    moves = [
        Move(date(2026, 9, 3), friend, Decimal(60000)),
        Move(date(2026, 9, 23), work, Decimal(30000)),
        Move(date(2026, 10, 3), friend, Decimal(60000)),
        Move(date(2026, 10, 23), work, Decimal(30500)),
    ]
    period = (date(2026, 9, 1), date(2026, 10, 28))
    add(ws, "hareketler.xls", garanti.account_xls(moves, opening=Decimal(5000), period=period))
    today = date(2026, 10, 29)
    (first,) = of(ws, today, QuestionKind.INCOME)
    assert first.income is not None and first.income.payee == friend
    todos.ignore(ws, [first.key], True, Actor.USER)
    (then,) = of(ws, today, QuestionKind.INCOME)
    assert then.income is not None and then.income.payee == work


def test_with_a_months_documents_one_payment_is_enough_to_ask(ws):
    """The first list a new user gives shows one salary: nothing else would tell when the next comes."""
    moves = [Move(date(2026, 10, 1), "ORNEK YAZILIM LTD den gelen havale", Decimal(30000))]
    period = (date(2026, 10, 1), date(2026, 10, 28))
    add(ws, "hareketler.xls", garanti.account_xls(moves, opening=Decimal(5000), period=period))
    assert len(of(ws, date(2026, 10, 29), QuestionKind.INCOME)) == 1
    # Months of documents with one payment tell it does not come every month.
    before = [Move(date(2026, 6, 5), "ORNEK MARKET", Decimal(-200))]
    add(
        ws,
        "eski.xls",
        garanti.account_xls(before, opening=Decimal(5200), period=(date(2026, 6, 1), date(2026, 9, 30))),
    )
    assert of(ws, date(2026, 10, 29), QuestionKind.INCOME) == []


def test_two_bills_of_one_seller_due_on_one_day_are_two_questions():
    seller, day = "Örnek İletişim A.Ş.", date(2026, 11, 18)
    moves = [
        Move_(day, MoveKind.PAYMENT, seller, Decimal(amount), "cash", True, asked=True, bill=bill)
        for amount, bill in ((320, "A-2"), (890, "B-2"))
    ]
    late = Move_(
        date(2026, 11, 16), MoveKind.CARD, "Kart", Decimal(500), "cash", True, asked=True, late=date(2026, 11, 14)
    )
    hand = InHand.__new__(InHand)
    for name, value in {"today": date(2026, 11, 16), "moves": [*moves, late]}.items():
        object.__setattr__(hand, name, value)
    keys = [q.key for q in questions._due(hand)]
    assert keys == ["due:A-2", "due:B-2", "due:Kart:2026-11-14"]  # what is late keeps the day it was due


def test_a_failed_backup_and_a_failed_rehearsal_are_answered_apart(ws, monkeypatch):
    link = Link(Screen.SYSTEM)
    failed = [
        dashboard.Alert(dashboard.AlertKind.BACKUP_FAILED, dashboard.AlertLevel.CRITICAL, title, "", 1, "", link)
        for title in ("Yedek alınamadı", "Geri yükleme provası geçmedi")
    ]
    monkeypatch.setattr(dashboard, "alerts", lambda *_: dashboard.OpenAlerts(failed, "", link))
    today = date(2026, 10, 8)
    (first, second) = of(ws, today, QuestionKind.STOPPED)
    todos.ignore(ws, [first.key], True, Actor.USER)
    assert [q.key for q in of(ws, today, QuestionKind.STOPPED)] == [second.key]


@pytest.fixture
def client(tmp_path) -> TestClient:
    ws = Workspace.load(demo.build(tmp_path / "demo"))
    return TestClient(create_app(Context(ws=ws, token="deneme", today=lambda: demo.AS_OF)), base_url=BASE)


def test_the_api_gives_the_questions_and_an_answer_settles_one(client):
    found = client.get("/api/questions", headers=BEARER).json()
    kinds = [q["kind"] for q in found["items"]]
    assert kinds == ["due", "due", "todo", "todo"] and found["refund_tag"] == AWAITED_REFUND
    card, _, gap, _ = found["items"]
    assert card["due"]["minimum"] == {"minor": 36480, "currency": "TRY"} and card["todo"] is None
    assert card["due"]["whole"] is None and card["due"]["late"] is None  # paid in full, and not past its day
    assert gap["todo"]["kind"] == "missing_documents" and gap["key"] == gap["todo"]["key"]
    client.get(client.post("/api/login-links", headers=BEARER).json()["url"], follow_redirects=False)
    settled = client.post("/api/todos/ignored", json={"keys": [card["key"]], "ignored": True}, headers=OWN_PAGE)
    assert settled.status_code == 204
    left = client.get("/api/questions", headers=BEARER).json()["items"]
    assert [q["key"] for q in left] == [q["key"] for q in found["items"][1:]]


def test_an_analysis_without_documents_asks_nothing(ws):
    a: Analysis = analyze(ws, today=date(2026, 10, 1))
    assert questions.questions(ws, a, date(2026, 10, 1)) == []
