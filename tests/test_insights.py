"""Interpretation: regular payments and their status, habits, balances and the findings."""

from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal

import pytest

from iplikci.analysis import PROVISIONAL, Dataset, ReceiptLine, drawn, sent_after, start_of
from iplikci.domain.codes import AccountType, Necessity, SeriesPeriod, TransactionKind
from iplikci.domain.models import Account, Security, Statement, Transaction
from iplikci.insights import (
    card_stands,
    complete_months,
    debt_at,
    find_periodic,
    find_series,
    flow,
    habits,
    holdings,
    interpret,
    large_purchase_threshold,
    listed,
    months_in,
    pct,
    periodic_payments,
    regular_payments,
    sent_after_note,
    since,
    timeline,
)

CARD = Account("card", "Test Kart •1234", "TEB", AccountType.CREDIT_CARD, number="1234")
OTHER_CARD = Account("old", "Eski Kart •9999", "QNB", AccountType.CREDIT_CARD, number="9999")
CASH = Account("cash", "Test Vadesiz TL", "TEB", AccountType.CURRENT, number="111222333")
USD = Account("usd", "Test Dolar", "TEB", AccountType.FX, currency="USD", number="555")
STOCKS = Account("hisse", "Test Yatırım 1-101", "Garanti BBVA", AccountType.BROKERAGE, number="1-101")
TERM = Account("vadeli", "Test Vadeli TL", "İş Bankası", AccountType.DEPOSIT, number="1234-0765432")
REGULAR = {"Dijital Abonelikler", "Elektrik, Su & Doğalgaz", "İnternet & Telefon", "Kira"}


def tx(
    d: date,
    merchant: str,
    amount: Decimal,
    category: str = "Dijital Abonelikler",
    necessity: Necessity | None = Necessity.OPTIONAL,
    kind: TransactionKind = TransactionKind.PURCHASE,
    account: str = "card",
    description: str = "",
    fingerprint: str = "",
) -> Transaction:
    return Transaction(
        date=d,
        description=description or merchant.upper(),
        amount=amount,
        kind=kind,
        account=account,
        merchant=merchant,
        category=category,
        group="",
        necessity=necessity,
        fingerprint=fingerprint,
    )


def monthly(first: date, count: int) -> list[date]:
    out, d = [], first
    for _ in range(count):
        out.append(d)
        d = (d.replace(day=1) + timedelta(days=32)).replace(day=min(first.day, 28))
    return out


def card_statements(first_cut: date, count: int, account: str = "card", total: Decimal = Decimal(0)) -> list[Statement]:
    return [
        Statement(account=account, cut_date=cut, currency="TRY", source="e.pdf", previous=Decimal(0), total=total)
        for cut in monthly(first_cut, count)
    ]


def full_coverage(account: str, first: str, last: str, partial_last: float | None = None) -> dict[str, float]:
    cov, m = {}, first
    while m <= last:
        cov[m] = 1.0
        y, mo = int(m[:4]), int(m[5:])
        m = f"{y + mo // 12}-{mo % 12 + 1:02d}"
    if partial_last is not None:
        cov[last] = partial_last
    return cov


def dataset(
    txns: list[Transaction], statements: list[Statement], coverage: dict | None = None, ended: dict | None = None
) -> Dataset:
    return Dataset(
        accounts={a.id: a for a in (CARD, OTHER_CARD, CASH, USD, STOCKS, TERM)},
        statements=statements,
        transactions=sorted(txns, key=lambda t: t.date),
        documents=[],
        groups=[],
        categories={},
        coverage=coverage or {},
        ended=ended or {},
        regular=REGULAR,
    )


def series_status(ds: Dataset) -> dict[tuple[str, float], str]:
    out, _ = regular_payments(ds, timeline(ds))
    return {(s.merchant, round(s.amount, 2)): s.status for s in out}


# --- regular payments -------------------------------------------------------------------------


def test_subscription_ends_when_the_card_statements_go_on_without_it():
    txns = [tx(d, "Örnek Müzik", Decimal("99.99")) for d in monthly(date(2025, 6, 15), 7)]  # last 15.12.2025
    ds = dataset(txns, card_statements(date(2025, 6, 18), 16))  # statements until 18.09.2026
    assert series_status(ds) == {("Örnek Müzik", Decimal("99.99")): "bitti"}


def test_subscription_runs_on_when_the_statements_stop_before_the_next_charge():
    txns = [tx(d, "Örnek Dergi", Decimal("49.90")) for d in monthly(date(2025, 12, 12), 11)]  # last 12.10.2026
    ds = dataset(txns, card_statements(date(2025, 12, 13), 11))  # last statement cut 13.10.2026
    assert series_status(ds) == {("Örnek Dergi", Decimal("49.9")): "devam"}


def test_listed_as_ended_is_cancelled_and_a_later_charge_is_reported():
    txns = [tx(d, "Örnek Dergi", Decimal("49.90")) for d in monthly(date(2025, 12, 12), 11)]
    statements = card_statements(date(2025, 12, 13), 12)
    assert series_status(dataset(txns, statements, ended={"ORNEK DERGI": "2026-10"})) == {
        ("Örnek Dergi", Decimal("49.9")): "iptal"
    }
    late = txns + [tx(date(2026, 11, 12), "Örnek Dergi", Decimal("49.90"))]
    ds = dataset(late, statements, ended={"ORNEK DERGI": "2026-10"})
    assert series_status(ds) == {("Örnek Dergi", Decimal("49.9")): "iptal_sonrasi"}
    finding = next(f for f in interpret(ds).findings if "iptalden sonra" in f.title)
    assert "12.11.2026" in finding.text


def test_listed_as_ended_with_a_later_month_runs_until_that_months_payment_comes():
    txns = [tx(d, "Örnek Dergi", Decimal("49.90")) for d in monthly(date(2025, 12, 12), 11)]  # last 12.10.2026
    statements = card_statements(date(2025, 12, 13), 11)  # last statement cut 13.10.2026
    # The user gave November as the last payment's month: the November charge is still to come.
    assert series_status(dataset(txns, statements, ended={"ORNEK DERGI": "2026-11"})) == {
        ("Örnek Dergi", Decimal("49.9")): "devam"
    }
    paid = txns + [tx(date(2026, 11, 12), "Örnek Dergi", Decimal("49.90"))]
    ds = dataset(paid, card_statements(date(2025, 12, 13), 12), ended={"ORNEK DERGI": "2026-11"})
    assert series_status(ds) == {("Örnek Dergi", Decimal("49.9")): "iptal"}


def test_a_cancelled_payment_whose_last_month_already_has_its_payment_is_not_expected_again_that_month():
    # Paid on the 1st: the next one is due before the month ends, yet the month's payment was the last.
    txns = [tx(d, "Örnek Dergi", Decimal("49.90")) for d in monthly(date(2026, 1, 1), 10)]  # last 01.10.2026
    ds = dataset(txns, card_statements(date(2026, 1, 2), 10), ended={"ORNEK DERGI": "2026-10"})
    assert series_status(ds) == {("Örnek Dergi", Decimal("49.9")): "iptal"}


def _income_status(ds: Dataset) -> dict[str, str]:
    _, income = regular_payments(ds, timeline(ds))
    return {s.merchant: s.status for s in income}


