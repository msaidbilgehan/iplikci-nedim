from datetime import date, timedelta
from decimal import Decimal

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from iplikci.analysis import Quiet, _coverage, _link_foreign_currency, _stretches, build, covered_days
from iplikci.app.analysis import document_gaps
from iplikci.categorize import Categorizer
from iplikci.domain.codes import AccountType, TransactionKind
from iplikci.domain.dates import Cut
from iplikci.domain.models import Account, ParseResult, Statement, Transaction
from iplikci.parsers.contract import Document

from conftest import PEOPLE_RULES


def txn(d, desc, amount, kind=TransactionKind.PURCHASE, account="isbank-4321"):
    return Transaction(date=d, description=desc, amount=amount, kind=kind, account=account)


def test_statement_check():
    s = Statement(
        account="a",
        cut_date=date(2024, 10, 7),
        currency="TRY",
        source="x",
        previous=Decimal(100),
        total=Decimal(150),
        transactions=[txn(date(2024, 9, 10), "A", Decimal(70)), txn(date(2024, 9, 11), "ODEME", Decimal(-20))],
    )
    assert s.verified and s.difference == 0
    s.total = Decimal(151)
    assert not s.verified and s.difference == Decimal(-1)


def test_foreign_currency_line_takes_merchant_names():
    usd = Statement(
        account="isbank-4321",
        cut_date=date(2024, 12, 15),
        currency="USD",
        source="usd.pdf",
        previous=0,
        total=Decimal(20),
        transactions=[txn(date(2024, 12, 9), "OPENAI *CHATGPT SUBSCR HTTPSOPENAI.C CA US", Decimal(20))],
    )
    line = txn(date(2024, 12, 15), "15/12/2024 EKSTRENIZDEKI USD/EUR BORCUNUZUN TL", Decimal(700))
    tl = Statement(
        account="isbank-4321",
        cut_date=date(2025, 1, 15),
        currency="TRY",
        source="tl.pdf",
        previous=0,
        total=Decimal(700),
        transactions=[line],
    )
    _link_foreign_currency([tl, usd])
    assert line.description.startswith("Yurt dışı harcama: OPENAI *CHATGPT")
    assert line.original == "20,00 USD"
    assert line.amount == Decimal(700)  # the TL amount the bank charged stays the expense


def _statements(*balances):
    """Card statements cut on the 7th of Feb, Mar and May 2024 with (previous, total) balances."""
    cuts = (date(2024, 2, 7), date(2024, 3, 7), date(2024, 5, 7))
    return [
        Statement(account="a", cut_date=d, currency="TRY", source="", previous=p, total=t)
        for d, (p, t) in zip(cuts, balances)
    ]


def test_coverage_marks_missing_months():
    cov = _coverage(covered_days(_statements((0, 100), (100, 250), (900, 1000))))["a"]  # April's statement is missing
    assert cov["2024-02"] == 1.0  # 8 Jan – 7 Feb and 8 Feb – 7 Mar cover February
    assert 0 < cov["2024-04"] < 1  # 8 Apr – 7 May only
    assert cov["2024-01"] < 1


def test_the_covered_days_break_where_a_statement_is_missing():
    days = covered_days(_statements((0, 100), (100, 250), (900, 1000)))
    assert _stretches(days)["a"] == [(date(2024, 1, 8), date(2024, 3, 7)), (date(2024, 4, 8), date(2024, 5, 7))]


def test_coverage_bridges_months_without_activity():
    # May starts from March's closing balance: the bank skipped April because nothing happened.
    cov = _coverage(covered_days(_statements((0, 100), (100, 250), (250, 300))))["a"]
    assert cov["2024-04"] == 1.0


# --- movement lists of one account that cover the same days ------------------------------------------------------

LIST_ACCOUNT = Account("teb-111", "TEB Vadesiz TL 111", "TEB", AccountType.CURRENT, number="111")


@pytest.fixture(scope="module")
def categorizer(tmp_path_factory):
    rules = tmp_path_factory.mktemp("kurallar") / "kategoriler.yaml"
    rules.write_text(PEOPLE_RULES, encoding="utf-8")
    return Categorizer(rules)


