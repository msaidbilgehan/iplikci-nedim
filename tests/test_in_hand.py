"""The money in hand, day by day (F23): from the last income that carries the month to the next one, what is left
before it, what counts as money in hand and when the TL accounts need currency sold."""

from dataclasses import replace
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from iplikci import demo
from iplikci.analysis import Dataset, ReceiptLine
from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.app import in_hand as use_case
from iplikci.app.analysis import Analysis
from iplikci.app.in_hand import Counted, InHand, MoveKind, in_hand
from iplikci.app.links import Screen
from iplikci.app.now import UNTOLD_NOTE
from iplikci.app.workspace import Workspace
from iplikci.domain.codes import (
    AccountType,
    EvidenceStatus,
    InvoiceKind,
    InvoiceStatus,
    Necessity,
    TransactionKind,
)
from iplikci.domain.models import Account, Invoice, Statement, Transaction
from iplikci.forecast import CARD_PAYMENTS
from iplikci.insights import interpret
from iplikci.invoices import InvoiceMatch

TODAY = date(2026, 11, 16)
CASH = Account("cash", "Örnek Vadesiz TL", "TEB", AccountType.CURRENT, number="111222333")
SAVE = Account("save", "Örnek Vadeli TL", "TEB", AccountType.DEPOSIT, number="111222444")
EURO = Account("euro", "Örnek Euro", "TEB", AccountType.FX, currency="EUR", number="111222555")
CARD = Account("card", "Örnek Kart •1234", "TEB", AccountType.CREDIT_CARD, number="1234")
MONTHS = [f"2026-{m:02d}" for m in range(5, 11)]


def tx(day: date, title: str, amount: int | str, kind: TransactionKind, account: str = "cash", **extra) -> Transaction:
    """A row; its fingerprint names it: "cash-2026-11-05-Örnek İşveren"."""
    return Transaction(
        date=day,
        description=extra.pop("description", title.upper()),
        amount=Decimal(amount),
        kind=kind,
        account=account,
        merchant=title,
        category=extra.pop("category", "Diğer"),
        necessity=Necessity.REQUIRED,
        fingerprint=f"{account}-{day}-{title}",
        **extra,
    )


def salary(day: date, amount: int = 40000, account: str = "cash") -> Transaction:
    return tx(day, "Örnek İşveren", -amount, TransactionKind.INCOME, account, category="Maaş")


def movements(account: str, total: int | str, cut: date = TODAY, currency: str = "TRY") -> Statement:
    return Statement(account, cut, currency, "liste.xls", None, Decimal(total), start=date(2026, 5, 1))


def analysis_of(
    rows: list[Transaction], *lists: Statement, accounts: tuple[Account, ...] = (CASH, SAVE, EURO, CARD), **extra
) -> Analysis:
    ds = Dataset(
        accounts={a.id: a for a in accounts},
        statements=list(lists),
        transactions=sorted(rows, key=lambda t: (t.date, t.account, t.description)),
        documents=[],
        groups=[],
        categories={},
        regular={"Kira"},
        coverage={a.id: dict.fromkeys(MONTHS, 1.0) for a in accounts},
        **extra,
    )
    found = Analysis.__new__(Analysis)  # only what the use case reads
    for name, value in {"dataset": ds, "insights": interpret(ds)}.items():
        object.__setattr__(found, name, value)
    return found


def on(found: InHand, day: date) -> Decimal:
    return dict(found.days)[day]


def titles(found: InHand, expected: bool) -> list[tuple[date, str, Decimal]]:
    return [(m.day, m.title, m.amount) for m in found.moves if m.expected is expected]


def monthly(title: str, amount: int, day: int, kind: TransactionKind, months: range = range(5, 12), **extra):
    return [tx(date(2026, m, day), title, amount, kind, **extra) for m in months]