def test_an_income_the_user_ended_stays_ended_when_money_comes_after_its_last_month():
    salary = [
        tx(d, "Örnek İşveren", Decimal(-40000), "Maaş", None, TransactionKind.INCOME, "cash")
        for d in monthly(date(2026, 3, 3), 8)  # last 03.10.2026
    ]
    lists = full_coverage("cash", "2026-03", "2026-10")
    assert _income_status(dataset(salary, [], {"cash": lists})) == {"Örnek İşveren": "devam"}
    assert _income_status(dataset(salary, [], {"cash": lists}, {"ORNEK ISVEREN": "2026-11"})) == {
        "Örnek İşveren": "devam"  # November's is still to come
    }
    late = salary + [
        tx(date(2026, 11, 3), "Örnek İşveren", Decimal(-40000), "Maaş", None, TransactionKind.INCOME, "cash")
    ]
    # Income after the month the user gave does not make it run again, nor is it a warning as a payment's would be.
    assert _income_status(dataset(late, [], {"cash": lists}, {"ORNEK ISVEREN": "2026-10"})) == {
        "Örnek İşveren": "iptal"
    }


def test_two_subscriptions_with_one_payee_are_told_apart_by_amount():
    premium = [tx(d, "Örnek Video", Decimal("129.99")) for d in monthly(date(2026, 1, 1), 8)]
    membership = [tx(d, "Örnek Video", Decimal(100), account="old") for d in monthly(date(2026, 1, 18), 8)]
    found = find_series(premium + membership, REGULAR)
    assert sorted(round(s.amount, 2) for s in found) == [Decimal(100), Decimal("129.99")]


def test_a_bill_moving_with_the_seasons_is_one_series_but_a_shop_is_none():
    amounts = [1500, 1200, 700, 320, 120, 80, 100, 150, 600]
    gas = [
        tx(d, "Doğalgaz (İGDAŞ)", a, category="Elektrik, Su & Doğalgaz", necessity=Necessity.REQUIRED)
        for d, a in zip(monthly(date(2026, 1, 20), 9), amounts)
    ]
    found = find_series(gas, REGULAR)
    assert len(found) == 1 and len(found[0].payments) == 9
    assert found[0].monthly == 150  # median of the last three: bills move from month to month
    market = [
        tx(d, "Örnek Market", a, category="Market & Gıda", necessity=Necessity.REQUIRED)
        for d, a in zip(monthly(date(2026, 1, 3), 9), amounts)
    ]
    assert find_series(market, REGULAR) == []


def test_an_unchanged_monthly_amount_is_regular_in_any_category():
    gym = [
        tx(d, "Spor Salonu", Decimal(900), category="Diğer Harcamalar", necessity=Necessity.UNKNOWN)
        for d in monthly(date(2026, 1, 5), 5)
    ]
    assert len(find_series(gym, REGULAR)) == 1


def test_old_series_on_an_account_without_statements_is_over():
    loan = [
        tx(d, "QNB ihtiyaç kredisi", Decimal(2500), kind=TransactionKind.LOAN_PRINCIPAL, account="old")
        for d in monthly(date(2024, 1, 15), 5)
    ]
    recent = card_statements(date(2026, 1, 14), 9)
    assert series_status(dataset(loan, recent)) == {("QNB ihtiyaç kredisi", Decimal(2500)): "bitti"}


def test_a_bill_paid_elsewhere_for_a_few_months_goes_on():
    # Paid from an account without documents in May and June: the two payments after the pause are too few
    # to be a series of their own and continue the bill. The same-day card fee keeps it out of the
    # once-a-month path, so the payments are chained by amount.
    bills = [
        (date(2026, 1, 9), Decimal("500.2")),
        (date(2026, 1, 31), Decimal(540)),
        (date(2026, 3, 10), Decimal("654.6")),
        (date(2026, 4, 8), Decimal("654.6")),
        (date(2026, 7, 30), Decimal("657.8")),
        (date(2026, 9, 9), Decimal("657.8")),
    ]
    fees = [(date(2026, 1, 9), Decimal("17.5")), (date(2026, 9, 9), Decimal("23.02"))]
    txns = [
        tx(d, "Türk Telekom", a, category="İnternet & Telefon", necessity=Necessity.REQUIRED) for d, a in bills + fees
    ]
    ds = dataset(txns, card_statements(date(2026, 1, 10), 10))  # statements until 10.10.2026
    assert series_status(ds) == {("Türk Telekom", Decimal("657.8")): "devam"}
    assert not any(f.title == "Görünmeyen faturalar" for f in interpret(ds).findings)


def test_a_once_a_month_bill_goes_on_after_a_pause_but_not_after_a_long_one():
    water = [
        tx(d, "Su (İSKİ)", a, category="Elektrik, Su & Doğalgaz", necessity=Necessity.REQUIRED)
        for d, a in zip(monthly(date(2026, 1, 20), 4), [200, 210, 170, 140])
    ]
    later = [
        tx(d, "Su (İSKİ)", a, category="Elektrik, Su & Doğalgaz", necessity=Necessity.REQUIRED)
        for d, a in zip(monthly(date(2026, 8, 25), 2), [85, 290])
    ]
    (s,) = find_series(water + later, REGULAR)
    assert s.last.date == date(2026, 9, 25) and len(s.payments) == 6
    years_later = [
        tx(d, "Su (İSKİ)", 280, category="Elektrik, Su & Doğalgaz", necessity=Necessity.REQUIRED)
        for d in monthly(date(2027, 1, 25), 2)
    ]
    (s,) = find_series(water + years_later, REGULAR)
    assert s.last.date == date(2026, 4, 20)


def test_price_change_needs_the_new_price_to_hold():
    rent = [
        tx(d, "Ev kirası", a, category="Kira", necessity=Necessity.REQUIRED, account="cash")
        for d, a in zip(monthly(date(2026, 1, 5), 10), [15000] * 6 + [16400] * 4)
    ]
    (s,) = find_series(rent, REGULAR)
    old, new, when = s.price_change()
    assert (old, new, when) == (15000, 16400, date(2026, 7, 5))
    s.payments = s.payments[:7]  # one payment at the new price is not a new price yet
    assert s.price_change() is None


def billed(d: date, merchant: str, amount: Decimal | int | str, original: str) -> Transaction:
    """A card payment made in a foreign currency: its TL amount, and the foreign one the statement prints beside it."""
    return replace(tx(d, merchant, Decimal(amount)), original=original)


def test_a_plan_billed_in_dollars_is_no_price_rise_as_the_dollar_climbs():
    # 4 USD each month; the TL amount climbs with the rate, by 12% over the last two months.
    lira = ["120.40", "121.10", "122.00", "135.50", "136.20"]
    plan = [billed(d, "Örnek Kod", a, "4,00 USD") for d, a in zip(monthly(date(2026, 5, 9), 5), lira, strict=True)]
    (s,) = find_series(plan, REGULAR)
    assert s.price_change() is None


def test_a_plan_billed_in_dollars_rises_when_its_dollar_price_does_and_says_it_in_tl():
    lira = ["120.40", "121.10", "122.00", "152.50", "153.10"]
    dollars = ["4,00 USD"] * 3 + ["5,00 USD"] * 2
    plan = [billed(d, "Örnek Kod", a, o) for d, a, o in zip(monthly(date(2026, 5, 9), 5), lira, dollars, strict=True)]
    (s,) = find_series(plan, REGULAR)
    assert s.price_change() == (Decimal("121.10"), Decimal("153.10"), date(2026, 8, 9))