def spent(d: date, minor: int) -> Transaction:
    """A card spending on a list: no transfer to resolve, so the row reaches the ledger as it was read."""
    return Transaction(d, f"POS ALISVERIS {minor}", Decimal(-minor) / 100, TransactionKind.PURCHASE, LIST_ACCOUNT.id)


def movement_list(start: date, end: date, *rows: Transaction) -> ParseResult:
    s = Statement(
        LIST_ACCOUNT.id,
        end,
        "TRY",
        "hareketler.xls",
        Decimal(5000),
        Decimal(5000) + sum((r.amount for r in rows), Decimal(0)),
        list(rows),
        start=start,
        checks_ok=1,
        checks_total=1,
    )
    return ParseResult("liste", accounts=[LIST_ACCOUNT], statements=[s])


def ledger(categorizer, *lists: ParseResult):
    docs = [(Document(f"{i}.xls", "test", b"", f"sha{i}"), r, None) for i, r in enumerate(lists)]
    return build(docs, categorizer, {"ad_soyad": "ÖRNEK İSİM"})


def counted(ds) -> list[tuple[date, Decimal]]:
    return sorted((t.date, t.amount) for t in ds.transactions if t.account == LIST_ACCOUNT.id)


def test_a_day_two_lists_cover_counts_its_rows_once_from_the_list_with_more_of_them(categorizer):
    # May's list was taken on 31 May at noon and lacks the day's later spending; June's starts on 31 May.
    may = movement_list(
        date(2026, 5, 1), date(2026, 5, 31), spent(date(2026, 5, 10), 100), spent(date(2026, 5, 31), 200)
    )
    june = movement_list(
        date(2026, 5, 31),
        date(2026, 6, 30),
        spent(date(2026, 5, 31), 200),
        spent(date(2026, 5, 31), 300),
        spent(date(2026, 6, 5), 400),
    )
    assert counted(ledger(categorizer, may, june)) == [
        (date(2026, 5, 10), Decimal(-1)),
        (date(2026, 5, 31), Decimal(-3)),
        (date(2026, 5, 31), Decimal(-2)),
        (date(2026, 6, 5), Decimal(-4)),
    ]


def test_the_list_reaching_further_gives_a_day_both_show_alike(categorizer):
    first = movement_list(date(2026, 1, 1), date(2026, 6, 30), spent(date(2026, 3, 3), 500))
    later = movement_list(date(2026, 3, 1), date(2026, 10, 31), spent(date(2026, 3, 3), 500))
    ds = ledger(categorizer, first, later)
    rows = [t for t in ds.transactions if t.account == LIST_ACCOUNT.id]
    assert [(t.date, t.document) for t in rows] == [(date(2026, 3, 3), "sha1")]


def fast(d: date, lira: int, who: str = "") -> Transaction:
    """A FAST on a list: one export tells whom it went to and what for, another prints the payment's type alone."""
    text = f"FAST Anlık Ödeme: kira ({who} hesabına giden FAST ödemesi)" if who else "FAST Anlık Ödeme"
    return Transaction(d, text, Decimal(lira), TransactionKind.TRANSFER_CANDIDATE, LIST_ACCOUNT.id, counterparty=who)


def test_the_list_that_names_the_other_side_gives_a_day_both_show(categorizer):
    # The later list reaches further but leaves the names out: taking its rows would lose whom the money went to, the
    # category that follows from it, and the notes the user put on the row (its text makes the fingerprint).
    told = movement_list(date(2026, 1, 1), date(2026, 3, 31), fast(date(2026, 3, 3), 500, "VELİ ÖRNEKSOY"))
    short = movement_list(date(2026, 3, 1), date(2026, 6, 30), fast(date(2026, 3, 3), 500), fast(date(2026, 4, 4), 90))
    for lists in ((told, short), (short, told)):
        rows = sorted((t.date, t.counterparty) for t in ledger(categorizer, *lists).transactions)
        assert rows == [(date(2026, 3, 3), "VELİ ÖRNEKSOY"), (date(2026, 4, 4), "")]


def test_of_two_files_of_the_same_days_the_one_that_names_the_other_side_counts(categorizer):
    # An account's list and its passbook, asked for on the same day: the names stay, whichever comes first.
    days = (date(2026, 3, 1), date(2026, 5, 31))
    told = movement_list(*days, fast(date(2026, 3, 3), 500, "VELİ ÖRNEKSOY"))
    short = movement_list(*days, fast(date(2026, 3, 3), 500))
    for lists in ((told, short), (short, told)):
        [t] = ledger(categorizer, *lists).transactions
        assert t.counterparty == "VELİ ÖRNEKSOY"