def with_salary(total: int = 30000, **extra) -> Analysis:
    """Paid 40.000 TL on the 5th and 15.000 TL of rent on the 20th every month."""
    rows = [salary(date(2026, m, 5)) for m in range(5, 12)]
    rows += monthly("Ev kirası", 15000, 20, TransactionKind.PURCHASE, range(5, 11), category="Kira")
    return analysis_of([*rows, *extra.pop("rows", [])], movements("cash", total), *extra.pop("lists", []), **extra)


def test_the_picture_runs_from_the_last_salary_to_a_week_after_the_next_and_tells_what_is_left_before_it():
    found = in_hand(with_salary(), TODAY)
    assert (found.start, found.last, found.end) == (date(2026, 11, 5), date(2026, 12, 4), date(2026, 12, 12))
    assert found.came is not None and (found.came.day, found.came.amount) == (date(2026, 11, 5), Decimal(-40000))
    assert found.income is not None and (found.income.day, found.income.expected) == (date(2026, 12, 5), True)
    assert (found.now, found.left, found.left_day) == (Decimal(30000), Decimal(15000), date(2026, 11, 20))
    assert titles(found, expected=True) == [
        (date(2026, 11, 20), "Ev kirası", Decimal(15000)),
        (date(2026, 12, 5), "Örnek İşveren", Decimal(-40000)),
    ]
    assert found.days[0][0] == found.start and found.days[-1][0] == found.end
    assert found.opening == Decimal(-10000) and on(found, found.start) == Decimal(30000)  # the salary joined it
    assert on(found, date(2026, 12, 5)) == Decimal(55000)


def test_what_a_card_will_take_before_the_next_income_is_told_apart_from_what_leaves_the_accounts():
    # Two regular payments by card: one before the next salary, one after it.
    told = [("Örnek Müzik", 100, 18), ("Örnek Dergi", 50, 7)]
    rows = [
        t
        for title, amount, day in told
        for t in monthly(title, amount, day, TransactionKind.PURCHASE, range(5, 11), account="card", category="Kira")
    ]
    found = in_hand(with_salary(rows=rows), TODAY)
    assert [(d.day, d.title, d.amount) for d in found.on_cards] == [(date(2026, 11, 18), "Örnek Müzik", Decimal(100))]
    assert titles(found, expected=True) == titles(in_hand(with_salary(), TODAY), expected=True)


def test_the_days_before_today_come_back_from_todays_balance_row_by_row():
    fuel = tx(date(2026, 11, 10), "Örnek Akaryakıt", 2500, TransactionKind.PURCHASE)
    found = in_hand(with_salary(rows=[fuel]), TODAY)
    assert on(found, date(2026, 11, 10)) == Decimal(30000)
    assert on(found, date(2026, 11, 9)) == Decimal(32500)
    assert titles(found, expected=False) == [
        (date(2026, 11, 5), "Örnek İşveren", Decimal(-40000)),
        (date(2026, 11, 10), "Örnek Akaryakıt", Decimal(2500)),
    ]
    assert next(m.link for m in found.moves if m.title == "Örnek Akaryakıt").id == fuel.fingerprint


def test_without_an_income_that_carries_the_month_the_next_thirty_days_are_looked_at():
    # A small interest every month is an income, but no salary: it carries nothing.
    rows = monthly("Örnek Faiz", -100, 5, TransactionKind.INCOME)
    rows += monthly("Ev kirası", 15000, 20, TransactionKind.PURCHASE, range(5, 11), category="Kira")
    found = in_hand(analysis_of(rows, movements("cash", 30000)), TODAY)
    assert found.income is None and found.came is None
    assert (found.start, found.last, found.end) == (date(2026, 10, 26), date(2026, 12, 15), date(2026, 12, 15))
    assert found.left == Decimal(15000)
    # Money that came once, and much of it, starts the picture without a next one being expected.
    rows.append(tx(date(2026, 11, 12), "Örnek Müşteri", -50000, TransactionKind.INCOME))
    rows.append(tx(date(2026, 10, 14), "Örnek Müşteri", -51000, TransactionKind.INCOME))
    found = in_hand(analysis_of(rows, movements("cash", 80000)), TODAY)
    assert found.income is None and found.came is not None and found.start == date(2026, 11, 12)