def test_another_charge_of_a_payee_is_no_price_rise_while_the_plan_goes_on_at_its_old_price():
    # A plan billed on the 26th each month. One month the payee also charges twice its price on the 23rd and the 24th
    # (a second plan, a top-up), and the plan comes on the 26th at its old price: the plan has not risen.
    plan = [billed(d, "Örnek Yapay Zekâ", "6000.00", "120,00 USD") for d in monthly(date(2026, 6, 26), 4)]
    extra = [billed(date(2026, 10, day), "Örnek Yapay Zekâ", "12600.00", "240,00 USD") for day in (23, 24)]
    october = billed(date(2026, 10, 26), "Örnek Yapay Zekâ", "6200.00", "120,00 USD")
    (s,) = find_series(plan + extra + [october], REGULAR)
    assert (s.last.date, s.monthly, s.price_change()) == (date(2026, 10, 26), Decimal("6200.00"), None)


def test_a_first_payment_for_part_of_a_month_is_no_old_price():
    # A new plan's first bill covers the days left in its month: the plan's own price after it is no rise.
    amounts = [Decimal("39.00"), Decimal(85), Decimal(85)]
    plan = [tx(d, "Örnek Ofis", a) for d, a in zip(monthly(date(2026, 9, 1), 3), amounts, strict=True)]
    (s,) = find_series(plan, REGULAR)
    assert s.price_change() is None


def test_a_plan_billed_in_dollars_only_lately_is_compared_from_then_on():
    # Paid in TL until July, in dollars from August: the dollar months alone say whether the price held.
    lira = ["99.90", "99.90", "99.90", "135.50", "136.20"]
    dollars = ["", "", "", "4,00 USD", "4,00 USD"]
    plan = [billed(d, "Örnek Kod", a, o) for d, a, o in zip(monthly(date(2026, 5, 9), 5), lira, dollars, strict=True)]
    (s,) = find_series(plan, REGULAR)
    assert s.price_change() is None


def test_only_running_series_and_commitments_that_ended_in_the_window_are_listed():
    window = ["2026-01", "2026-02", "2026-03"]
    ds = dataset([], [])
    shop = find_series(
        [tx(d, "Örnek Kahve", Decimal(180), category="Kafe & Kahve") for d in monthly(date(2025, 12, 5), 4)], REGULAR
    )[0]
    bill = find_series(
        [tx(d, "Su (İSKİ)", Decimal(200), category="Elektrik, Su & Doğalgaz") for d in monthly(date(2025, 11, 20), 4)],
        REGULAR,
    )[0]
    shop.status = bill.status = "bitti"
    assert not listed(shop, ds, window) and listed(bill, ds, window)  # an ended shop says nothing, a bill does
    bill.status = "iptal"
    assert listed(bill, ds, window)
    bill.payments = bill.payments[:1]  # cancelled before the window
    assert not listed(bill, ds, window)
    shop.status = "devam"
    assert listed(shop, ds, window)


# --- periodic payments ------------------------------------------------------------------------


def periodic_status(ds: Dataset) -> dict[str, tuple[SeriesPeriod, str]]:
    tl_ = timeline(ds)
    monthly_series, _ = regular_payments(ds, tl_)
    return {s.merchant: (s.period, s.status) for s in periodic_payments(ds, tl_, monthly_series)}


def test_a_yearly_payment_is_a_periodic_series_with_its_price_change_and_next_day():
    insurance = [
        tx(d, "Örnek Sigorta", a, category="Sigorta", necessity=Necessity.REQUIRED)
        for d, a in ((date(2024, 3, 10), 4000), (date(2025, 3, 12), 4400), (date(2026, 3, 9), 5200))
    ]
    ds = dataset(insurance, card_statements(date(2024, 3, 15), 32))  # statements until 15.10.2026
    tl_ = timeline(ds)
    (s,) = periodic_payments(ds, tl_, regular_payments(ds, tl_)[0])
    assert (s.period, s.status, s.per_period) == (SeriesPeriod.YEAR, "devam", Decimal(5200))
    assert s.expected == date(2026, 3, 9) + timedelta(days=364)  # the median of 367 and 362 days
    assert s.price_change() == (Decimal(4400), Decimal(5200), date(2026, 3, 9))


@pytest.mark.parametrize(
    ("dollars", "changed"), [(("100,00 USD", "100,00 USD"), False), (("100,00 USD", "120,00 USD"), True)]
)
def test_a_yearly_payment_billed_in_dollars_is_compared_in_dollars(dollars, changed):
    licence = [billed(date(2025, 3, 10), "Örnek Lisans", 3300, dollars[0])]
    licence.append(billed(date(2026, 3, 9), "Örnek Lisans", 3900 if not changed else 4700, dollars[1]))
    ds = dataset(licence, card_statements(date(2025, 3, 15), 20))
    tl_ = timeline(ds)
    (s,) = periodic_payments(ds, tl_, regular_payments(ds, tl_)[0])
    expected = (Decimal(3300), Decimal(4700), date(2026, 3, 9)) if changed else None
    assert s.price_change() == expected


def test_a_half_yearly_tax_is_periodic_too():
    tax = [
        tx(d, "Motorlu Taşıtlar Vergisi", Decimal(3000), category="Vergi & Harç", necessity=Necessity.REQUIRED)
        for d in (date(2025, 7, 20), date(2026, 1, 15), date(2026, 7, 21))
    ]
    ds = dataset(tax, card_statements(date(2025, 7, 25), 15))
    assert periodic_status(ds) == {"Motorlu Taşıtlar Vergisi": (SeriesPeriod.HALF_YEAR, "devam")}


def test_a_commitments_amount_is_free_but_elsewhere_it_stays_within_half():
    def yearly(category: str) -> list[Transaction]:
        return [
            tx(date(2025, 1, 20), "Örnek Bulut", Decimal(500), category=category),
            tx(date(2026, 1, 22), "Örnek Bulut", Decimal(1200), category=category),  # more than doubled
        ]

    assert [s.period for s in find_periodic(yearly("Dijital Abonelikler"), REGULAR)] == [SeriesPeriod.YEAR]
    assert find_periodic(yearly("Diğer Harcamalar"), REGULAR) == []


def test_payments_a_period_apart_with_similar_ones_between_are_a_shop_not_a_periodic_payment():
    visits = [
        tx(d, "Örnek Restoran", a, category="Restoran & Yemek")
        for d, a in ((date(2026, 1, 10), 900), (date(2026, 3, 15), 950), (date(2026, 7, 12), 1000))
    ]
    assert find_periodic(visits, REGULAR) == []
    # A payment at another amount in between is another purchase: the yearly one stays a series.
    app = [
        tx(date(2024, 1, 30), "Örnek Uygulama", Decimal(950), category="Diğer Harcamalar"),
        tx(date(2025, 2, 1), "Örnek Uygulama", Decimal(1000), category="Diğer Harcamalar"),
        tx(date(2025, 6, 9), "Örnek Uygulama", Decimal(30), category="Diğer Harcamalar"),
        tx(date(2026, 2, 3), "Örnek Uygulama", Decimal(1100), category="Diğer Harcamalar"),
    ]
    (s,) = find_periodic(app, REGULAR)
    assert [t.amount for t in s.payments] == [Decimal(950), Decimal(1000), Decimal(1100)]


def test_outside_commitment_categories_two_payments_a_period_apart_are_no_series_until_a_third_comes():
    # Two donations half a year apart, at amounts within half of each other, may be two donations: the period has
    # to come back once more. The same two payments in a commitment category are its periodic payment.
    donations = [
        tx(date(2026, 4, 14), "Örnek Dernek", Decimal(2400), category="Bağış"),
        tx(date(2026, 10, 1), "Örnek Dernek", Decimal(1900), category="Bağış"),
    ]
    assert find_periodic(donations, REGULAR) == []
    third = tx(date(2027, 3, 25), "Örnek Dernek", Decimal(2000), category="Bağış")
    (s,) = find_periodic([*donations, third], REGULAR)
    assert (s.period, len(s.payments)) == (SeriesPeriod.HALF_YEAR, 3)
    bills = [replace(t, category="Dijital Abonelikler") for t in donations]
    assert [s.period for s in find_periodic(bills, REGULAR)] == [SeriesPeriod.HALF_YEAR]