def test_a_day_with_more_rows_counts_before_one_with_more_names(categorizer):
    told = movement_list(date(2026, 3, 1), date(2026, 3, 3), fast(date(2026, 3, 3), 500, "VELİ ÖRNEKSOY"))
    whole = movement_list(date(2026, 3, 1), date(2026, 3, 31), fast(date(2026, 3, 3), 500), fast(date(2026, 3, 3), 90))
    assert counted(ledger(categorizer, told, whole)) == [
        (date(2026, 3, 3), Decimal(90)),
        (date(2026, 3, 3), Decimal(500)),
    ]


def test_the_choice_never_depends_on_the_order_the_lists_came_in(categorizer):
    # Two lists ending on the same day, both showing the day's one row: the first by document gives it, in any order.
    a = movement_list(date(2026, 1, 1), date(2026, 1, 31), spent(date(2026, 1, 9), 700))
    b = movement_list(date(2026, 1, 5), date(2026, 1, 31), spent(date(2026, 1, 9), 700))
    for arrived in ([("shaA", a), ("shaB", b)], [("shaB", b), ("shaA", a)]):
        docs = [(Document(f"{sha}.xls", "test", b"", sha), r, None) for sha, r in arrived]
        ds = build(docs, categorizer, {"ad_soyad": "ÖRNEK İSİM"})
        assert [t.document for t in ds.transactions if t.account == LIST_ACCOUNT.id] == ["shaA"]


def test_each_list_keeps_its_own_rows_and_checks(categorizer):
    may = movement_list(date(2026, 5, 1), date(2026, 5, 31), spent(date(2026, 5, 31), 200))
    june = movement_list(date(2026, 5, 31), date(2026, 6, 30), spent(date(2026, 5, 31), 200))
    ds = ledger(categorizer, may, june)
    assert [len(s.transactions) for s in ds.statements] == [1, 1]
    assert all(s.verified for s in ds.statements)


def test_a_row_keeps_its_fingerprint_whichever_list_brings_it(categorizer):
    alone = movement_list(date(2026, 5, 1), date(2026, 5, 31), spent(date(2026, 5, 31), 200))
    before = {t.fingerprint for t in ledger(categorizer, alone).transactions}
    may = movement_list(date(2026, 5, 1), date(2026, 5, 31), spent(date(2026, 5, 31), 200))
    june = movement_list(
        date(2026, 5, 31), date(2026, 6, 30), spent(date(2026, 5, 31), 200), spent(date(2026, 6, 2), 50)
    )
    after = {t.fingerprint for t in ledger(categorizer, may, june).transactions if t.date == date(2026, 5, 31)}
    assert after == before


def test_rows_alike_within_one_list_are_never_merged(categorizer):
    # Two coffees of the same price on one day are two rows; the other list, taken in between, shows one.
    both = movement_list(date(2026, 4, 1), date(2026, 4, 30), spent(date(2026, 4, 7), 90), spent(date(2026, 4, 7), 90))
    one = movement_list(date(2026, 4, 7), date(2026, 5, 31), spent(date(2026, 4, 7), 90))
    assert counted(ledger(categorizer, both, one)) == [(date(2026, 4, 7), Decimal("-0.9"))] * 2


@settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(
    days=st.lists(st.lists(st.integers(1, 999), max_size=3), min_size=30, max_size=30),
    ranges=st.lists(st.tuples(st.integers(0, 29), st.integers(0, 29)), min_size=1, max_size=4),
)
def test_lists_over_any_dates_count_every_day_s_rows_once(categorizer, days, ranges):
    """Lists that show every row of the days they cover, over any ranges: the ledger holds each covered day's rows
    exactly once."""
    first = date(2026, 3, 1)
    truth = {
        first + timedelta(days=n): [spent(first + timedelta(days=n), m) for m in minors]
        for n, minors in enumerate(days)
    }
    lists = []
    covered: set[date] = set()
    for a, b in ranges:
        start, end = first + timedelta(days=min(a, b)), first + timedelta(days=max(a, b))
        span = [start + timedelta(days=n) for n in range((end - start).days + 1)]
        covered.update(span)
        lists.append(movement_list(start, end, *[spent(t.date, -int(t.amount * 100)) for d in span for t in truth[d]]))
    expected = sorted((t.date, t.amount) for d in covered for t in truth[d])
    assert counted(ledger(categorizer, *lists)) == expected