def test_foreign_currency_counts_as_money_in_hand_and_the_tl_accounts_can_be_asked_for_alone():
    rates = {"EUR": [(date(2026, 11, 13), Decimal(50))]}
    lists = [movements("euro", 1000, currency="EUR")]
    whole = in_hand(with_salary(5000, lists=lists, rates=rates), TODAY)
    assert (whole.now, whole.other) == (Decimal(55000), Decimal(50000))
    assert whole.left == Decimal(40000)
    # The TL accounts alone run short on the rent's day: how much currency covers it is said beside either.
    alone = in_hand(with_salary(5000, lists=lists, rates=rates), TODAY, Counted.TL)
    assert (alone.now, alone.other, alone.left) == (Decimal(5000), Decimal(0), Decimal(-10000))
    for found in (whole, alone):
        assert found.short is not None and found.short.sale is not None
        assert (found.short.day, found.short.missing) == (date(2026, 11, 20), Decimal(10000))
        assert (found.short.sale.amount, found.short.sale.currency) == (Decimal(200), "EUR")


def test_a_shortfall_no_single_currency_account_covers_names_no_sale():
    lists = [movements("euro", 100, currency="EUR")]
    found = in_hand(with_salary(5000, lists=lists, rates={"EUR": [(date(2026, 11, 13), Decimal(50))]}), TODAY)
    assert found.short is not None and found.short.sale is None
    assert found.left == Decimal(-5000)


def test_money_that_moves_between_the_accounts_counted_changes_nothing():
    day = date(2026, 11, 11)
    out = tx(day, "Örnek Vadeli TL", 7000, TransactionKind.OWN_TRANSFER)
    into = tx(day, "Örnek Vadesiz TL", -7000, TransactionKind.OWN_TRANSFER, "save")
    trade = tx(day, "Döviz alış", 5000, TransactionKind.OWN_TRANSFER, category="Döviz & Altın Alım-Satımı")
    lists = [movements("save", 7000)]
    whole = in_hand(with_salary(rows=[out, into, trade], lists=lists), TODAY)
    assert on(whole, date(2026, 11, 10)) == on(whole, day) == Decimal(37000)
    assert [m.title for m in whole.moves if m.day == day] == []
    # With the TL accounts alone, the currency bought left them.
    alone = in_hand(with_salary(rows=[out, into, trade], lists=lists), TODAY, Counted.TL)
    assert on(alone, date(2026, 11, 10)) - on(alone, day) == Decimal(5000)
    assert [(m.kind, m.title) for m in alone.moves if m.day == day] == [(MoveKind.CURRENCY, "Döviz alış")]


def test_a_card_payment_is_told_by_its_card_and_the_next_one_falls_on_its_expected_due_day():
    paid = [
        tx(
            date(2026, m, 3),
            "TEB Vadesiz",
            6000,
            CARD_PAYMENTS[0],
            description="5555 66** **** 1234 NO.LU KARTA ÖDEME",
        )
        for m in range(5, 12)
    ]
    cut = Statement("card", date(2026, 10, 24), "TRY", "k.pdf", None, Decimal(6000), due_date=date(2026, 11, 3))
    found = in_hand(with_salary(rows=paid, lists=[cut]), TODAY)
    (card,) = [m for m in found.moves if m.kind is MoveKind.CARD and m.expected]
    assert (card.day, card.title, card.amount, card.asked) == (date(2026, 12, 4), CARD.label, Decimal(6000), False)
    assert found.left == Decimal(9000) and found.left_day == date(2026, 12, 4)
    # Paid from two accounts, it is one payment on its day.
    half = [tx(t.date, t.merchant, 1000, t.kind, "save", description=t.description) for t in paid]
    asked = replace(cut, total=Decimal(7000))
    found = in_hand(with_salary(rows=[*paid, *half], lists=[asked, movements("save", 9000)]), TODAY)
    assert [m.amount for m in found.moves if m.kind is MoveKind.CARD and m.expected] == [Decimal(7000)]
    # What was paid past what it asked stays on the card, and the next statement asks as much less.
    found = in_hand(with_salary(rows=[*paid, *half], lists=[cut, movements("save", 9000)]), TODAY)
    assert [m.amount for m in found.moves if m.kind is MoveKind.CARD and m.expected] == [Decimal(6000)]