@pytest.mark.parametrize("gap", [120, 208, 250, 420])
def test_payments_outside_both_periods_are_no_series(gap):
    payments = [
        tx(date(2025, 2, 14), "Örnek Site Yönetimi", Decimal(1250), category="Kira"),
        tx(date(2025, 2, 14) + timedelta(days=gap), "Örnek Site Yönetimi", Decimal(1250), category="Kira"),
    ]
    assert find_periodic(payments, REGULAR) == []


def test_a_periodic_payment_may_come_as_late_as_its_period_allows_before_it_ends():
    fee = [
        tx(d, "Örnek Dernek", Decimal(1000), category="Diğer Harcamalar")
        for d in (date(2023, 5, 4), date(2024, 5, 5), date(2025, 5, 7))
    ]
    # Expected on 09.05.2026; a yearly payment may still come until 400 days after the last, 11.06.2026.
    waiting = dataset(fee, card_statements(date(2024, 5, 25), 25))  # statements until 25.05.2026
    assert periodic_status(waiting) == {"Örnek Dernek": (SeriesPeriod.YEAR, "devam")}
    over = dataset(fee, card_statements(date(2024, 5, 15), 26))  # statements until 15.06.2026
    assert periodic_status(over) == {"Örnek Dernek": (SeriesPeriod.YEAR, "bitti")}
    cancelled = dataset(fee, card_statements(date(2024, 5, 25), 25), ended={"ORNEK DERNEK": "2025-05"})
    assert periodic_status(cancelled) == {"Örnek Dernek": (SeriesPeriod.YEAR, "iptal")}


def test_monthly_series_keep_their_payments_and_periodic_series_stay_apart():
    music = [tx(d, "Örnek Müzik", Decimal("99.99")) for d in monthly(date(2025, 6, 15), 14)]
    yearly = [
        tx(d, "Örnek Sigorta", Decimal(4000), category="Sigorta", necessity=Necessity.REQUIRED)
        for d in (date(2024, 3, 11), date(2025, 3, 10), date(2026, 3, 12))
    ]
    ins = interpret(dataset(music + yearly, card_statements(date(2025, 3, 15), 20)))
    assert [(s.merchant, len(s.payments)) for s in ins.series] == [("Örnek Müzik", 14)]
    assert [(s.merchant, s.period) for s in ins.periodic] == [("Örnek Sigorta", SeriesPeriod.YEAR)]


# --- habits -----------------------------------------------------------------------------------


def test_habits_are_told_apart_and_only_habits_cost_from_now_on():
    window_cov = {"card": full_coverage("card", "2025-12", "2026-10", partial_last=0.4)}
    statements = card_statements(date(2025, 12, 14), 11)
    txns = []
    for i, d in enumerate(monthly(date(2025, 12, 3), 10)):  # every month, 2 orders of 500
        txns += [
            tx(d, "Getir", Decimal(500), category="Market & Gıda"),
            tx(d + timedelta(days=7), "Getir", Decimal(500), category="Market & Gıda"),
        ]
    txns += [
        tx(d, "Örnek Büfe", Decimal(1000), category="Tekel & Büfe") for d in monthly(date(2026, 5, 18), 5)
    ]  # since May
    txns += [
        tx(date(2026, m, 10), "Hepsiburada", Decimal(1200), category="Online Alışveriş") for m in (1, 4, 8)
    ]  # now and then
    txns += [
        tx(date(2026, 1, 10), "Trendyol", Decimal(300), category="Online Alışveriş"),
        tx(date(2026, 3, 10), "Trendyol", Decimal(300), category="Online Alışveriş"),
    ]  # stopped in March
    txns.append(tx(date(2026, 8, 23), "sahibinden.com", Decimal(45000), category="Online Alışveriş"))  # once
    ds = dataset(txns, statements, coverage=window_cov)
    tl_ = timeline(ds)
    assert tl_.last_complete == "2026-09" and len(tl_.window) == 10
    found = {h.name: h for h in habits(ds, tl_, [])}
    assert (found["Getir"].status, found["Getir"].monthly) == ("duzenli", Decimal(1000))
    assert (found["Örnek Büfe"].status, found["Örnek Büfe"].since) == ("yeni", "2026-05")
    assert found["Örnek Büfe"].pattern.startswith("Mayıs 2026'dan beri")
    assert found["Hepsiburada"].status == "ara_sira"
    assert found["Hepsiburada"].monthly == pytest.approx(3600 / 10)  # spread over the window, not times twelve
    assert (found["Trendyol"].status, found["Trendyol"].monthly) == ("durdu", Decimal(0))
    assert (found["sahibinden.com"].status, found["sahibinden.com"].monthly) == ("tek", Decimal(0))


def test_a_habit_listed_as_ended_stopped():
    statements = card_statements(date(2025, 12, 14), 11)
    txns = [tx(d, "Örnek Büfe", Decimal(1000), category="Tekel & Büfe") for d in monthly(date(2026, 5, 18), 5)]
    ds = dataset(
        txns,
        statements,
        coverage={"card": full_coverage("card", "2025-12", "2026-10", 0.4)},
        ended={"ORNEK BUFE": "2026-09"},
    )
    (h,) = habits(ds, timeline(ds), [])
    assert (h.status, h.monthly) == ("durdu", Decimal(0))


def test_a_single_purchase_is_large_from_5000_tl_or_a_tenth_of_the_average_month_when_that_is_more():
    months = ["2026-01", "2026-02"]
    modest = [tx(date(2026, m, 10), "Örnek Market", Decimal(20000), category="Market & Gıda") for m in (1, 2)]
    assert large_purchase_threshold(dataset(modest, []), months) == Decimal(5000)  # a tenth of 20.000 is less
    lavish = [tx(date(2026, m, 10), "Örnek Market", Decimal(80000), category="Market & Gıda") for m in (1, 2)]
    assert large_purchase_threshold(dataset(lavish, []), months) == Decimal(8000)
    assert large_purchase_threshold(dataset(lavish, []), []) == Decimal(5000)


# --- months, balances and debt ---------------------------------------------------------------


def test_complete_months_skip_a_partial_month_but_not_a_new_account():
    statements = card_statements(date(2026, 1, 14), 10) + [
        Statement(
            account="usd",
            cut_date=date(2026, 10, 31),
            currency="USD",
            source="u.xls",
            previous=Decimal(0),
            total=Decimal(590),
            start=date(2026, 4, 30),
        )
    ]
    coverage = {
        "card": full_coverage("card", "2026-01", "2026-10", 0.45),
        "usd": full_coverage("usd", "2026-04", "2026-10"),
    }
    coverage["usd"]["2026-04"] = 0.03  # opened on 30 April from a zero balance
    ds = dataset([], statements, coverage=coverage)
    months = complete_months(ds)
    assert "2026-04" in months and "2026-09" in months and "2026-10" not in months