# --- a card's installment cash advance -------------------------------------------------------------------------------

CARD = Account("garanti-1234", "Garanti Bonus •1234", "Garanti BBVA", AccountType.CREDIT_CARD, number="1234")


def advance_installment(d: date, n: int, amount: str) -> Transaction:
    """An installment as a Garanti card statement prints it: no interest of its own."""
    return Transaction(
        d, "Alo Taksitli Nakit Avans", Decimal(amount), TransactionKind.CASH_ADVANCE, CARD.id, installment=f"{n}/3"
    )


def card_statement(cut: date, *rows: Transaction) -> ParseResult:
    total = sum((r.amount for r in rows), Decimal(0))
    s = Statement(CARD.id, cut, "TRY", "ekstre.pdf", Decimal(0), total, list(rows), checks_ok=1, checks_total=1)
    return ParseResult("kart", accounts=[CARD], statements=[s])


def advance_ledger(categorizer, *, lent: bool = True):
    paid_in = Transaction(
        date(2026, 7, 10),
        "4000 **** ****1234 CC-03 Taksitli Nakit Avans İşlemi",
        Decimal(-2000),
        TransactionKind.TRANSFER_CANDIDATE,
        LIST_ACCOUNT.id,
    )
    cards = [
        card_statement(date(2026, 7, 25), advance_installment(date(2026, 7, 10), 1, "740.00")),
        card_statement(date(2026, 8, 25), advance_installment(date(2026, 8, 11), 2, "740.00")),  # a day later
        card_statement(date(2026, 9, 25), advance_installment(date(2026, 9, 10), 3, "740.00")),
    ]
    rows = (paid_in,) if lent else ()
    return ledger(categorizer, movement_list(date(2026, 7, 1), date(2026, 9, 30), *rows), *cards)


def test_an_installment_cash_advance_repays_the_money_lent_and_the_rest_is_its_cost(categorizer):
    # 2.000 TL came into the account; three installments of 740 TL repay it: 220 TL is its cost.
    ds = advance_ledger(categorizer)
    on_card = [(t.date, t.kind, t.amount) for t in ds.transactions if t.account == CARD.id]
    principal, cost = TransactionKind.LOAN_PRINCIPAL, TransactionKind.INTEREST_FEE
    assert on_card == [
        (date(2026, 7, 10), principal, Decimal("666.67")),
        (date(2026, 7, 10), cost, Decimal("73.33")),
        (date(2026, 8, 11), principal, Decimal("666.67")),
        (date(2026, 8, 11), cost, Decimal("73.33")),
        (date(2026, 9, 10), principal, Decimal("666.66")),  # the last repays what rounding left
        (date(2026, 9, 10), cost, Decimal("73.34")),
    ]
    assert sum(t.amount for t in ds.transactions if t.kind is cost) == Decimal("220.00")
    fees = {t.category for t in ds.transactions if t.kind is cost}
    assert fees == {"Kredi Kartı Faizi"}
    # Each part keeps the row's place in its statement and a fingerprint of its own; the statement still adds up.
    parts = [t for t in ds.transactions if t.account == CARD.id]
    assert len({t.fingerprint for t in parts}) == 6
    september = next(s for s in ds.statements if s.account == CARD.id and s.cut_date == date(2026, 9, 25))
    assert sum(t.amount for t in september.transactions) == Decimal("740.00")


def test_without_the_money_it_lent_an_installment_stays_a_cash_advance(categorizer):
    ds = advance_ledger(categorizer, lent=False)
    on_card = [(t.kind, t.amount) for t in ds.transactions if t.account == CARD.id]
    assert on_card == [(TransactionKind.CASH_ADVANCE, Decimal("740.00"))] * 3


# --- a quiet card: a period without spending or debt needs no statement -----------------------------------------------