def test_the_days_the_documents_do_not_reach_yet_are_the_forecasts():
    # The list ends on 3 November and today is the 16th: the salary of the 5th is expected, no document shows it yet.
    rows = [salary(date(2026, m, 5)) for m in range(5, 11)]
    rows.append(tx(date(2026, 11, 2), "Örnek Akaryakıt", 500, TransactionKind.PURCHASE))
    found = in_hand(analysis_of(rows, movements("cash", 1000, cut=date(2026, 11, 3))), TODAY)
    assert found.now == Decimal(1000)  # what the documents tell
    assert found.came is not None and (found.came.day, found.came.expected) == (date(2026, 11, 5), True)
    assert found.start == found.guess_from == date(2026, 11, 5)
    assert on(found, date(2026, 11, 5)) == on(found, TODAY) == on(found, date(2026, 11, 17)) == Decimal(41000)
    # With every payment seen, what a usual day takes is left out of today's money: it is what the documents tell.
    whole = in_hand(with_salary(), TODAY)
    assert whole.guess_from == date(2026, 11, 17) and on(whole, TODAY) == whole.now == Decimal(30000)


def test_what_is_expected_today_is_still_to_come_whether_the_documents_reach_today_or_not():
    """The rent's day is today: the money for it is in hand until it is paid."""
    today = date(2026, 11, 20)
    paid = [salary(date(2026, m, 5)) for m in range(5, 12)]
    rent = monthly("Ev kirası", 15000, 20, TransactionKind.PURCHASE, range(5, 11), category="Kira")
    listed = in_hand(analysis_of([*paid, *rent], movements("cash", 30000, cut=today)), today)
    unlisted = in_hand(analysis_of([*paid[:-1], *rent], movements("cash", -10000, cut=date(2026, 11, 1))), today)
    for found in (listed, unlisted):
        assert (today, "Ev kirası", Decimal(15000)) in titles(found, expected=True)
        assert (on(found, today), on(found, date(2026, 11, 21))) == (Decimal(30000), Decimal(15000))
        assert (found.left, found.left_day) == (Decimal(15000), date(2026, 11, 21))


def test_on_the_day_before_an_income_what_today_asks_for_is_taken_off_too():
    # The salary comes tomorrow: today is the last day the money has to last, and the rent is today's.
    today = date(2026, 12, 4)
    paid = [salary(date(2026, m, 5)) for m in range(5, 12)]
    rent = monthly("Ev kirası", 15000, 4, TransactionKind.PURCHASE, range(5, 12), category="Kira")
    found = in_hand(analysis_of([*paid, *rent], movements("cash", 30000, cut=date(2026, 12, 3))), today)
    assert (found.last, on(found, today)) == (today, Decimal(30000))
    assert (found.left, found.left_day) == (Decimal(15000), today)


def test_the_least_there_is_may_be_tonight_before_a_small_income_of_tomorrow():
    # The rent is today's, 3.000 TL comes tomorrow and the salary on the 5th: tonight there is the least.
    today = date(2026, 11, 20)
    rows = [salary(date(2026, m, 5)) for m in range(5, 12)]
    rows += monthly("Ev kirası", 15000, 20, TransactionKind.PURCHASE, range(5, 11), category="Kira")
    rows += monthly("Garaj kiracısı", -3000, 21, TransactionKind.INCOME, range(5, 11), category="Kira geliri")
    found = in_hand(analysis_of(rows, movements("cash", 30000, cut=date(2026, 11, 19))), today)
    assert found.income is not None and found.income.day == date(2026, 12, 5)
    assert (on(found, today), on(found, date(2026, 11, 21))) == (Decimal(30000), Decimal(18000))
    assert (found.left, found.left_day) == (Decimal(15000), today)