def test_holdings_value_foreign_currency_and_subtract_card_payments_after_the_cut():
    statements = [
        Statement(
            account="card",
            cut_date=date(2026, 10, 13),
            currency="TRY",
            source="k.pdf",
            previous=Decimal(50),
            total=Decimal("90000.5"),
        ),
        Statement(
            account="usd",
            cut_date=date(2026, 10, 31),
            currency="USD",
            source="u.xls",
            previous=Decimal(0),
            total=Decimal(500),
            start=date(2026, 4, 30),
            balances={"2026-10": Decimal(500)},
        ),
        Statement(
            account="cash",
            cut_date=date(2026, 10, 31),
            currency="TRY",
            source="v.xls",
            previous=Decimal(0),
            total=Decimal("-21000.75"),
            start=date(2026, 1, 1),
            balances={"2026-09": Decimal(-19000), "2026-10": Decimal("-21000.75")},
        ),
    ]
    paid = [
        tx(
            date(2026, 10, 14),
            "Kart ödemesi",
            Decimal("40000.25"),
            kind=TransactionKind.CARD_PAYMENT,
            account="cash",
            description="123456******1234 no.lu Kredi Kartına Ödenen Tutar",
            fingerprint="ilk",
        ),
        tx(
            date(2026, 10, 17),
            "Kart ödemesi",
            Decimal("50000.25"),
            kind=TransactionKind.CARD_PAYMENT,
            account="cash",
            description="123456******1234 no.lu Kredi Kartına Ödenen Tutar",
            fingerprint="ikinci",
        ),
    ]
    ds = dataset(paid, statements)
    ds.rates = {"USD": [(date(2026, 5, 2), Decimal("46.4")), (date(2026, 7, 1), Decimal("47.18"))]}
    by_kind = {h.kind: h for h in holdings(ds)}
    assert by_kind["kart"].value == pytest.approx(Decimal(0), abs=Decimal("0.01"))
    assert by_kind["doviz"].value == pytest.approx(Decimal(500) * Decimal("47.18"), abs=Decimal("0.01"))
    assert by_kind["kmh"].amount == pytest.approx(Decimal("-21000.75"))
    # Before its first statement a card counts with that statement's opening balance (50).
    assert debt_at(ds, date(2026, 9, 30)) == pytest.approx(Decimal(19000) + Decimal(50))


@pytest.mark.parametrize(
    "total, before, after, debt, credit, ahead",
    [
        # Paid in full, then paid again after the next cut: that payment is for the statement on its way.
        (1000, 1000, 800, 0, 0, 800),
        # What was left of this statement is paid first, the rest is the next one's.
        (1000, 400, 800, 0, 0, 200),
        (1000, 0, 400, 600, 0, 0),
        # More than it asked before the next cut, and a statement closed in credit: the card holds the user's money.
        (1000, 1500, 0, 0, 500, 0),
        (-200, 300, 500, 0, 500, 500),
    ],
)
def test_a_payment_after_the_next_cut_is_for_the_statement_not_in_hand(total, before, after, debt, credit, ahead):
    statement = Statement(
        "card", date(2026, 10, 10), "TRY", "ekim.pdf", None, Decimal(total), next_cut=date(2026, 11, 10)
    )
    paid = [
        tx(day, "Kart ödemesi", Decimal(amount), kind=TransactionKind.CARD_PAYMENT, account="cash", fingerprint=name)
        for day, amount, name in ((date(2026, 11, 10), before, "once"), (date(2026, 11, 11), after, "sonra"))
        if amount
    ]
    ds = dataset(paid, [statement])
    stands = card_stands(ds, statement)
    assert (stands.debt, stands.credit, stands.ahead) == (debt, credit, ahead)
    [held] = [h for h in holdings(ds) if h.kind == "kart"]
    assert held.value == credit - debt


def test_receipts_paying_out_more_than_an_account_holds_leave_it_at_zero_and_never_make_an_overdraft_debt():
    # The list closed at zero; a receipt after it tells 7.500 TL sent on, which the bank paid: the money came in first
    # and no document tells it. No overdraft is in use, so it is no debt: the savings take it off instead.
    statements = [
        Statement(
            account="cash",
            cut_date=date(2026, 10, 31),
            currency="TRY",
            source="v.xls",
            previous=Decimal(0),
            total=Decimal(0),
            start=date(2026, 10, 1),
        ),
        Statement(
            account="usd",
            cut_date=date(2026, 10, 31),
            currency="USD",
            source="u.xls",
            previous=Decimal(500),
            total=Decimal(500),
            start=date(2026, 10, 1),
        ),
    ]
    sent = tx(date(2026, 10, 31), "Giden transfer", Decimal(7500), kind=TransactionKind.OWN_TRANSFER, account="cash")
    sent.provisional = True
    ds = dataset([sent], statements)
    ds.receipts = [ReceiptLine(sent, "cash-20261031", PROVISIONAL, Decimal(7500))]
    ds.rates = {"USD": [(date(2026, 10, 1), Decimal(40))]}
    cash = next(h for h in holdings(ds) if h.label == CASH.label)
    assert (cash.kind, cash.amount, cash.value, cash.untold) == ("nakit", Decimal(0), Decimal(0), Decimal(7500))
    assert "arada belgelerde olmayan en az 7.500 TL girmiş olmalı, bakiye 0 sayıldı" in cash.note
    found = interpret(ds)
    [position] = [f for f in found.findings if f.title == "Birikim ve borç durumu"]
    assert "ek hesap ve kart borcu 0 TL" in position.text
    assert "Test Vadesiz TL belgelerde görünen bakiyesinden 7.500 TL fazla ödedi" in position.text
    assert "iki kez sayılmasın diye birikimden düşüldü" in position.text


def test_holdings_take_the_balance_a_notice_prints_after_the_list():
    # The list ended on 3 November at zero; the salary came in after it, and only the notice of a transfer out on the
    # 9th tells the balance: the ledger's own row would take the account below zero and call the money in untold.
    statements = [
        Statement(
            account="cash",
            cut_date=date(2026, 11, 3),
            currency="TRY",
            source="v.xlsx",
            previous=Decimal(0),
            total=Decimal(0),
            start=date(2026, 10, 3),
        )
    ]
    sent = tx(date(2026, 11, 9), "Giden FAST", Decimal(4500), kind=TransactionKind.OWN_TRANSFER, account="cash")
    sent.balance, sent.provisional = Decimal("84250.37"), True
    ds = dataset([sent], statements)
    ds.receipts = [ReceiptLine(sent, "cash-20261109-1", PROVISIONAL, Decimal(4500))]
    cash = next(h for h in holdings(ds) if h.label == CASH.label)
    assert (cash.kind, cash.amount, cash.value, cash.untold, cash.as_of) == (
        "nakit",
        Decimal("84250.37"),
        Decimal("84250.37"),
        Decimal(0),
        date(2026, 11, 9),
    )
    assert cash.note == "09.11.2026 banka bildiriminde 84.250 TL"


def _listing(account: str, cut: date, total: str) -> Statement:
    return Statement(account, cut, "TRY", "c.pdf", Decimal(0), Decimal(total), start=cut.replace(day=1))