QUIET_CARD = Account("qnb-5678", "QNB Mastercard •5678", "QNB", AccountType.CREDIT_CARD, number="5678")
PAID_ON = date(2026, 9, 19)  # the day the card's last debt was paid


def quiet_statement(
    cut: date, *rows: Transaction, previous: Decimal = Decimal(0), next_cut: date | None = None
) -> ParseResult:
    total = previous + sum((r.amount for r in rows), Decimal(0))
    s = Statement(QUIET_CARD.id, cut, "TRY", f"ekstre-{cut}.pdf", previous, total, list(rows), next_cut=next_cut)
    return ParseResult("kart", accounts=[QUIET_CARD], statements=[s])


def on_card(d: date, desc: str, amount: str, kind: TransactionKind = TransactionKind.PURCHASE, **more) -> Transaction:
    return Transaction(d, desc, Decimal(amount), kind, QUIET_CARD.id, **more)


def paid_off(*more: Transaction, paid: str = "-300") -> list[ParseResult]:
    """A card used in September whose debt was paid on the 19th: its statement of 18 October owes nothing and prints 18
    November for the next cut."""
    return [
        quiet_statement(date(2026, 9, 18), on_card(date(2026, 9, 2), "ORNEK MARKET", "300")),
        quiet_statement(
            date(2026, 10, 18),
            on_card(PAID_ON, "ODEME TESEKKUR EDERIZ", paid, TransactionKind.CARD_PAYMENT),
            *more,
            previous=Decimal(300),
            next_cut=date(2026, 11, 18),
        ),
    ]


def reaching(end: date, *rows: Transaction) -> ParseResult:
    """An account's movement list through end: how far the documents reach."""
    return movement_list(date(2026, 9, 1), end, *rows)


def test_a_card_owing_nothing_on_which_nothing_moved_since_skips_the_statement_whose_cut_the_documents_passed(
    categorizer,
):
    # On the 24th the documents are six days past the cut of 18 November: a statement printed then would have come.
    ds = ledger(categorizer, *paid_off(), reaching(date(2026, 11, 24)))
    assert ds.quiet == {QUIET_CARD.id: Quiet(QUIET_CARD.id, date(2026, 10, 18), (Cut(date(2026, 11, 18), True),))}
    assert ds.quiet[QUIET_CARD.id].days == (date(2026, 10, 19), date(2026, 11, 18))
    assert ds.coverage[QUIET_CARD.id]["2026-10"] == 1.0 and ds.coverage[QUIET_CARD.id]["2026-11"] == 0.6


def test_a_quiet_cards_statement_is_skipped_only_once_its_cut_is_more_than_the_late_days_behind(categorizer):
    assert ledger(categorizer, *paid_off(), reaching(date(2026, 11, 23))).quiet == {}  # five days: it may still come
    assert ledger(categorizer, *paid_off(), reaching(date(2026, 11, 24))).quiet != {}


def test_the_quiet_days_run_to_the_last_cut_the_documents_passed_each_reckoned_a_month_on(categorizer):
    ds = ledger(categorizer, *paid_off(), reaching(date(2027, 1, 25)))
    assert ds.quiet[QUIET_CARD.id].skipped == (
        Cut(date(2026, 11, 18), True),
        Cut(date(2026, 12, 18), False),
        Cut(date(2027, 1, 18), False),
    )
    assert ds.coverage[QUIET_CARD.id]["2026-12"] == 1.0


def test_a_statement_in_credit_owes_nothing_too(categorizer):
    # A statement that closed at a credit leaves nothing to pay either: no statement follows while nothing moves.
    ds = ledger(categorizer, *paid_off(paid="-400"), reaching(date(2026, 11, 24)))
    assert QUIET_CARD.id in ds.quiet