@pytest.mark.parametrize("told_until", [date(2026, 12, 4), date(2026, 12, 5), date(2026, 12, 6)])
def test_on_payday_the_salary_no_document_shows_yet_is_the_next_income(told_until: date):
    """Until v1.3.0's review it was gone on its own day: the money had to last another month, and the page said it did
    not."""
    today = max(told_until, date(2026, 12, 5))
    paid = [salary(date(2026, m, 5)) for m in range(5, 12)]
    found = in_hand(analysis_of(paid, movements("cash", 500, cut=told_until)), today)
    assert found.income is not None and (found.income.day, found.last) == (today, today)
    assert found.income.late == (date(2026, 12, 5) if today > date(2026, 12, 5) else None)
    assert found.came is not None and found.start == found.came.day == date(2026, 11, 5)
    assert (found.left, on(found, today)) == (Decimal(500), Decimal(500))
    assert on(found, date.fromordinal(today.toordinal() + 1)) == Decimal(40500)


OTHER_CARD = Account("other", "Örnek Diğer Kart •5678", "QNB", AccountType.CREDIT_CARD, number="5678")
DUE_CARD = Statement("other", date(2026, 11, 8), "TRY", "k.pdf", None, Decimal(20000), due_date=date(2026, 11, 18))


def test_a_card_nobody_is_seen_paying_is_taken_off_what_is_left():
    everyone = (CASH, SAVE, EURO, CARD, OTHER_CARD)
    found = in_hand(with_salary(lists=[DUE_CARD], accounts=everyone), TODAY)
    (card,) = [m for m in found.moves if m.kind is MoveKind.CARD]
    assert (card.day, card.title, card.amount, card.asked) == (
        date(2026, 11, 18),
        OTHER_CARD.label,
        Decimal(20000),
        True,
    )
    assert (found.left, found.left_day) == (Decimal(-5000), date(2026, 11, 20))  # 30.000 less it and the rent


def test_foreign_currency_alone_pays_what_is_owed_and_a_card_alone_says_nothing_of_the_money():
    rates = {"EUR": [(date(2026, 11, 13), Decimal(50))]}
    currency = analysis_of(
        [], movements("euro", 1000, currency="EUR"), DUE_CARD, accounts=(EURO, OTHER_CARD), rates=rates
    )
    found = in_hand(currency, TODAY)
    assert (found.is_known, found.now, found.left) == (True, Decimal(50000), Decimal(30000))
    assert on(found, date(2026, 11, 17)) == Decimal(50000) and on(found, date(2026, 11, 18)) == Decimal(30000)
    assert in_hand(currency, TODAY, Counted.TL).is_known is False
    # Only a card's statement has come: what is in hand is in no document, and what is left cannot be told.
    card = in_hand(analysis_of([], DUE_CARD, accounts=(OTHER_CARD,)), TODAY)
    assert card.is_known is False and titles(card, expected=True) == [
        (date(2026, 11, 18), OTHER_CARD.label, Decimal(20000))
    ]