def test_money_into_an_own_teb_account_left_the_only_account_there_that_could_have_paid_it():
    # TEB names only the receiving account on both sides of a transfer between a customer's own accounts. The
    # current account's cüzdan shows 40.050 TL and 5.000 TL coming in on the 24th; the deposit's ends on the 20th with
    # 40.000 TL, which with a few days' interest pays the larger. Nothing is left in it for the smaller, and the
    # overdraft at zero could only have paid it with a credit line no document tells.
    accounts = [
        Account("teb-111", "Test TEB Vadesiz", "TEB", AccountType.CURRENT, number="11122233"),
        Account("teb-222", "Test TEB Vadeli", "TEB", AccountType.DEPOSIT, number="22233344"),
        Account("teb-333", "Test TEB Ek Hesap", "TEB", AccountType.OVERDRAFT, number="33344455"),
    ]
    lists = [
        _listing("teb-222", date(2026, 11, 20), "40000"),
        _listing("teb-333", date(2026, 11, 10), "0"),
        _listing("teb-111", date(2026, 11, 24), "45050"),
    ]
    own, text, day = TransactionKind.OWN_TRANSFER, "11122233 no.lu hesaba gönderilmiştir.", date(2026, 11, 24)
    big = tx(day, "Vadeliden", Decimal(-40050), kind=own, account="teb-111", description=text)
    small = tx(day, "Fondan", Decimal(-5000), kind=own, account="teb-111", description=text)
    ds = dataset([small, big], lists)
    ds.accounts |= {a.id: a for a in accounts}
    assert drawn(ds) == {"teb-222": [big]}
    start = start_of(ds, "teb-222")
    # The interest of the days after the cüzdan went with it: money in that no document tells yet.
    assert start is not None and (start.balance, start.drawn, start.untold, start.told) == (0, 40050, 50, 40000)
    deposit = next(h for h in holdings(ds) if h.label == "Test TEB Vadeli")
    assert (deposit.kind, deposit.amount, deposit.untold) == ("vadeli", Decimal(0), Decimal(50))
    assert deposit.note == (
        "24.11.2026 tarihinde 40.050,00 TL Test TEB Vadesiz hesabına geçti (o hesabın belgesi gösteriyor; aynı "
        "bankada bu parayı gönderebilecek başka hesabınız yok), bakiyeden düşüldü (geçici: bu hesabın belgesi gelince "
        "kesinleşir); hesap eksiye düşmediğine göre arada belgelerde olmayan en az 50 TL girmiş olmalı, bakiye 0 "
        "sayıldı"
    )
    # Another TEB account that could have paid either leaves the sender unknown: nothing moves.
    ds.accounts["teb-444"] = Account("teb-444", "Test TEB Vadeli 2", "TEB", AccountType.DEPOSIT, number="44455566")
    ds.statements.append(_listing("teb-444", date(2026, 11, 21), "50000"))
    assert drawn(ds) == {}
    start = start_of(ds, "teb-222")
    assert start is not None and (start.balance, start.drawn) == (40000, 0)
    # Unless the user closed that one before the day: a closed account sends nothing.
    ds.closed = {"teb-444": date(2026, 11, 23)}
    assert drawn(ds) == {"teb-222": [big]}
    assert holdings(ds) and all(h.label != "Test TEB Vadeli 2" for h in holdings(ds))  # and holds nothing


def test_currency_sold_after_the_accounts_newest_list_is_not_in_it_any_more():
    """The TL account's list shows the sale with its rate; the euro account's, which ends before it, still held the
    euros sold, and the sum counted them twice. The readers leave a trade's currency side out: only the balances of
    the euro account's own list tell it."""
    current = Account("garanti-1", "Test Garanti TL", "Garanti BBVA", AccountType.CURRENT, number="1234567")
    euro = Account("garanti-2", "Test Garanti EUR", "Garanti BBVA", AccountType.FX, currency="EUR", number="9000001")
    other = Account("garanti-3", "Test Garanti EUR 2", "Garanti BBVA", AccountType.FX, currency="EUR", number="9000002")

    def trade(day: date, amount: str, text: str) -> Transaction:
        return tx(
            day, "Döviz", Decimal(amount), kind=TransactionKind.OWN_TRANSFER, account="garanti-1", description=text
        )

    sale = "Mobil DÖVİZ SATIŞ {} - 1234567 EUR:50.00000"
    sold = trade(date(2026, 11, 12), "-20000", sale.format("9000001"))
    bought = trade(date(2026, 11, 14), "5000", "Mobil DÖVİZ ALIŞ 1234567 - 9000001 EUR:50.00000")
    elsewhere = trade(date(2026, 11, 13), "-1000", sale.format("9000002"))
    listed = Statement(
        "garanti-2", date(2026, 11, 10), "EUR", "eur.xls", Decimal(1000), Decimal(900), start=date(2026, 11, 1)
    )

    def held(*trades: Transaction, statement: Statement = listed) -> tuple[Decimal, Decimal]:
        ds = dataset([*trades], [statement])
        ds.accounts = {a.id: a for a in (current, euro, other)}
        ds.rates = {"EUR": [(date(2026, 11, 1), Decimal(50))]}
        start = start_of(ds, "garanti-2")
        assert start is not None and next(h for h in holdings(ds) if h.label == euro.label).amount == start.balance
        return start.balance, start.drawn

    assert held(elsewhere) == (Decimal(900), Decimal(0))  # another account's euros
    assert held(sold, elsewhere) == (Decimal(500), Decimal(400))
    assert held(sold, bought) == (Decimal(600), Decimal(300))
    # On the list's last day: the list went from 1.000 to 900 euros with a sale of 100, so it was taken after that one
    # and before the other of the same day.
    first = trade(date(2026, 11, 10), "-5000", sale.format("9000001"))
    second = trade(date(2026, 11, 10), "-10000", sale.format("9000001"))
    assert held(first) == (Decimal(900), Decimal(0))
    assert held(first, second) == (Decimal(700), Decimal(200))
    # Its own balances say nothing the trades explain: it stays as printed.
    assert held(second) == (Decimal(900), Decimal(0))
    ds = dataset([sold], [listed])
    ds.accounts = {a.id: a for a in (current, euro)}
    ds.rates = {"EUR": [(date(2026, 11, 1), Decimal(50))]}
    assert next(h for h in holdings(ds) if h.label == euro.label).note.endswith(
        "12.11.2026 tarihinde 400,00 EUR bozduruldu (Test Garanti TL belgesi gösteriyor), bakiyeden düşüldü (geçici: bu "
        "hesabın belgesi gelince kesinleşir)"
    )


def test_a_balance_tells_the_own_transfers_sent_to_its_account_or_bank_after_its_day():
    teb = Account("teb-101", "Test TEB Vadesiz", "TEB", AccountType.CURRENT, number="12345678")
    vakif = Account("vakif", "Test Vakıfbank Maaş", "Vakıfbank", AccountType.CURRENT, number="0158000000000001")
    listed = Statement(
        account="teb-101",
        cut_date=date(2026, 11, 2),
        currency="TRY",
        source="t.xls",
        previous=Decimal(0),
        total=Decimal(0),
        start=date(2026, 10, 1),
    )
    own = TransactionKind.OWN_TRANSFER
    named = tx(
        date(2026, 11, 3),
        "Ek hesaptan",
        Decimal("412.35"),
        kind=own,
        account="cash",
        description=("12345678 no.lu hesaba gönderilmiştir."),
    )
    to_bank = tx(
        date(2026, 11, 3),
        "FAST",
        Decimal(750),
        kind=own,
        account="vakif",
        description=(
            "FAST Anlık Ödeme: ödeme (03/11/2026 tarihli 1 sorgu no'lu ÖRNEK KULLANICI hesabından Türk Ekonomi "
            "Bankası A.Ş. ÖRNEK KULLANICI hesabına giden FAST ödemesi)"
        ),
    )
    before = replace(to_bank, date=date(2026, 11, 1))  # the list holds that day
    paired = replace(to_bank, amount=Decimal(250))  # its other side is on a list
    paired.reason = replace(paired.reason, pair="0123456789abcdef0123")
    ds = dataset([named, to_bank, before, paired], [listed])
    ds.accounts |= {a.id: a for a in (teb, vakif)}
    assert sent_after(ds, "teb-101", date(2026, 11, 2)) == [(named, True), (to_bank, False)]
    assert sent_after_note(ds, "teb-101", date(2026, 11, 2)) == (
        "03.11.2026 tarihinde bu hesaba 412,35 TL gönderildi (Test Vadesiz TL hesabından); bakiyede henüz yok; "
        "03.11.2026 tarihinde TEB hesaplarınızdan birine 750,00 TL gönderildi (Test Vakıfbank Maaş hesabından); "
        "hangisine girdiği belgelerde yok"
    )
    assert sent_after(ds, "teb-101", date(2026, 11, 3)) == []  # a balance of that day holds them
    assert sent_after(ds, "vakif", date(2026, 10, 31)) == []  # Vakıfbank was not where the money went
    teb_holding = next(h for h in holdings(ds) if h.label == teb.label)
    assert teb_holding.note.startswith("03.11.2026 tarihinde bu hesaba 412,35 TL gönderildi")