@pytest.mark.parametrize(
    "case",
    ["a payment to the card", "a receipt of a purchase on it", "a debt left", "an installment to come", "closed"],
)
def test_a_card_is_not_quiet_while_anything_moved_on_it_it_owes_anything_or_the_user_closed_it(categorizer, case):
    statements = paid_off()
    extra: list[ParseResult] = []
    rows: list[Transaction] = []
    closed: dict[str, date] = {}
    if case == "a payment to the card":  # money for spending no statement shows yet
        rows.append(
            Transaction(
                date(2026, 11, 5), "KREDI KARTI ODEME 5678", Decimal(150), TransactionKind.CARD_PAYMENT, LIST_ACCOUNT.id
            )
        )
    elif case == "a receipt of a purchase on it":
        purchase = on_card(date(2026, 10, 25), "ORNEK KAFE", "80")
        extra.append(ParseResult("dekont", accounts=[QUIET_CARD], transactions=[purchase], receipt_key="r-1"))
    elif case == "a debt left":
        statements = paid_off(paid="-200")
    elif case == "an installment to come":  # the next statement bills the fourth of twelve
        statements = paid_off(on_card(date(2026, 10, 2), "ORNEK ELEKTRONIK", "250", installment="3/12"), paid="-550")
    else:
        closed[QUIET_CARD.id] = date(2026, 11, 1)
    docs = [*statements, reaching(date(2026, 11, 24), *rows), *extra]
    found = [(Document(f"{i}.pdf", "test", b"", f"sha{i}"), r, None) for i, r in enumerate(docs)]
    ds = build(found, categorizer, {"ad_soyad": "ÖRNEK İSİM"}, closed=closed)
    assert QUIET_CARD.id not in ds.quiet


# --- the cards whose bank does not e-mail their statements --------------------------------------------------------


def mailed_ledger(categorizer, mailed: dict[str, date] | None, *more: ParseResult):
    """The used card's two statements (sha0 cut on 18 September, sha1 on 18 October) and more, with the days the
    e-mails bringing them were sent."""
    used = quiet_statement(date(2026, 10, 18), on_card(date(2026, 10, 2), "ORNEK MARKET", "300"))
    docs = [quiet_statement(date(2026, 9, 18)), used, *more]
    found = [(Document(f"{i}.pdf", "test", b"", f"sha{i}"), r, None) for i, r in enumerate(docs)]
    return build(found, categorizer, {"ad_soyad": "ÖRNEK İSİM"}, mailed=mailed)


@pytest.mark.parametrize(
    "mailed, unmailed",
    [
        ({"sha1": date(2026, 10, 19)}, set()),  # the bank mailed it the day after its cut
        ({"sha1": date(2026, 11, 4)}, {QUIET_CARD.id}),  # weeks later: an e-mail the user asked for
        ({"sha0": date(2026, 9, 19)}, {QUIET_CARD.id}),  # an older one came by e-mail, the newest did not
        ({}, {QUIET_CARD.id}),  # uploaded, imported or sent through Telegram
        (None, set()),  # nothing told of how the documents came: no card is known to come otherwise
    ],
)
def test_a_card_whose_newest_statement_no_e_mail_brought_around_its_cut_is_one_its_bank_does_not_mail(
    categorizer, mailed, unmailed
):
    assert mailed_ledger(categorizer, mailed).unmailed == unmailed


def test_one_copy_of_the_statement_an_e_mail_brought_on_time_is_enough(categorizer):
    # The same statement sent through Telegram too: one of its documents came by e-mail the day after the cut.
    copy = quiet_statement(date(2026, 10, 18), on_card(date(2026, 10, 2), "ORNEK MARKET", "300"))
    assert mailed_ledger(categorizer, {"sha2": date(2026, 10, 20)}, copy).unmailed == set()


def test_a_card_quiet_for_longer_than_the_active_days_is_no_longer_followed(categorizer):
    # As any account whose documents stopped: its quiet days end 180 days after its newest statement's cut.
    ds = ledger(categorizer, *paid_off(), reaching(date(2027, 6, 30)))
    quiet = ds.quiet[QUIET_CARD.id]
    assert (len(quiet.skipped), quiet.until) == (5, date(2027, 3, 18))  # 18 April would be 182 days on


def test_a_quiet_card_is_never_missing_a_document(categorizer):
    # While nothing moves on it a statement would be empty, so none of its is missing however long ago its
    # newest one is; the account whose lists stopped is the one missing one.
    ds = ledger(categorizer, *paid_off(), reaching(date(2026, 11, 24)))
    assert document_gaps(ds, today=date(2026, 12, 20)) == []
    [gap] = document_gaps(ds, today=date(2027, 1, 10))
    assert gap.id != QUIET_CARD.id and gap.last == date(2026, 11, 24)