def test_what_is_to_be_paid_leads_to_the_bill_the_card_or_the_loan_not_to_the_account_that_pays_it():
    first = Invoice(InvoiceKind.BILL, "ÖRNEK ENERJİ A.Ş.", date(2026, 11, 3), Decimal(700), due=date(2026, 11, 20))
    window = (date(2026, 11, 3), date(2026, 11, 23))
    loan = Account("loan", "Örnek Kredi", "TEB", AccountType.LOAN)
    paid = [tx(date(2026, m, 5), "Örnek Kredi", 900, TransactionKind.LOAN_PRINCIPAL, "loan") for m in range(8, 12)]
    lines = [ReceiptLine(t, f"kredi-{t.date:%m}", EvidenceStatus.NO_STATEMENT, t.amount) for t in paid]
    found = in_hand(
        analysis_of(
            [salary(date(2026, 11, 1)), *paid],
            movements("cash", 60000),
            DUE_CARD,
            accounts=(CASH, OTHER_CARD, loan),
            invoices=[InvoiceMatch("s:1", first, "a.xml", InvoiceStatus.PENDING, window)],
            receipts=lines,
        ),
        TODAY,
    )
    leads = {m.title: (m.account, m.link.screen, m.link.id) for m in found.moves if m.expected and m.amount > 0}
    assert leads["ÖRNEK ENERJİ A.Ş."] == ("cash", Screen.INVOICE, "s:1")
    assert leads[OTHER_CARD.label] == ("cash", Screen.ACCOUNT, OTHER_CARD.id)
    assert leads["Örnek Kredi"] == ("cash", Screen.ACCOUNT, "loan")


def test_a_part_of_a_statement_says_what_the_whole_of_it_is():
    """The user pays 40 % of the card's statements: the picture counts that much, and the question tells the whole."""
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    pays = monthly("Kart ödemesi", 8000, 18, TransactionKind.CARD_PAYMENT, range(7, 11), description=naming)
    cards = []
    for m, total in ((7, 20000), (8, 20000), (9, 20000), (10, 20000), (11, 25000)):
        onto = tx(date(2026, m - 1, 18), "Ödeme", -8000, TransactionKind.CARD_PAYMENT, "card")
        cards.append(
            Statement(
                "card",
                date(2026, m, 8),
                "TRY",
                "k.pdf",
                None,
                Decimal(total),
                due_date=date(2026, m, 18),
                minimum_payment=Decimal(9000) if m == 11 else None,
                transactions=[onto] if m > 7 else [],
            )
        )
    found = in_hand(with_salary(60000, rows=pays, lists=cards), TODAY)
    (due,) = [m for m in found.moves if m.kind is MoveKind.CARD and m.asked]
    assert (due.amount, due.minimum, due.whole) == (Decimal(10000), Decimal(9000), Decimal(25000))


def test_money_a_document_shows_twice_is_counted_once():
    """The euros of the list of 31 October were sold on 10 November, which no document tells; the notice of a payment
    that day tells they were: the current account held only 1.000 TL."""
    paid = tx(date(2026, 11, 10), "Örnek Alıcı", 40000, TransactionKind.P2P_TRANSFER, provisional=True)
    a = analysis_of(
        [paid],
        movements("cash", 1000, cut=date(2026, 10, 31)),
        movements("euro", 1000, cut=date(2026, 10, 31), currency="EUR"),
        rates={"EUR": [(date(2026, 11, 13), Decimal(50))]},
        receipts=[ReceiptLine(paid, "dekont-1", EvidenceStatus.PROVISIONAL, Decimal(40000))],
    )
    found = in_hand(a, TODAY)
    assert (found.now, found.other) == (Decimal(11000), Decimal(50000))  # as the net worth: 50.000 less the 39.000
    assert on(found, date(2026, 11, 9)) == Decimal(51000)  # before the payment
    assert UNTOLD_NOTE in found.notes
    alone = in_hand(a, TODAY, Counted.TL)  # the current account alone is empty, whatever the euro account shows
    assert alone.now == Decimal(0) and UNTOLD_NOTE not in alone.notes