def test_a_missing_brokerage_statement_leaves_the_month_complete():
    coverage = {
        "card": full_coverage("card", "2026-01", "2026-10", 0.45),
        "hisse": full_coverage("hisse", "2026-01", "2026-09"),
    }
    coverage["hisse"]["2026-05"] = 0.0  # that month's stock statement never arrived: no bill or income is missing
    ds = dataset([], card_statements(date(2026, 1, 14), 10), coverage=coverage)
    assert "2026-05" in complete_months(ds)
    assert flow(ds, timeline(ds)) is None  # nor does a brokerage statement make income known: no bank account list


def test_stocks_count_at_market_value_and_an_old_balance_is_shown_but_not_counted():
    statements = [
        Statement(
            account="cash",
            cut_date=date(2026, 10, 31),
            currency="TRY",
            source="v.xls",
            previous=Decimal(0),
            total=Decimal(1000),
            start=date(2026, 10, 1),
        ),
        Statement(
            account="hisse",
            cut_date=date(2026, 9, 30),
            currency="TRY",
            source="h.pdf",
            previous=Decimal(0),
            total=Decimal(5),
            start=date(2026, 9, 1),
            securities=[Security("ORNEK", "ÖRNEK A.Ş.", Decimal(20), Decimal(600), date(2026, 9, 30))],
        ),
        Statement(
            account="vadeli",
            cut_date=date(2024, 1, 17),
            currency="TRY",
            source="c.pdf",
            previous=Decimal(0),
            total=Decimal(7500),
            start=date(2024, 1, 17),
        ),  # known only from the passbook sent when it was opened
    ]
    by_kind = {h.kind: h for h in holdings(dataset([], statements))}
    stocks, term = by_kind["yatirim"], by_kind["vadeli"]
    assert (stocks.value, stocks.as_of) == (Decimal(605), date(2026, 9, 30))
    assert stocks.note.startswith("ORNEK 20 adet; 30.09.2026 piyasa değeriyle; nakit")
    assert (term.amount, term.value) == (Decimal(7500), None) and term.note.startswith("son belge 17.01.2024")


# --- findings ---------------------------------------------------------------------------------


def _waiting(d: date, merchant: str, amount: str, kind: TransactionKind, account: str) -> Transaction:
    """A row a receipt brought before its account's statement."""
    return replace(tx(d, merchant, Decimal(amount), "Hesaplar Arası Transfer", None, kind, account), provisional=True)


def _receipts_text(txns: list[Transaction]) -> str:
    found = interpret(dataset(txns, [])).findings
    return next(f.text for f in found if f.title == "Ekstre gelmeden işlenen dekontlar")


def _sides(out: Transaction, inc: Transaction) -> list[Transaction]:
    """The two sides of a transfer between own accounts as the ledger pairs them (Reason.pair)."""
    return [
        replace(out, fingerprint="giden", reason=replace(out.reason, pair="gelen")),
        replace(inc, fingerprint="gelen", reason=replace(inc.reason, pair="giden")),
    ]


def test_a_transfer_between_own_accounts_waiting_at_both_ends_is_one_payment_told_by_how_much_moved():
    text = _receipts_text(
        _sides(
            _waiting(date(2026, 10, 31), "Giden transfer", "12500", TransactionKind.OWN_TRANSFER, "cash"),
            _waiting(date(2026, 10, 31), "Gelen transfer", "-12500", TransactionKind.OWN_TRANSFER, "vadeli"),
        )
    )
    assert "dekontlardan 1 işlem şimdiden işlendi (31.10.2026): kendi hesaplarınız arasında 12.500 TL." in text


def test_transfers_between_own_accounts_with_one_side_waiting_each_count_by_their_amount():
    # Two transfers, each with its other side on a list already: the ledger paired neither with the other.
    text = _receipts_text(
        [
            _waiting(date(2026, 10, 31), "Giden transfer", "1000", TransactionKind.OWN_TRANSFER, "cash"),
            _waiting(date(2026, 11, 2), "Gelen transfer", "-1000", TransactionKind.OWN_TRANSFER, "vadeli"),
        ]
    )
    assert "2 işlem şimdiden işlendi (31.10.2026–02.11.2026): kendi hesaplarınız arasında 2.000 TL." in text


def test_waiting_rows_too_small_to_name_leave_no_empty_list_in_the_sentence():
    text = _receipts_text([_waiting(date(2026, 10, 31), "Ücret", "0.40", TransactionKind.INTEREST_FEE, "cash")])
    assert "1 işlem şimdiden işlendi (31.10.2026). Bakiyeler" in text and ": ." not in text


def _steps_case() -> tuple[list[Transaction], list[Statement], dict]:
    """Eleven months of salary, rent, groceries and overdraft interest; the current account ends October overdrawn."""
    statements = card_statements(date(2025, 12, 14), 11, total=Decimal(5000)) + [
        Statement(
            account="cash",
            cut_date=date(2026, 10, 31),
            currency="TRY",
            source="v.xls",
            previous=Decimal(0),
            total=Decimal(-20000),
            start=date(2025, 11, 30),
            balances={"2026-09": Decimal(-20000), "2026-10": Decimal(-20000)},
        )
    ]
    coverage = {
        "card": full_coverage("card", "2025-12", "2026-10", 0.4),
        "cash": full_coverage("cash", "2025-12", "2026-10"),
    }
    txns = [
        tx(
            d,
            "Örnek (maaş)",
            Decimal(-100000),
            kind=TransactionKind.INCOME,
            category="Maaş & İş Geliri",
            necessity=None,
            account="cash",
        )
        for d in monthly(date(2025, 12, 1), 11)
    ]
    txns += [
        tx(d, "Ev kirası", Decimal(20000), category="Kira", necessity=Necessity.REQUIRED, account="cash")
        for d in monthly(date(2025, 12, 5), 11)
    ]
    txns += [
        tx(d + timedelta(days=4 * k), "Getir", Decimal(1400), category="Market & Gıda")  # six orders a month: a shop
        for d in monthly(date(2025, 12, 2), 10)
        for k in range(6)
    ]
    txns += [
        tx(
            d,
            "TEB faiz & ücretleri",
            Decimal(1000),
            kind=TransactionKind.INTEREST_FEE,
            category="Ek Hesap (KMH) Faizi",
            necessity=Necessity.UNNECESSARY,
            account="cash",
        )
        for d in monthly(date(2025, 12, 28), 10)
    ]
    return txns, statements, coverage


def test_interpretation_prices_the_steps_and_balances_the_budget():
    txns, statements, coverage = _steps_case()
    ins = interpret(dataset(txns, statements, coverage=coverage))
    titles = [f.title for f in ins.findings]
    assert (
        "Gelir ve gider dengesi" in titles and "En büyük alışkanlık" in titles and "Faiz ve banka ücretleri" in titles
    )
    steps = {s.title: s.monthly for s in ins.steps}
    assert steps["Faiz ödemeyi bırakın"] == pytest.approx(Decimal(1000))
    income, *spent, left = ins.budget
    assert income.now == Decimal(100000)
    assert left.now == pytest.approx(income.now - sum(line.now for line in spent))
    assert left.plan - left.now == pytest.approx(sum(line.now - line.plan for line in spent))


def test_the_overdraft_step_dates_a_debt_that_an_older_list_tells():
    # A term deposit listed ten days after the overdrawn account: the debt is the one its list told on 31 October, and
    # the user may have paid it since.
    txns, statements, coverage = _steps_case()
    term = Statement(
        account="vadeli",
        cut_date=date(2026, 11, 10),
        currency="TRY",
        source="d.pdf",
        previous=Decimal(100000),
        total=Decimal(100000),
        start=date(2026, 11, 1),
    )
    ins = interpret(dataset(txns, [*statements, term], coverage=coverage))
    [step] = [s for s in ins.steps if s.title == "Faiz ödemeyi bırakın"]
    assert "Ek hesaplarda 31.10.2026 itibarıyla 20.000 TL borç var" in step.text


def _account_months(extra: list[Transaction]) -> Dataset:
    """A current account listed from January to June 2026 with a salary, and extra rows."""
    statements = [
        Statement(
            account="cash",
            cut_date=date(2026, 6, 30),
            currency="TRY",
            source="v.xls",
            previous=Decimal(0),
            total=Decimal(50000),
            start=date(2026, 1, 1),
        )
    ]
    salary = [
        tx(d, "Örnek İşveren", Decimal(-40000), "Maaş", None, TransactionKind.INCOME, "cash")
        for d in monthly(date(2026, 1, 1), 6)
    ]
    return dataset(salary + extra, statements, coverage={"cash": full_coverage("cash", "2026-01", "2026-06")})


def test_fees_are_advised_on_by_their_kind_and_a_purchase_from_an_account_is_no_card_debt():
    fee = (TransactionKind.INTEREST_FEE, "cash")
    fees = [
        tx(d, "TEB faiz & ücretleri", Decimal(8), "Transfer & İşlem Ücretleri", Necessity.UNNECESSARY, *fee)
        for d in monthly(date(2026, 1, 3), 6)
    ]
    laptop = tx(date(2026, 4, 25), "Örnek Elektronik", Decimal(8500), "Elektronik", account="cash")
    music = [tx(d, "Örnek Müzik", Decimal("99.99"), account="cash") for d in monthly(date(2026, 1, 9), 6)]
    ins = interpret(_account_months([*fees, laptop, *music]))
    step = next(s for s in ins.steps if s.title == "Abonelikleri gözden geçirin")
    assert step.text.endswith(
        "İptal ettiklerinizi düzenli ödemelerinizde bitti diye işaretleyin; tahmin ona göre düşer."
    )
    found = next(f for f in ins.findings if f.title == "Faiz ve banka ücretleri")
    # A transfer's fee is not avoided by paying a debt on time.
    assert found.text == (
        "Ocak 2026 – Haziran 2026 arasındaki 6 tam ayda 48 TL, ayda 8 TL: Transfer & İşlem Ücretleri 48 TL. Transfer "
        "ücretleri, ücretsiz transfer hakkı olan bir hesap ya da kanalla önlenir."
    )
    fee_line = next(line for line in ins.budget if line.label == "Gereksiz harcamalar (faiz, banka ücretleri…)")
    assert (fee_line.now, fee_line.note) == (Decimal(8), "öneri: ücretsiz transfer kanalıyla sıfırlayın")
    step = next(s for s in ins.steps if s.title == "Büyük alışverişler için önceden biriktirin")
    assert step.text == (
        "6 ayda 1 büyük alışveriş (8.500 TL) tek seferde hesaptan ödendi. Bunlar için her ay 1.417 TL ayırmak o ayın "
        "bütçesinin bir anda açık vermesini önler."
    )
    # Card interest is: on a card, the same purchase is card debt.
    interest = tx(
        date(2026, 5, 14), "Kart faizi", Decimal(300), "Kredi Kartı Faizi", Necessity.UNNECESSARY, fee[0], "card"
    )
    on_card = tx(date(2026, 4, 25), "Örnek Elektronik", Decimal(8500), "Elektronik")
    statements = card_statements(date(2026, 1, 14), 6)
    ds = _account_months([*fees, interest, on_card])
    ds.statements += statements
    ds.coverage["card"] = full_coverage("card", "2026-01", "2026-06")
    ins = interpret(ds)
    found = next(f for f in ins.findings if f.title == "Faiz ve banka ücretleri")
    assert found.text.endswith(
        ": Kredi Kartı Faizi 300 TL, Transfer & İşlem Ücretleri 48 TL. Kart faizi, ekstre her ay tamamen ödenince "
        "önlenir; transfer ücretleri, ücretsiz transfer hakkı olan bir hesap ya da kanalla önlenir."
    )
    step = next(s for s in ins.steps if s.title == "Büyük alışverişler için önceden biriktirin")
    assert "tek seferde karttan ödendi" in step.text and step.text.endswith("kart borcunu ve faizi önler.")


def test_a_regular_payment_the_user_counts_as_unnecessary_is_budgeted_once_among_the_fixed_payments():
    avoidable, fee = Necessity.UNNECESSARY, TransactionKind.INTEREST_FEE
    fees = [
        tx(d, "TEB faiz & ücretleri", Decimal(8), "Transfer & İşlem Ücretleri", avoidable, fee, "cash")
        for d in monthly(date(2026, 1, 3), 6)
    ]
    music = [
        tx(d, "Örnek Müzik", Decimal("99.99"), "Dijital Abonelikler", avoidable, account="cash")
        for d in monthly(date(2026, 1, 9), 6)
    ]
    flight = tx(date(2026, 3, 20), "Örnek Havayolu", Decimal(4200), "Uçak, Tren & Otobüs", avoidable, account="cash")
    ins = interpret(_account_months([*fees, *music, flight]))
    lines = {line.label: line for line in ins.budget}
    assert lines["Sabit ödemeler (kira, aidat, faturalar, abonelikler)"].now == Decimal("99.99")
    # The level's line holds what the user counts as unnecessary besides the fees, and the fees' median month is 8 TL:
    # the subscription is not counted a second time, the flight is one month's.
    unnecessary = lines["Gereksiz harcamalar (faiz, banka ücretleri…)"]
    assert (unnecessary.now, unnecessary.plan) == (Decimal(8), Decimal(0))
    assert lines["Ay sonunda kalan"].now == Decimal("39892.01")


# --- Turkish ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "share, text",
    [
        (0.64, "%64'ü"),
        (0.72, "%72'si"),
        (0.29, "%29'u"),
        (0.45, "%45'i"),
        (0.30, "%30'u"),
        (0.60, "%60'ı"),
        (0.06, "%6'sı"),
        (1.0, "%100'ü"),
        (11.0, "%1100'ü"),
        (10.1, "%1010'u"),
        (10.0, "%1000'i"),
        (20.0, "%2000'i"),
        (0.0, "%0'ı"),
        (0.004, "%1'den azı"),  # not nothing
        (Decimal("0.996"), "%99'dan fazlası"),  # not all
    ],
)
def test_percent_takes_the_right_suffix(share, text):
    assert pct(share) == text


def test_years_take_the_right_suffix():
    assert since("2026-05") == "Mayıs 2026'dan beri"
    assert since("2025-12") == "Aralık 2025'ten beri"
    assert months_in(["2026-03", "2026-07", "2025-12"]) == "Mart ve Temmuz 2026'da, Aralık 2025'te"