def test_a_transfer_only_the_receiving_account_shows_is_no_money_that_came_in():
    """The deposit's list ends before 50.000 TL left it; the current account's names only itself. The deposit's balance
    has it taken off (analysis.drawn), so it neither joins the picture nor lowers the days before."""
    moved = tx(
        date(2026, 11, 10),
        "",
        -50000,
        TransactionKind.OWN_TRANSFER,
        description="111222333 no.lu hesaba gönderilmiştir",
    )
    lists = [movements("save", 60000, cut=date(2026, 10, 31))]
    found = in_hand(with_salary(80000, rows=[moved], lists=lists), TODAY)
    assert found.now == Decimal(90000)
    assert on(found, date(2026, 11, 9)) == on(found, date(2026, 11, 10)) == Decimal(90000)
    assert [m.title for m in found.moves if m.day == date(2026, 11, 10)] == []


def test_a_salary_in_foreign_currency_is_on_its_way_until_its_own_list_shows_it():
    """The euro account's list comes once a month. On the salary's day the picture had taken the salary off today's
    money, and the day after it was gone."""
    euros = [salary(date(2026, m, 16), 50000, "euro") for m in range(5, 11)]
    lists = [movements("euro", 1000, cut=date(2026, 10, 31), currency="EUR")]
    rates = {"EUR": [(date(2026, 11, 13), Decimal(50))]}

    def seen(today: date) -> InHand:
        return in_hand(analysis_of(euros, movements("cash", 5000, cut=today), *lists, rates=rates), today)

    payday = seen(date(2026, 11, 16))
    assert payday.income is not None and payday.income.day == date(2026, 11, 16)
    assert (on(payday, date(2026, 11, 16)), payday.left) == (Decimal(55000), Decimal(55000))
    after = seen(date(2026, 11, 17))
    assert after.came is not None and (after.came.day, after.came.expected) == (date(2026, 11, 16), True)
    assert after.guess_from == date(2026, 11, 16) and after.now == Decimal(55000)
    assert after.opening == Decimal(55000) and on(after, date(2026, 11, 17)) == after.left == Decimal(105000)


@pytest.fixture(scope="module")
def demo_client(tmp_path_factory) -> TestClient:
    """The demo data folder's service, as on the day its baseline is taken."""
    ws = Workspace.load(demo.build(tmp_path_factory.mktemp("demo")))
    context = Context(ws=ws, token="deneme", ui=tmp_path_factory.mktemp("arayuz"), today=lambda: demo.AS_OF)
    return TestClient(create_app(context), base_url="http://127.0.0.1:8643")


def test_the_api_gives_the_line_with_its_moves_and_agrees_with_the_forecast(demo_client):
    headers = {"Authorization": "Bearer deneme"}
    found = demo_client.get("/api/in-hand", headers=headers).json()
    forecast = demo_client.get("/api/forecast", headers=headers).json()
    last = {p["day"]: p["balance"]["minor"] for p in found["days"]}
    assert found["today"] == demo.AS_OF.isoformat() and found["days"][0]["day"] == found["start"]
    held = sum(o["value"]["minor"] for o in forecast["outside"] if o["value"])
    day = found["end"]
    summed = sum(p["balance"]["minor"] for a in forecast["accounts"] for p in a["days"] if p["day"] == day)
    coming = sum(i["amount"]["minor"] for i in forecast["outside_income"] if i["day"] <= day)
    assert last[day] == summed + held + coming
    assert all(m["amount"]["minor"] >= 0 for m in found["moves"])
    # The demo's lists end on 31 October: what was expected since is told on its days, as an estimate.
    assert found["guess_from"] < found["today"]
    assert all(m["expected"] == (m["day"] >= found["guess_from"]) for m in found["moves"])
    alone = demo_client.get("/api/in-hand", params={"counted": "tl"}, headers=headers).json()
    assert alone["other"]["minor"] == 0 and alone["counted"] == "tl"
    assert demo_client.get("/api/in-hand", params={"counted": "hepsi"}, headers=headers).status_code == 422


def test_the_picture_never_looks_further_than_the_forecast():
    assert use_case.AHEAD <= 60 and use_case.AFTER < 14
