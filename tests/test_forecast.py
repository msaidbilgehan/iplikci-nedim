"""The cash-flow forecast (F09): where each account starts, what it pays and receives, and where it goes below zero."""

from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal

import pytest

from iplikci.analysis import CONFIRMED, NO_STATEMENT, PROVISIONAL, Dataset, Quiet, ReceiptLine
from iplikci.domain.codes import AccountType, EvidenceStatus, Necessity, PaymentKind, TransactionKind
from iplikci.domain.dates import Cut, add_months
from iplikci.domain.models import Account, Reason, Statement, Transaction
from iplikci.forecast import (
    CARD_LATE,
    ESTIMATE,
    Forecast,
    Spread,
    Start,
    card_payers,
    counted_from,
    forecast,
    paid_share,
    spreads,
    start_of,
)
from iplikci.insights import interpret
from iplikci.upcoming import Due, upcoming

CASH = Account("cash", "Örnek Vadesiz TL", "TEB", AccountType.CURRENT, number="111222333")
CARD = Account("card", "Örnek Kart •1234", "TEB", AccountType.CREDIT_CARD, number="1234")
VAKIF = Account("vakif", "Vakıfbank Vadesiz TL …4321", "Vakıfbank", AccountType.CURRENT, number="****4321")
USD = Account("usd", "Örnek Dolar", "TEB", AccountType.FX, currency="USD", number="555")
OLD = Account("old", "Örnek Vadeli TL", "İş Bankası", AccountType.DEPOSIT, number="1234-0765432")
GARANTI = Account("garanti", "Garanti Vadesiz TL 1234567", "Garanti BBVA", AccountType.CURRENT, number="1234567")
LOAN = Account("qnb-kredi-5678", "QNB İhtiyaç Kredisi …5678", "QNB", AccountType.LOAN, number="5678")
QNB = Account("qnb-cash", "QNB Vadesiz TL", "QNB", AccountType.CURRENT, number="444555666")
QNB_OTHER = Account("qnb-other", "QNB Ek Hesap", "QNB", AccountType.OVERDRAFT, number="444555777")
MONTHS = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"]


def tx(
    d: date,
    merchant: str,
    amount: Decimal | int | str,
    kind: TransactionKind = TransactionKind.PURCHASE,
    account: str = "cash",
    category: str = "Diğer Harcamalar",
    description: str = "",
    balance: Decimal | int | None = None,
    provisional: bool = False,
) -> Transaction:
    return Transaction(
        date=d,
        description=description or merchant.upper(),
        amount=Decimal(amount),
        kind=kind,
        account=account,
        merchant=merchant,
        category=category,
        necessity=Necessity.REQUIRED,
        balance=None if balance is None else Decimal(balance),
        provisional=provisional,
        fingerprint=f"{account}-{d}-{merchant}-{amount}",
    )


def receipt(
    d: date,
    amount: int,
    status: EvidenceStatus,
    account: str = "cash",
    balance: int | None = None,
    query: int = 0,
) -> ReceiptLine:
    """A receipt's or a notice's row; a notice's receipt key ends in its query number, as Vakıfbank's do."""
    t = tx(d, "Gelen ya da giden FAST", amount, TransactionKind.P2P_TRANSFER, account, balance=balance)
    return ReceiptLine(t, f"{account}-{d:%Y%m%d}-{query or amount}", status, Decimal(amount))


def account_list(account: str, start: date, cut: date, total: int) -> Statement:
    return Statement(
        account=account,
        cut_date=cut,
        currency="USD" if account == "usd" else "TRY",
        source="liste.xls",
        previous=Decimal(0),
        total=Decimal(total),
        start=start,
    )


def card_statement(cut: date, total: int, paid: int = 0, due: date | None = None) -> Statement:
    rows = [tx(cut, "Ödemeniz için teşekkürler", -paid, TransactionKind.CARD_PAYMENT, "card")] if paid else []
    return Statement(
        account="card",
        cut_date=cut,
        currency="TRY",
        source="k.pdf",
        previous=None,
        total=Decimal(total),
        transactions=rows,
        due_date=due,
    )


def dataset(
    txns: list[Transaction] | None = None,
    statements: list[Statement] | None = None,
    accounts: tuple[Account, ...] = (CASH, CARD, VAKIF),
    **extra,
) -> Dataset:
    return Dataset(
        accounts={a.id: a for a in accounts},
        statements=statements or [],
        transactions=sorted(txns or [], key=lambda t: (t.date, t.account, t.description)),
        documents=[],
        groups=[],
        categories={},
        regular={"Kira"},
        **extra,
    )


def due(day: date, title: str, account: str, amount: int | str, kind: PaymentKind = PaymentKind.REGULAR) -> Due:
    return Due(day, kind, title, account, Decimal(amount), "beklenen")


# --- the start ----------------------------------------------------------------------------------------------


def test_the_start_is_the_newest_list_balance_moved_by_the_receipts_after_it():
    rows = [
        receipt(date(2026, 10, 30), 2000, CONFIRMED),  # the list shows it: in its closing balance
        receipt(date(2026, 11, 1), 1000, CONFIRMED),  # the list booked it a day early: in the balance too
        receipt(date(2026, 11, 3), 15000, PROVISIONAL),
        receipt(date(2026, 11, 4), -500, PROVISIONAL),  # money in
    ]
    ds = dataset(statements=[account_list("cash", date(2026, 5, 1), date(2026, 10, 31), 50000)], receipts=rows)
    assert start_of(ds, "cash") == Start(
        Decimal(35500), Decimal(50000), date(2026, 10, 31), False, 2, date(2026, 11, 4)
    )


def test_an_account_known_from_notices_starts_from_the_newest_balance_a_notice_prints():
    rows = [
        receipt(date(2026, 10, 20), -2000, NO_STATEMENT, "vakif", balance=8000),
        receipt(date(2026, 10, 25), 3000, NO_STATEMENT, "vakif", balance=5000),
        receipt(date(2026, 10, 28), 1000, NO_STATEMENT, "vakif"),  # an outflow notice prints no balance
    ]
    assert start_of(dataset(receipts=rows), "vakif") == Start(
        Decimal(4000), Decimal(5000), date(2026, 10, 25), True, 1, date(2026, 10, 28)
    )


def test_of_two_notices_on_one_day_the_later_one_is_the_one_no_other_row_goes_on_from():
    first = receipt(date(2026, 11, 2), 1000, NO_STATEMENT, "vakif", balance=9000, query=9)
    second = receipt(date(2026, 11, 2), 500, NO_STATEMENT, "vakif", balance=8500, query=1)  # query numbers out of order
    for rows in ([first, second], [second, first]):
        start = start_of(dataset(receipts=rows), "vakif")
        assert start is not None and (start.stated, start.balance, start.moves) == (Decimal(8500), Decimal(8500), 0)


def test_a_list_closes_its_whole_day_but_a_later_notice_is_newer():
    statements = [account_list("vakif", date(2026, 10, 1), date(2026, 10, 31), 7000)]
    same_day = receipt(date(2026, 10, 31), 100, CONFIRMED, "vakif", balance=7100)
    later = receipt(date(2026, 11, 5), 200, PROVISIONAL, "vakif", balance=6800)
    start = start_of(dataset(statements=statements, receipts=[same_day]), "vakif")
    assert start is not None and (start.on, start.stated, start.notice) == (date(2026, 10, 31), Decimal(7000), False)
    start = start_of(dataset(statements=statements, receipts=[same_day, later]), "vakif")
    assert start is not None and (start.on, start.stated, start.notice) == (date(2026, 11, 5), Decimal(6800), True)
    assert start_of(dataset(receipts=[receipt(date(2026, 10, 1), 100, NO_STATEMENT, "vakif")]), "vakif") is None


def test_a_list_balance_moves_by_the_provisional_rows_of_its_last_days_the_list_does_not_show():
    # The bank booked these after the list was taken: the ledger keeps them provisional (their posting window runs
    # past the list), so the list's closing balance does not hold them yet; a row the list shows it does.
    rows = [
        receipt(date(2026, 10, 31), 12500, PROVISIONAL),  # a transfer on the list's last day
        receipt(date(2026, 10, 29), -100, PROVISIONAL),  # money in, two days before the end
        receipt(date(2026, 10, 30), 2000, CONFIRMED),
    ]
    ds = dataset(statements=[account_list("cash", date(2026, 5, 1), date(2026, 10, 31), 20000)], receipts=rows)
    assert start_of(ds, "cash") == Start(
        Decimal(7600), Decimal(20000), date(2026, 10, 31), False, 2, date(2026, 10, 31)
    )


def test_rows_that_take_an_account_below_zero_it_cannot_go_tell_money_out_only_the_money_in_first_is_untold():
    # The list was taken at noon with nothing in the account; at three a notice told 12.500 TL sent on. The bank paid
    # it, so at least 12.400 TL came in first (an FX sale, a transfer in), which no document tells: Garanti notifies
    # only the transfers out above an amount. The balance is zero, not a debt.
    rows = [receipt(date(2026, 10, 31), 12500, PROVISIONAL), receipt(date(2026, 10, 29), -100, PROVISIONAL)]
    ds = dataset(statements=[account_list("cash", date(2026, 5, 1), date(2026, 10, 31), 0)], receipts=rows)
    start = start_of(ds, "cash")
    assert start == Start(
        Decimal(0), Decimal(0), date(2026, 10, 31), False, 2, date(2026, 10, 31), untold=Decimal(12400)
    )
    assert start.told == Decimal(-12400)
    [found] = forecast(ds, interpret(ds), date(2026, 11, 1), []).accounts
    assert found.days[0] == (date(2026, 11, 1), Decimal(0))
    assert found.notes[0] == (
        "Başlangıç: 31.10.2026 tarihli hesap dökümünün kapanış bakiyesi 0,00 TL; sonraki 2 dekont ve bildirimle "
        "−12.400,00 TL. Ek hesabı olmayan bir hesap eksiye düşmez: arada belgelerde olmayan en az 12.400,00 TL girmiş "
        "olmalı; başlangıç 0,00 TL sayıldı; 31.10.2026 sonrasının hareketleri belgelerde yok."
    )


def test_an_overdraft_or_an_account_a_document_shows_below_zero_may_go_below_it():
    out = [receipt(date(2026, 10, 31), 12500, PROVISIONAL, "qnb-other")]
    overdraft = dataset(
        statements=[account_list("qnb-other", date(2026, 5, 1), date(2026, 10, 31), 0)],
        receipts=out,
        accounts=(QNB_OTHER,),
    )
    start = start_of(overdraft, "qnb-other")
    assert start is not None and (start.balance, start.untold) == (Decimal(-12500), Decimal(0))
    # A current account whose list closed a month below zero has an overdraft it uses.
    used = account_list("cash", date(2026, 5, 1), date(2026, 10, 31), 0)
    used.balances = {"2026-08": Decimal(-3000), "2026-09": Decimal(200)}
    start = start_of(dataset(statements=[used], receipts=[receipt(date(2026, 10, 31), 500, PROVISIONAL)]), "cash")
    assert start is not None and (start.balance, start.untold) == (Decimal(-500), Decimal(0))
    # So does one a notice shows below zero.
    seen = [receipt(date(2026, 10, 20), 800, NO_STATEMENT, "vakif", balance=-300)]
    seen.append(receipt(date(2026, 10, 25), 400, NO_STATEMENT, "vakif"))
    start = start_of(dataset(receipts=seen), "vakif")
    assert start is not None and (start.balance, start.untold) == (Decimal(-700), Decimal(0))


def test_a_notice_balance_already_holds_the_rows_of_its_day_and_of_the_days_before():
    rows = [
        receipt(date(2026, 11, 2), 300, PROVISIONAL, "vakif"),
        receipt(date(2026, 11, 3), 200, PROVISIONAL, "vakif"),
        receipt(date(2026, 11, 3), 500, PROVISIONAL, "vakif", balance=6500, query=2),
    ]
    statements = [account_list("vakif", date(2026, 10, 1), date(2026, 10, 31), 7500)]
    start = start_of(dataset(statements=statements, receipts=rows), "vakif")
    assert start == Start(Decimal(6500), Decimal(6500), date(2026, 11, 3), True, 0, date(2026, 11, 3))


# --- money out spread over the days -------------------------------------------------------------------------


def test_money_out_outside_the_series_is_the_median_month_of_the_last_complete_months():
    txns = [tx(add_months(date(2026, 4, 3), i), "Ev kirası", 15000, category="Kira") for i in range(7)]  # a series
    for i, month in enumerate(MONTHS):
        day = date(int(month[:4]), int(month[5:]), 10)
        txns += [
            tx(day, "TEB ücretleri", 10, TransactionKind.INTEREST_FEE),
            tx(day, "Kendi hesabım", 5000, TransactionKind.OWN_TRANSFER),  # its other side is not projected
            tx(day, "Eski Spor", [500, 900, 300, 700, 400, 800][i]),  # listed as ended
            tx(day, "Kart ödemesi", 8000, TransactionKind.CARD_PAYMENT),
        ]
    txns += [tx(date(2026, m, 20), "Ayşe Örnek", 1000, TransactionKind.P2P_TRANSFER) for m in (4, 5, 6)]
    txns.append(tx(date(2026, 7, 20), "Ayşe Örnek", 3000, TransactionKind.P2P_TRANSFER))
    coverage = {"cash": dict.fromkeys(MONTHS, 1.0) | {"2026-10": 0.5}}
    statements = [account_list("cash", date(2026, 4, 1), date(2026, 10, 15), 20000)]
    ds = dataset(txns, statements, coverage=coverage, ended={"ESKI SPOR": "2026-09"})
    spend, cards = spreads(ds, interpret(ds), "cash")
    assert spend == Spread(Decimal(1010), tuple(MONTHS))  # 10 in fees each month, 1000 to a person in four of them
    assert cards == Spread(Decimal(8000), tuple(MONTHS))
    assert spreads(ds, interpret(ds), "vakif") == (None, None)  # no complete month: nothing to spread


def test_a_spread_covers_each_months_days_and_only_after_its_day():
    spread = Spread(Decimal(3000), ("2026-09",), after=date(2026, 11, 25))
    assert spread.on(date(2026, 11, 25)) == 0 and spread.on(date(2026, 11, 26)) == 100
    assert sum(Spread(Decimal(3100), ("2026-09",)).on(date(2026, 12, d)) for d in range(1, 32)) == 3100


# --- cards ----------------------------------------------------------------------------------------------------


def card_dataset(paid: tuple[int, int, int]) -> Dataset:
    statements = [
        card_statement(date(2026, 7, 15), 10000),
        card_statement(date(2026, 8, 15), 8000, paid[0]),
        card_statement(date(2026, 9, 15), 6000, paid[1]),
        card_statement(date(2026, 10, 15), 9000, paid[2]),
        account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 30000),
    ]
    payments = [
        tx(d, "Kart ödemesi", a, TransactionKind.CARD_PAYMENT, description="5555 66** **** 1234 NO.LU KARTA ÖDEME")
        for d, a in zip((date(2026, 8, 1), date(2026, 9, 1), date(2026, 10, 1)), paid, strict=True)
    ]
    return dataset(payments, statements)


def test_a_card_is_paid_from_the_account_that_paid_it_last_at_the_share_the_user_pays():
    ds = card_dataset((10000, 8000, 3000))
    assert card_payers(ds) == {"card": "cash"}
    share = paid_share(ds, "card")
    assert share is not None and (share.share, share.full, share.of) == (Decimal(1), 2, 3)
    item = Due(
        date(2026, 11, 25),
        PaymentKind.CARD_DUE,
        CARD.label,
        "card",
        Decimal(9000),
        "dönem borcu",
        minimum=Decimal(1800),
    )
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 15), [item]).accounts
    (counted,) = cash.items
    assert (counted.account, counted.amount) == ("cash", Decimal(9000))
    assert counted.basis.endswith("son 3 ekstreden 2 tanesinin tamamı ödendi, tamamı sayıldı")
    # Partly paid statements: the median share, never below the minimum payment.
    partial = card_dataset((4000, 4000, 3600))  # 40%, 50% and 60% of the statements before
    (cash,) = forecast(partial, interpret(partial), date(2026, 11, 15), [item]).accounts
    assert cash.items[0].amount == Decimal(4500) and cash.items[0].basis.endswith("ekstrenin %50'si")


def test_a_card_paid_lately_from_another_account_is_not_paid_twice():
    # The card was paid from the overdraft account each month, from the current account lately: what its statements ask
    # is counted on the account that paid it last, and the overdraft account's payments of it are over.
    overdraft = Account("ek", "Örnek Ek Hesap", "TEB", AccountType.OVERDRAFT, number="111222444")
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    months = [date(int(m[:4]), int(m[5:]), 5) for m in MONTHS]
    txns = [tx(d, "Kart ödemesi", 8000, TransactionKind.CARD_PAYMENT, "ek", description=naming) for d in months]
    txns.append(tx(date(2026, 10, 24), "Kart ödemesi", 9000, TransactionKind.CARD_PAYMENT, description=naming))
    cards = [card_statement(date(2026, 9, 14), 8000, 8000), card_statement(date(2026, 10, 14), 9000, 8000)]
    cards.append(card_statement(date(2026, 11, 14), 9000, 9000, due=date(2026, 11, 25)))
    statements = [account_list(a, date(2026, 4, 1), date(2026, 10, 31), 0) for a in ("cash", "ek")]
    coverage = {a: dict.fromkeys(MONTHS, 1.0) for a in ("cash", "ek")}
    ds = dataset(txns, [*statements, *cards], (CASH, CARD, overdraft), coverage=coverage)
    item = Due(date(2026, 11, 25), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(9000), "dönem borcu")
    result = forecast(ds, interpret(ds), date(2026, 11, 15), [item])
    cash, ek = sorted(result.accounts, key=lambda a: a.account)
    assert [(i.account, i.amount) for i in cash.items] == [("cash", Decimal(9000))]
    assert [d.day for d in cash.card_dues] == [date(2026, 12, 25)]
    assert ek.cards == Spread(Decimal(8000), tuple(MONTHS)) and ek.card_dues == [] and ek.end == 0


def test_a_statement_paid_before_its_due_date_leaves_the_forecast_as_it_was():
    # The overdraft account paid the card each month; this statement was paid early from the current account. Until
    # its due date it stands for the card's payments as it did unpaid, so the totals from that day on are the same.
    overdraft = Account("ek", "Örnek Ek Hesap", "TEB", AccountType.OVERDRAFT, number="111222444")
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    months = [date(int(m[:4]), int(m[5:]), 5) for m in MONTHS]
    txns = [tx(d, "Kart ödemesi", 8000, TransactionKind.CARD_PAYMENT, "ek", description=naming) for d in months]
    coverage = {a: dict.fromkeys(MONTHS, 1.0) for a in ("cash", "ek")}
    card, today = card_statement(date(2026, 11, 14), 9000, due=date(2026, 11, 24)), date(2026, 11, 16)
    ek = account_list("ek", date(2026, 4, 1), date(2026, 10, 31), 0)
    unpaid = dataset(
        txns,
        [account_list("cash", date(2026, 4, 1), date(2026, 10, 31), 50000), ek, card],
        (CASH, CARD, overdraft),
        coverage=coverage,
    )
    item = Due(date(2026, 11, 24), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(9000), "dönem borcu")
    before = forecast(unpaid, interpret(unpaid), today, [item])
    payment = tx(today, "Kart ödemesi", 9000, TransactionKind.CARD_PAYMENT, description=naming)
    paid = dataset(
        [*txns, payment],
        [account_list("cash", date(2026, 4, 1), today, 41000), ek, card],
        (CASH, CARD, overdraft),
        coverage=coverage,
    )
    after = forecast(paid, interpret(paid), today, [])  # paid in full: the calendar asks nothing of the card

    def total(fc: Forecast, day: date) -> Decimal:
        return sum((dict(a.days)[day] for a in fc.accounts), Decimal(0))

    # The next statement falls on the account that paid the card last, whichever it is.
    assert [[d.day for d in a.card_dues] for a in before.accounts] == [[date(2026, 12, 24)], []]
    assert [[d.day for d in a.card_dues] for a in after.accounts] == [[], [date(2026, 12, 24)]]
    assert [total(after, day) for day in (date(2026, 11, 24), date(2026, 12, 20), after.end)] == [
        total(before, day) for day in (date(2026, 11, 24), date(2026, 12, 20), before.end)
    ]


OTHER_CARD = Account("other", "Örnek Diğer Kart •5678", "TEB", AccountType.CREDIT_CARD, number="5678")


def paid_cards(rows: list[tuple[str, int]], *cards: Statement) -> Dataset:
    """An account that paid each of rows ("1234", 6000: the card's digits and the amount) in every month of MONTHS."""
    txns = [
        tx(
            date(int(m[:4]), int(m[5:]), 5),
            "Kart ödemesi",
            amount,
            TransactionKind.CARD_PAYMENT,
            description=f"5555 66** **** {digits} NO.LU KARTA ÖDEME" if digits else "KART ÖDEMESİ",
        )
        for m in MONTHS
        for digits, amount in rows
    ]
    statements = [account_list("cash", date(2026, 4, 1), date(2026, 11, 15), 50000), *cards]
    return dataset(txns, statements, (CASH, CARD, OTHER_CARD), coverage={"cash": dict.fromkeys(MONTHS, 1.0)})


def test_the_card_payments_to_come_fall_on_the_due_days_of_the_cards_next_statements():
    # The card is cut on the 14th and due ten days later; the newest statement (due 24 November) stands for itself.
    ds = paid_cards([("1234", 6000)], card_statement(date(2026, 11, 14), 9000, due=date(2026, 11, 24)))
    item = Due(date(2026, 11, 24), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(9000), "dönem borcu")
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 16), [item]).accounts
    assert [(d.day, d.title, d.account, d.amount) for d in cash.card_dues] == [
        (date(2026, 12, 24), CARD.label, "cash", Decimal(6000))
    ]
    days = dict(cash.days)
    assert days[date(2026, 11, 23)] == 50000 and days[date(2026, 11, 24)] == 41000
    assert days[date(2026, 12, 23)] == 41000 and days[date(2026, 12, 24)] == 35000  # no day before it loses a share
    assert cash.cards == Spread(Decimal(6000), tuple(MONTHS))
    # The statement in hand is the card's first and shows no payment: the account's rows tell what it is paid, in the
    # card's own periods up to the last its list covers (15 August – 14 September).
    assert cash.card_dues[0].basis == "ekstresi henüz yok: karta son 5 dönemde ödenenlerin medyanı 6.000,00 TL"
    assert cash.notes[-1] == (
        "Kart ödemeleri: ekstresi henüz gelmemiş dönemler, karta son dönemlerde ödenenlerin medyanıyla beklenen son "
        "ödeme günlerinde sayıldı (Örnek Kart •1234 24.12.2026 6.000,00 TL)."
    )


def test_each_card_is_paid_its_own_usual_amount_and_a_payment_that_names_no_card_stays_spread():
    bought = [tx(date(2026, 10, 20), "Örnek Market", 3000, account="other")]
    other = Statement("other", date(2026, 10, 25), "TRY", "o.pdf", None, Decimal(0), bought, due_date=None)
    first = card_statement(date(2026, 11, 14), 9000, due=date(2026, 11, 26))
    ds = paid_cards([("1234", 6000), ("5678", 3000), ("", 1000)], first, other)
    result = forecast(ds, interpret(ds), date(2026, 11, 16), [])
    (cash,) = result.accounts
    # The first card's statements give twelve days to pay; the second's print no due date: ten days from the cut.
    assert [(d.day, d.title, d.amount) for d in cash.card_dues] == [
        (date(2026, 12, 5), OTHER_CARD.label, Decimal(3000)),
        (date(2026, 12, 26), CARD.label, Decimal(6000)),
        (date(2027, 1, 4), OTHER_CARD.label, Decimal(3000)),
    ]
    assert cash.cards is not None and cash.cards.monthly == Decimal(10000)
    # 1.000 TL a month, on the days after the newest due date known: 5 days of November, December, 14 of January.
    spread = Decimal(1000) * 4 / 30 + Decimal(1000) + Decimal(1000) * 14 / 31
    assert cash.end == (Decimal(50000) - 12000 - spread).quantize(Decimal("0.01"))
    assert cash.notes[-1] == (
        "Hangi karta gittiği belli olmayan ödemeler: aynı ayların medyanı, ayda 1.000,00 TL, bilinen son ödeme "
        "tarihinden (26.11.2026) sonrasına yayıldı."
    )
    # The number of a card no document tells of: it is paid beside the others, from today on.
    ds = paid_cards([("1234", 6000), ("5678", 3000), ("7777", 1000)], first, other)
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 16), []).accounts
    spread = Decimal(1000) * 15 / 30 + Decimal(1000) + Decimal(1000) * 14 / 31
    assert cash.end == (Decimal(50000) - 12000 - spread).quantize(Decimal("0.01"))
    assert cash.notes[-1] == (
        "Ekstresi belgelerde olmayan kartlara ödenenler: Nisan 2026 – Eylül 2026 arasındaki tam ayların medyanı, "
        "ayda 1.000,00 TL, günlere yayıldı."
    )


def test_a_card_nobody_is_seen_paying_is_paid_from_the_account_most_is_paid_from():
    """What a card asks is paid whether the documents show who pays it or not. Left out, it stood under "Bugün" as
    money left to the user until v1.3.0's review."""
    spending = [tx(date(2026, m, 12), "Ayşe Örnek", 3000, TransactionKind.P2P_TRANSFER) for m in range(4, 10)]
    lists = [account_list(a, date(2026, 4, 1), date(2026, 10, 31), 30000) for a in ("cash", "vakif")]
    ds = dataset(spending, lists, coverage={a: dict.fromkeys(MONTHS, 1.0) for a in ("cash", "vakif")})
    item = Due(date(2026, 11, 25), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(9000), "dönem borcu")
    result = forecast(ds, interpret(ds), date(2026, 11, 15), [item])
    cash, vakif = sorted(result.accounts, key=lambda a: a.account)
    assert result.elsewhere == [] and vakif.items == []
    assert [(i.day, i.account, i.amount) for i in cash.items] == [(date(2026, 11, 25), "cash", Decimal(9000))]
    assert cash.items[0].basis.endswith(
        "hangi hesaptan ödendiği belgelerde yok, en çok ödeme yapılan Örnek Vadesiz TL hesabından sayıldı"
    )
    # Its documents pass the due date without it: another account paid it, which is no late payment of this one.
    lists[0] = account_list("cash", date(2026, 4, 1), date(2026, 11, 26), 30000)
    ds = dataset(spending, lists, coverage={a: dict.fromkeys(MONTHS, 1.0) for a in ("cash", "vakif")})
    after = forecast(ds, interpret(ds), date(2026, 11, 27), [item])
    assert [a.items for a in after.accounts] == [[], []]


def test_without_a_tl_account_what_is_owed_is_kept_beside_the_accounts():
    card = card_statement(date(2026, 11, 8), 9000, due=date(2026, 11, 18))
    ds = dataset(
        statements=[card, account_list("usd", date(2026, 7, 1), date(2026, 11, 10), 500)], accounts=(CARD, USD)
    )
    item = Due(date(2026, 11, 18), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(9000), "dönem borcu")
    music = due(date(2026, 11, 20), "Örnek Müzik", "card", 100)  # it comes with the card's next statement
    rent = due(date(2026, 11, 21), "Örnek Alan Adı", "usd", 400)
    result = forecast(ds, interpret(ds), date(2026, 11, 15), [item, music, rent])
    assert result.accounts == [] and result.elsewhere == [item, music, rent]
    assert [(i.title, i.amount) for i in result.loose] == [
        (CARD.label, Decimal(9000)),
        ("Örnek Alan Adı", Decimal(400)),
    ]
    assert [result.owed(date(2026, 11, d)) for d in (17, 18, 21)] == [Decimal(0), Decimal(9000), Decimal(9400)]


def test_a_card_paid_from_another_bank_is_paid_by_the_account_its_statement_shows_it_from():
    """A FAST to a card at another bank names no card: the card's own statement shows the payment, and the ledger
    pairs the two as an own transfer."""
    out, statements = [], [card_statement(date(2026, 5, 24), 5000)]
    for m in range(6, 11):
        sent = tx(date(2026, m, 3), "Örnek Banka", 5000, TransactionKind.OWN_TRANSFER, "vakif", description="FAST")
        paid = tx(date(2026, m, 3), "Ödeme", -5000, TransactionKind.OWN_TRANSFER, "card")
        sent.reason, paid.reason = Reason(pair=paid.fingerprint), Reason(pair=sent.fingerprint)
        out += [sent, paid]
        cut = card_statement(date(2026, m, 24), 5000, due=add_months(date(2026, m, 3), 1))
        statements.append(replace(cut, transactions=[paid]))
    lists = [account_list(a, date(2026, 4, 1), date(2026, 10, 31), 30000) for a in ("cash", "vakif")]
    ds = dataset(out, [*statements, *lists], coverage={a: dict.fromkeys(MONTHS, 1.0) for a in ("cash", "vakif")})
    assert card_payers(ds) == {"card": "vakif"}
    share = paid_share(ds, "card")
    assert share is not None and (share.share, share.full, share.of) == (Decimal(1), 5, 5)
    item = Due(date(2026, 11, 3), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(5000), "dönem borcu")
    cash, vakif = sorted(forecast(ds, interpret(ds), date(2026, 11, 1), [item]).accounts, key=lambda a: a.account)
    assert cash.items == cash.card_dues == []
    assert [i.day for i in vakif.items] == [date(2026, 11, 3)]
    # An empty statement, no row and nothing to pay, says the card is not used now: no payment is expected on it.
    empty = dataset(out, [*statements, card_statement(date(2026, 11, 24), 0), *lists], coverage=ds.coverage)
    assert [a.card_dues for a in forecast(empty, interpret(empty), date(2026, 11, 26), []).accounts] == [[], []]
    assert [(d.day, d.amount) for d in vakif.card_dues] == [(date(2026, 12, 4), Decimal(5000))]
    assert vakif.card_dues[0].basis == "ekstresi henüz yok: karta son 5 dönemde ödenenlerin medyanı 5.000,00 TL"


def lagging(*cuts: int) -> Dataset:
    """An account whose list ends on 31 October, and a card it pays 6.000 TL on the 3rd of every month: its statements
    of the 24th of each month in cuts, each showing the month's payment."""
    paid = [
        tx(
            date(2026, m, 3),
            "Kart ödemesi",
            6000,
            TransactionKind.CARD_PAYMENT,
            description="5555 66** **** 1234 NO.LU KARTA ÖDEME",
        )
        for m in range(4, 11)
    ]
    onto = {m: tx(date(2026, m, 3), "Ödeme", -6000, TransactionKind.CARD_PAYMENT, "card") for m in cuts}
    cards = [
        replace(card_statement(date(2026, m, 24), 6000, due=add_months(date(2026, m, 3), 1)), transactions=[onto[m]])
        for m in cuts
    ]
    lists = [account_list("cash", date(2026, 4, 1), date(2026, 10, 31), 30000)]
    return dataset([*paid, *onto.values()], [*lists, *cards], coverage={"cash": dict.fromkeys(MONTHS, 1.0)})


def test_a_payment_the_cards_statement_shows_before_the_accounts_list_has_left_the_account():
    """The statement comes by e-mail, the list once a month: until v1.3.0's review the payment of the days between
    was in neither, and the balance stood that much higher."""
    today = date(2026, 11, 26)

    def paid(ds: Dataset) -> tuple[list[tuple[date, Decimal]], Decimal]:
        items = [Due(date(2026, 12, 3), PaymentKind.CARD_DUE, CARD.label, "card", Decimal(6000), "dönem borcu")]
        (cash,) = forecast(ds, interpret(ds), today, items).accounts
        return [(i.day, i.amount) for i in cash.items], dict(cash.days)[date(2026, 12, 3)]

    ds = lagging(*range(5, 12))
    assert paid(ds) == ([(date(2026, 11, 3), Decimal(6000)), (date(2026, 12, 3), Decimal(6000))], Decimal(18000))
    # A receipt of the payment, which is booked on the card, says the same before any statement does.
    slip = tx(date(2026, 11, 3), "Dekont", 6000, TransactionKind.CARD_PAYMENT, "card", provisional=True)
    ds = lagging(*range(5, 11))
    told = dataset([*ds.transactions, slip], ds.statements, coverage=ds.coverage)
    (cash,) = forecast(told, interpret(told), today, []).accounts
    assert [(i.day, i.amount) for i in cash.items] == [(date(2026, 11, 3), Decimal(6000))]
    assert "ödeme dekontunda" in cash.items[0].basis
    # The list shows it: it is in the balance.
    own = tx(
        date(2026, 11, 3),
        "Kart ödemesi",
        6000,
        TransactionKind.CARD_PAYMENT,
        description="5555 66** **** 1234 NO.LU KARTA ÖDEME",
    )
    ds = lagging(*range(5, 12))
    listed = [account_list("cash", date(2026, 4, 1), date(2026, 11, 25), 24000), *ds.statements[1:]]
    known = dataset([*ds.transactions, own], listed, coverage=ds.coverage)
    assert paid(known) == ([(date(2026, 12, 3), Decimal(6000))], Decimal(18000))


def test_a_statement_paid_before_it_came_is_not_expected_again():
    # The November statement has not come; the user looked its amount up in the bank's app and paid it on 1 December.
    ds = lagging(*range(5, 11))
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    rows = [
        *ds.transactions,
        tx(date(2026, 11, 3), "Kart ödemesi", 6000, TransactionKind.CARD_PAYMENT, description=naming),
        tx(date(2026, 12, 1), "Kart ödemesi", 6000, TransactionKind.CARD_PAYMENT, description=naming),
    ]
    today = date(2026, 12, 2)
    lists = [account_list("cash", date(2026, 4, 1), today, 10000), *ds.statements[1:]]
    early = dataset(rows, lists, coverage=ds.coverage)
    (cash,) = forecast(early, interpret(early), today, []).accounts
    assert [d.day for d in cash.card_dues] == [date(2027, 1, 3)]
    unpaid = dataset(rows[:-1], lists, coverage=ds.coverage)
    (cash,) = forecast(unpaid, interpret(unpaid), today, []).accounts
    assert [d.day for d in cash.card_dues] == [date(2026, 12, 4), date(2027, 1, 3)]


def test_the_money_a_card_holds_pays_its_next_statements_first():
    # The October statement closed 1.500 TL in credit, and the user paid on the card before the next cut all the same.
    ds = lagging(*range(5, 11))
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"

    def dues(paid: int) -> list[Due]:
        more = tx(date(2026, 11, 3), "Kart ödemesi", paid, TransactionKind.CARD_PAYMENT, description=naming)
        closed = replace(card_statement(date(2026, 10, 24), 0, 6000, due=date(2026, 11, 3)), total=Decimal(-1500))
        lists = [account_list("cash", date(2026, 4, 1), date(2026, 11, 15), 10000), closed]
        held = dataset([*ds.transactions, more], lists, coverage=ds.coverage)
        return forecast(held, interpret(held), date(2026, 11, 16), []).accounts[0].card_dues

    first, second = dues(2500)
    assert (first.day, first.amount) == (date(2026, 12, 4), Decimal(2000))
    assert first.basis.endswith("ödenenlerin medyanı 6.000,00 TL, kartta duran 4.000,00 TL düşüldü")
    assert (second.day, second.amount) == (date(2027, 1, 3), Decimal(6000))
    # What is more than one statement usually asks goes on to the next one.
    assert [(d.day, d.amount) for d in dues(7500)] == [(date(2027, 1, 3), Decimal(3000))]


def test_a_statement_that_prints_no_due_date_is_paid_after_the_usual_days():
    statements = [card_statement(date(2026, m, 8), 6000, 6000 if m > 6 else 0) for m in range(6, 12)]
    ds = paid_cards([("1234", 6000)], *statements)
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 16), []).accounts
    assert [(d.day, d.amount) for d in cash.card_dues] == [
        (date(2026, 11, 18), Decimal(6000)),
        (date(2026, 12, 18), Decimal(6000)),
    ]
    assert cash.card_dues[0].basis.startswith("ekstresi son ödeme gününü yazmıyor; ")
    assert cash.card_dues[1].basis.startswith("ekstresi henüz yok: ")


def test_a_closed_card_and_a_quiet_cards_skipped_statement_ask_for_nothing():
    card = card_statement(date(2026, 10, 24), 0, 6000, due=date(2026, 11, 3))
    today = date(2026, 12, 2)
    ds = paid_cards([("1234", 6000)], card)
    (cash,) = forecast(ds, interpret(ds), today, []).accounts
    assert [d.day for d in cash.card_dues] == [date(2026, 12, 4), date(2027, 1, 3)]
    # November's cut has passed without a statement: the ledger does not wait for it, and nothing is paid for it.
    quiet = {"card": Quiet("card", date(2026, 10, 24), (Cut(date(2026, 11, 24), False),))}
    ds = replace(paid_cards([("1234", 6000)], card), quiet=quiet)
    (cash,) = forecast(ds, interpret(ds), today, []).accounts
    assert [d.day for d in cash.card_dues] == [date(2027, 1, 3)]
    # A closed card's payments are over, on its days and spread over the days alike.
    ds = replace(paid_cards([("1234", 6000)], card), closed={"card": date(2026, 11, 10)})
    (cash,) = forecast(ds, interpret(ds), today, []).accounts
    assert cash.card_dues == [] and cash.end == cash.days[0][1]
    # A card whose newest statement is empty is not used now.
    ds = paid_cards([("1234", 6000)], card_statement(date(2026, 10, 24), 0, due=date(2026, 11, 3)))
    (cash,) = forecast(ds, interpret(ds), today, []).accounts
    assert cash.card_dues == []


def counted(ds: Dataset, today: date, *items: Due) -> dict[str, list[tuple[date, Decimal]]]:
    """What each account pays, by its id: the items and its cards' statements to come."""
    result = forecast(ds, interpret(ds), today, items)
    return {a.account: [(i.day, i.amount) for i in [*a.items, *a.card_dues]] for a in result.accounts}


def asked(day: date, amount: int, paid: int = 0, minimum: int | None = None) -> Due:
    """The card's due date as the calendar has it: what its statement still asks."""
    least = None if minimum is None else Decimal(minimum)
    item = Due(day, PaymentKind.CARD_DUE, CARD.label, "card", Decimal(amount), "dönem borcu", minimum=least)
    return replace(item, debt="card", asks=True, paid=Decimal(paid))


def test_a_part_of_a_statement_paid_already_is_not_taken_again_from_what_is_left():
    """The user pays 40 % of every statement. Once that is paid, 40 % of the rest was expected again until the last
    review of 1.3.0."""

    def payer(*paid: int) -> Dataset:
        """Statements of 10.000, 8.000, 6.000 and 9.000 TL, the last three showing what was paid of the one before."""
        asks = zip(range(8, 12), (10000, 8000, 6000, 9000), (0, *paid), strict=True)
        cards = [card_statement(date(2026, m, 15), total, onto, due=date(2026, m, 25)) for m, total, onto in asks]
        return dataset([], [account_list("cash", date(2026, 7, 1), date(2026, 11, 14), 30000), *cards])

    ds, day, today = payer(4000, 3200, 2400), date(2026, 11, 25), date(2026, 11, 15)
    assert counted(ds, today, asked(day, 9000))["cash"][0] == (day, Decimal(3600))
    assert counted(ds, today, asked(day, 8000, paid=1000))["cash"][0] == (day, Decimal(2600))
    assert day not in dict(counted(ds, today, asked(day, 5400, paid=3600))["cash"])
    # The minimum payment is still to pay: that much is.
    assert counted(ds, today, asked(day, 5400, paid=3600, minimum=500))["cash"][0] == (day, Decimal(500))
    # A full payer who left the kuruş of it has paid it.
    full = payer(10000, 8000, 6000)
    assert day not in dict(counted(full, today, asked(day, 1, paid=8999))["cash"])


def test_a_part_paid_of_a_statement_that_has_not_come_leaves_the_rest_to_pay():
    """Any payment after a cut stood for the whole statement."""
    ds = lagging(*range(5, 11))
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"

    def with_payment(amount: int) -> list[tuple[date, Decimal]]:
        rows = [
            tx(date(2026, 11, 3), "Kart ödemesi", 6000, TransactionKind.CARD_PAYMENT, description=naming),
            tx(date(2026, 11, 30), "Kart ödemesi", amount, TransactionKind.CARD_PAYMENT, description=naming),
        ]
        lists = [account_list("cash", date(2026, 4, 1), date(2026, 12, 2), 10000), *ds.statements[1:]]
        return counted(dataset([*ds.transactions, *rows], lists, coverage=ds.coverage), date(2026, 12, 2))["cash"]

    due_day, next_one = date(2026, 12, 4), (date(2027, 1, 3), Decimal(6000))
    assert with_payment(1000) == [(due_day, Decimal(5000)), next_one]
    # Who pays in one go has paid the whole of it with a payment near the usual one, whatever it asked.
    assert with_payment(5200) == [next_one]


def test_a_user_who_pays_in_parts_still_owes_the_other_part():
    onto = [
        [tx(date(2026, m, d), "Ödeme", -3000, TransactionKind.CARD_PAYMENT, "card") for d in (1, 3)]
        for m in range(5, 12)
    ]
    cards = [
        replace(card_statement(date(2026, m, 24), 6000, due=add_months(date(2026, m, 3), 1)), transactions=paid)
        for m, paid in zip(range(5, 12), onto, strict=True)
    ]
    half = tx(date(2026, 12, 25), "Kart ödemesi", 3000, TransactionKind.CARD_PAYMENT)
    half.description = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    lists = [account_list("cash", date(2026, 4, 1), date(2026, 12, 26), 10000)]
    ds = dataset([half, *(t for paid in onto for t in paid)], [*lists, *cards])
    # The December statement has not come: half of it was paid the day after its cut, the other half comes on its due day.
    assert counted(ds, date(2026, 12, 26))["cash"] == [
        (date(2027, 1, 3), Decimal(3000)),
        (date(2027, 2, 3), Decimal(6000)),
    ]


def test_a_first_statement_nobody_paid_stays_owed_after_its_day():
    """Until the last review of 1.3.0 a new card's debt was gone the day after its due date, as nobody had been seen
    paying the card."""
    card = card_statement(date(2026, 11, 8), 8450, due=date(2026, 11, 18))
    item = asked(date(2026, 11, 18), 8450)

    def owed(today: date, *more: Statement) -> list[tuple[date, Decimal]]:
        lists = [account_list("cash", date(2026, 7, 1), today - timedelta(days=1), 300000)]
        ds = dataset([t for s in more for t in s.transactions], [card, *more, *lists], accounts=(CASH, CARD))
        ds.stretches = {"cash": [(date(2026, 7, 1), today - timedelta(days=1))]}
        return counted(ds, today, item)["cash"]

    assert owed(date(2026, 11, 18)) == [(date(2026, 11, 18), Decimal(8450))]
    for today in (date(2026, 11, 20), date(2026, 12, 18)):  # until about the day the card's next statement carries it
        assert owed(today) == [(today, Decimal(8450))]
    assert owed(date(2026, 12, 19)) == []
    # The card's statements show payments no account's list does: someone else pays it, and has.
    earlier = card_statement(date(2026, 10, 8), 5000, 5000)
    assert date(2026, 11, 20) not in dict(owed(date(2026, 11, 20), earlier))


def test_a_card_someone_else_pays_now_is_not_late_on_the_account_that_used_to_pay_it():
    # The account paid the card until August; since then its statements show payments no account's list does.
    naming = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
    own = [
        tx(date(2026, m, 18), "Kart ödemesi", 5000, TransactionKind.CARD_PAYMENT, description=naming) for m in (7, 8)
    ]
    cards = [card_statement(date(2026, m, 8), 5000, 5000, due=date(2026, m, 18)) for m in range(8, 12)]
    onto = [replace(t, date=date(2026, s.cut_date.month - 1, 18)) for s in cards for t in s.transactions]
    listed = account_list("cash", date(2026, 7, 1), date(2026, 11, 19), 30000)
    ds = dataset([*own, *onto], [*cards, listed], accounts=(CASH, CARD))
    ds.stretches = {"cash": [(date(2026, 7, 1), date(2026, 11, 19))]}
    item, today = asked(date(2026, 11, 18), 5000), date(2026, 11, 20)
    assert [day for day, _ in counted(ds, today, item)["cash"]] == [date(2026, 12, 18), date(2027, 1, 18)]
    # Were its own payments on the account's list still, the one of November would be late.
    still = [
        tx(date(2026, m, 18), "Kart ödemesi", 5000, TransactionKind.CARD_PAYMENT, description=naming) for m in (9, 10)
    ]
    ds = dataset([*own, *still, *onto], [*cards, listed], accounts=(CASH, CARD), stretches=ds.stretches)
    assert counted(ds, today, item)["cash"][0] == (today, Decimal(5000))


def test_a_bill_nobody_is_seen_paying_is_not_late_after_its_day():
    """A card whose statement has not come may have paid it: only a card's own statement is owed until a document
    shows it paid."""
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 11, 19), 30000)])
    bill = replace(due(date(2026, 11, 18), "Örnek Elektrik", "", 750, PaymentKind.BILL), asks=True, bill="fatura-1")
    assert counted(ds, date(2026, 11, 20), bill)["cash"] == []
    before = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 11, 16), 30000)])
    assert counted(before, date(2026, 11, 17), bill)["cash"] == [(date(2026, 11, 18), Decimal(750))]


def test_a_payment_a_document_tells_first_leaves_the_account_it_can_have_left():
    """A card's statement or receipt tells its payment before the paying account's list does."""
    slip = tx(date(2026, 11, 18), "Dekont", 5000, TransactionKind.CARD_PAYMENT_NO_STATEMENT, "card")
    today = date(2026, 11, 21)

    def told(cash: date, vakif: date) -> dict[str, list[tuple[date, Decimal]]]:
        lists = [
            account_list("cash", date(2026, 7, 1), cash, 30000),
            account_list("vakif", date(2026, 7, 1), vakif, 9000),
        ]
        used = tx(date(2026, 10, 18), "Kart ödemesi", 5000, TransactionKind.CARD_PAYMENT)
        used.description = "5555 66** **** 1234 NO.LU KARTA ÖDEME"
        return counted(dataset([used, slip], lists), today)

    paid = [(date(2026, 11, 18), Decimal(5000))]
    # A card no statement of which has come: its receipt alone tells the payment, which the account that pays it made.
    assert told(date(2026, 10, 31), date(2026, 10, 31)) == {"cash": paid, "vakif": []}
    # That account's list reaches the day without it: another one paid, as long as its own list does not.
    assert told(date(2026, 11, 20), date(2026, 10, 31)) == {"cash": [], "vakif": paid}
    assert told(date(2026, 11, 20), date(2026, 11, 20)) == {"cash": [], "vakif": []}
    # With foreign currency alone, it is paid from that, as long as its own list has not reached the day. What the
    # card's statement asks is owed the same way: on its day, or late once the list shows the day without it.
    item = asked(date(2026, 11, 19), 700)
    for until, loose in (
        (date(2026, 10, 31), [*paid, (date(2026, 11, 19), Decimal(700))]),
        (date(2026, 11, 20), [(today, Decimal(700))]),
    ):
        abroad = dataset([slip], [account_list("usd", date(2026, 7, 1), until, 500)], accounts=(CARD, USD))
        result = forecast(abroad, interpret(abroad), today, [item])
        assert [(i.day, i.amount) for i in result.loose] == loose


def test_a_loan_installment_its_receipt_tells_has_left_the_account_before_its_list_says_so():
    """The next installment is reckoned from the receipt: this one was on nobody's balance."""
    receipts = [
        ReceiptLine(
            tx(date(2026, m, 15), title, amount, kind, "qnb-kredi-5678"), f"r{m}", NO_STATEMENT, Decimal(amount)
        )
        for m in range(6, 12)
        for title, amount, kind in (
            ("Anapara", 3000, TransactionKind.LOAN_PRINCIPAL),
            ("Faiz", 2000, TransactionKind.INTEREST_FEE),
        )
    ]

    def paid(until: date) -> list[tuple[date, Decimal]]:
        ds = dataset(
            [line.txn for line in receipts],
            [account_list("qnb-cash", date(2026, 7, 1), until, 50000)],
            accounts=(QNB, LOAN),
            receipts=receipts,
        )
        return counted(ds, date(2026, 11, 20))["qnb-cash"]

    assert paid(date(2026, 10, 31)) == [(date(2026, 11, 15), Decimal(5000))]
    assert paid(date(2026, 11, 16)) == []  # in the balance


def test_a_card_due_at_the_turn_of_the_month_is_paid_its_usual_bill():
    """Paid on the 1st and the 31st, a month had two payments of it or none: the next bill was half as large again."""
    statements, day = [], date(2026, 5, 21)
    while day <= date(2026, 11, 21):
        due_day = day + timedelta(days=10)  # the 31st, or the 1st after a month of thirty days
        statements.append(card_statement(day, 6000, 6000, due=due_day))
        day = add_months(day, 1)
    paid = [
        tx(
            s.due_date or s.cut_date,
            "Kart ödemesi",
            6000,
            TransactionKind.CARD_PAYMENT,
            description="•1234 KART ÖDEMESİ",
        )
        for s in statements[:-1]
    ]
    lists = [account_list("cash", date(2026, 4, 1), date(2026, 11, 25), 50000)]
    ds = dataset(paid, [*lists, *statements], coverage={"cash": dict.fromkeys(MONTHS, 1.0)})
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 26), []).accounts
    assert [(d.day, d.amount) for d in cash.card_dues] == [(date(2026, 12, 31), Decimal(6000))]


# --- the forecast ---------------------------------------------------------------------------------------------


def test_the_forecast_runs_day_by_day_and_says_where_an_account_goes_below_zero():
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000)])
    items = [
        due(date(2026, 11, 3), "Ev kirası", "cash", 15000),
        due(date(2026, 11, 9), "Örnek Müzik", "card", "99.99"),  # on the card: it reaches the account as a card payment
        due(date(2026, 12, 1), "Örnek İşveren", "cash", -40000, PaymentKind.INCOME),
    ]
    result = forecast(ds, interpret(ds), date(2026, 11, 1), items)
    assert (result.label, result.today, result.end) == (ESTIMATE, date(2026, 11, 1), date(2026, 12, 30))
    (cash,) = result.accounts
    assert len(cash.days) == 60 and cash.days[0] == (date(2026, 11, 1), Decimal(1000))
    assert cash.negative == (date(2026, 11, 3), Decimal(-14000)) == cash.lowest
    assert cash.end == Decimal(26000)
    assert [item.title for item in cash.items] == ["Ev kirası", "Örnek İşveren"]
    assert result.elsewhere == [items[1]]
    assert "Kartla ödenen 1 kalem kartın ekstresine girer; hesaptan kart ödemesiyle çıkar." in result.notes
    assert cash.notes[0] == (
        "Başlangıç: 31.10.2026 tarihli hesap dökümünün kapanış bakiyesi 1.000,00 TL; 31.10.2026 sonrasının "
        "hareketleri belgelerde yok."
    )
    assert cash.notes[1].startswith("Seri dışı çıkışlar tahmin edilmedi")
    # No overdraft rate in the documents: no interest estimate.
    assert cash.interest is None and cash.notes[-1] == "KMH faiz oranı belgelerde yazmadığı için faiz tahmin edilmedi."
    (rated,) = forecast(ds, interpret(ds), date(2026, 11, 1), items, overdraft_rates={"cash": Decimal("0.05")}).accounts
    assert rated.interest == Decimal("644.38")  # 14.000 TL for the 28 days to 30 November at 5% a month
    assert rated.notes[-1] == "KMH faizi: belgedeki aylık %5,00 oranıyla, eksi günler için yaklaşık 644,38 TL."


def test_the_spread_lowers_the_balance_every_day_by_its_months_share():
    coverage = {"cash": dict.fromkeys(MONTHS, 1.0) | {"2026-10": 0.5}}
    txns = [tx(date(int(m[:4]), int(m[5:]), 10), "Ayşe Örnek", 3000, TransactionKind.P2P_TRANSFER) for m in MONTHS]
    ds = dataset(txns, [account_list("cash", date(2026, 4, 1), date(2026, 10, 15), 10000)], coverage=coverage)
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 1), []).accounts
    # The list ends on 15 October: the 16 days after it spend their share too (16 × 3.000 / 31 = 1.548,39 TL).
    assert cash.days[0] == (date(2026, 11, 1), Decimal("8351.61"))
    assert cash.days[29] == (date(2026, 11, 30), Decimal("5451.61"))
    assert cash.notes[1] == (
        "16.10.2026–31.10.2026 arası için belgelerin henüz göstermediği beklenenler de sayıldı: seri dışı "
        "çıkışlardan 1.548,39 TL."
    )
    assert cash.notes[2] == (
        "Seri dışı çıkışlar: Nisan 2026 – Eylül 2026 arasındaki 6 tam ayın medyanı, ayda 3.000,00 TL, günlere yayıldı."
    )


def test_what_was_expected_on_the_days_the_documents_do_not_reach_yet_is_in_todays_balance():
    # The list ends on 31 October and today is 2 November: the salary due on the 1st is expected, not lost.
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000)])
    today = date(2026, 11, 2)
    assert counted_from(ds, today) == date(2026, 11, 1) - timedelta(days=CARD_LATE)
    items = [
        due(date(2026, 10, 21), "Eski kalem", "cash", 500),  # the list passed its day long ago without it
        due(date(2026, 11, 1), "Örnek İşveren", "cash", -40000, PaymentKind.INCOME),
        due(date(2026, 11, 1), "Örnek Müzik", "card", "99.99"),  # nobody's balance: not listed before today
        due(date(2026, 11, 3), "Ev kirası", "cash", 15000),
    ]
    result = forecast(ds, interpret(ds), today, items)
    (cash,) = result.accounts
    assert cash.days[0] == (today, Decimal(41000)) and cash.days[1] == (date(2026, 11, 3), Decimal(26000))
    assert cash.lowest == (date(2026, 11, 3), Decimal(26000)) and cash.negative is None
    assert [item.title for item in cash.items] == ["Örnek İşveren", "Ev kirası"]
    assert result.elsewhere == []
    assert cash.notes[1] == (
        "01.11.2026 günü için belgelerin henüz göstermediği beklenenler de sayıldı: 1 kalem (+40.000,00 TL)."
    )


def test_what_the_list_passed_without_showing_is_late_not_gone():
    """The salary due on the 5th is not on the list of the 6th: it is still expected. Until v1.3.0's review it was
    gone from the day after, and the next one was a month away."""
    salary = due(date(2026, 11, 5), "Örnek İşveren", "cash", -40000, PaymentKind.INCOME)

    def expected(cut: date, today: date) -> list[tuple[date, date | None]]:
        ds = dataset(statements=[account_list("cash", date(2026, 7, 1), cut, 1000)])
        (cash,) = forecast(ds, interpret(ds), today, [salary]).accounts
        return [(item.day, item.late) for item in cash.items]

    assert expected(date(2026, 11, 4), date(2026, 11, 5)) == [(date(2026, 11, 5), None)]
    # The list goes up to the day itself, or a day further: it comes on the first day the list does not show, today.
    assert expected(date(2026, 11, 5), date(2026, 11, 6)) == [(date(2026, 11, 6), date(2026, 11, 5))]
    assert expected(date(2026, 11, 6), date(2026, 11, 6)) == [(date(2026, 11, 6), date(2026, 11, 5))]
    assert expected(date(2026, 11, 15), date(2026, 11, 15)) == [(date(2026, 11, 15), date(2026, 11, 5))]
    assert expected(date(2026, 11, 16), date(2026, 11, 16)) == []  # eleven days on it has not been late: it is over


def test_a_balance_a_notice_prints_knows_of_the_days_before_it():
    # The notice tells the balance, not the rows before it: a payment no document shows may well be in it.
    ds = dataset(receipts=[receipt(date(2026, 11, 10), 500, CONFIRMED, "vakif", balance=2000)])
    today = date(2026, 11, 12)
    items = [due(date(2026, 11, 9), "Ev kirası", "vakif", 1000), due(date(2026, 11, 11), "Aidat", "vakif", 300)]
    (vakif,) = forecast(ds, interpret(ds), today, items).accounts
    assert [item.title for item in vakif.items] == ["Aidat"]


def test_a_balance_older_than_the_days_ahead_is_not_carried_over_that_many_days_of_guesses():
    ds = dataset(statements=[account_list("cash", date(2026, 1, 1), date(2026, 1, 31), 1000)])
    today = date(2026, 11, 2)  # 275 days after the list: what came between is anyone's guess
    items = [due(date(2026, 10, 30), "Ev kirası", "cash", 15000), due(date(2026, 11, 3), "Ev kirası", "cash", 15000)]
    (cash,) = forecast(ds, interpret(ds), today, items).accounts
    assert cash.days[0] == (today, Decimal(1000)) and [item.day for item in cash.items] == [date(2026, 11, 3)]
    assert cash.notes[1] == "Son bakiye 275 gün önceki: aradaki günler tahmin edilmedi, öngörü o bakiyeden başlıyor."


def test_the_calendar_brings_the_forecast_the_days_before_today_its_documents_do_not_reach():
    salary = [
        tx(d, "Örnek İşveren", -40000, TransactionKind.INCOME, category="Maaş")
        for d in (date(2026, m, 1) for m in range(5, 11))
    ]
    ds = dataset(salary, [account_list("cash", date(2026, 5, 1), date(2026, 10, 31), 1000)])
    ins, today = interpret(ds), date(2026, 11, 2)
    assert [item.day for item in upcoming(ds, ins, today)] == [date(2026, 12, 1)]  # the calendar looks ahead
    items = upcoming(ds, ins, today, since=counted_from(ds, today))
    assert [item.day for item in items] == [date(2026, 11, 1), date(2026, 12, 1)]
    (cash,) = forecast(ds, ins, today, items).accounts
    assert cash.days[0] == (today, Decimal(41000))


def test_an_income_into_a_currency_account_counts_from_the_day_its_own_list_ends():
    """A salary in euros that came yesterday, in no document yet, is still money on its way: it was gone from the day
    after, although the current account's was not."""
    lists = [
        account_list("cash", date(2026, 7, 1), date(2026, 11, 16), 1000),
        account_list("usd", date(2026, 7, 1), date(2026, 10, 31), 500),
    ]
    ds = dataset(statements=lists, accounts=(CASH, USD))
    today = date(2026, 11, 17)
    assert counted_from(ds, today) == date(2026, 11, 1) - timedelta(days=CARD_LATE)
    salary = due(date(2026, 11, 16), "Örnek İşveren", "usd", -50000, PaymentKind.INCOME)
    result = forecast(ds, interpret(ds), today, [salary])
    assert result.outside_income == [salary] and result.elsewhere == []
    assert result.coming(today) == Decimal(50000)


def test_a_payment_from_an_account_without_a_balance_is_paid_all_the_same():
    ds = dataset(
        statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 20000)], accounts=(CASH, GARANTI)
    )
    items = [
        due(date(2026, 11, 5), "Aidat", "garanti", 900),
        due(date(2026, 11, 6), "Örnek Elektrik A.Ş.", "", 700, PaymentKind.BILL),  # a seller's first bill
        due(date(2026, 11, 7), "Örnek Kiracı", "garanti", -8000, PaymentKind.INCOME),
    ]
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 1), items).accounts
    assert [(i.title, i.account) for i in cash.items] == [
        ("Aidat", "cash"),
        ("Örnek Elektrik A.Ş.", "cash"),
        ("Örnek Kiracı", "cash"),
    ]
    assert cash.end == Decimal(20000 - 900 - 700 + 8000)
    assert cash.items[2].basis == "beklenen; geldiği hesabın bakiyesi belgelerde yok, Örnek Vadesiz TL hesabına sayıldı"


def test_accounts_without_a_balance_known_today_are_left_out_and_say_why():
    statements = [
        account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000),
        account_list("usd", date(2026, 7, 1), date(2026, 10, 31), 500),
        account_list("old", date(2024, 1, 17), date(2024, 1, 17), 7500),  # only the passbook sent when it opened
    ]
    rows = [receipt(date(2026, 9, 10), 1250, NO_STATEMENT, "garanti")]  # receipts print no balance
    ds = dataset(statements=statements, receipts=rows, accounts=(CASH, USD, OLD, GARANTI))
    result = forecast(ds, interpret(ds), date(2026, 11, 1), [])
    assert [a.account for a in result.accounts] == ["cash"]
    assert result.skipped == [  # by the accounts' labels
        ("garanti", "bakiyesi hiçbir belgede yazmıyor"),
        ("usd", "döviz ya da altın hesabı: değeri kurla değişir, öngörü TL hesapları içindir"),
        ("old", "son bakiye 17.01.2024 tarihli; bugünkü bakiyesi belgelerde yok"),
    ]


def test_a_loan_installment_leaves_its_banks_only_tl_account():
    statements = [account_list("qnb-cash", date(2026, 7, 1), date(2026, 10, 31), 5000)]
    item = due(date(2026, 11, 5), LOAN.label, LOAN.id, "2512.40", PaymentKind.LOAN)
    ds = dataset(statements=statements, accounts=(QNB, LOAN))
    (qnb,) = forecast(ds, interpret(ds), date(2026, 11, 1), [item]).accounts
    assert qnb.items[0].account == "qnb-cash" and qnb.end == Decimal("2487.60")
    assert qnb.items[0].basis.endswith("ödeyen hesap QNB Vadesiz TL sayıldı (bankanın tek TL hesabı)")
    two = statements + [account_list("qnb-other", date(2026, 7, 1), date(2026, 10, 31), 100)]
    ds = dataset(statements=two, accounts=(QNB, QNB_OTHER, LOAN))
    result = forecast(ds, interpret(ds), date(2026, 11, 1), [item])
    paying = {a.account: [i.basis for i in a.items] for a in result.accounts}
    assert result.elsewhere == [] and paying["qnb-other"] == []
    assert paying["qnb-cash"] == [
        "beklenen; ödeyen hesap QNB Vadesiz TL sayıldı (bankanın TL hesaplarından en çok ödeme yapılanı)"
    ]


@pytest.mark.parametrize("days", [1, 14, 60])
def test_the_forecast_has_one_balance_a_day(days):
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000)])
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 1), [], days=days).accounts
    assert len(cash.days) == days and cash.days[-1][0] == date(2026, 10, 31) + timedelta(days=days)


# --- which days below zero warn ----------------------------------------------------------------------------------


def test_an_overdraft_account_below_zero_warns_of_nothing_its_credit_in_use_is_no_news():
    ds = dataset(
        statements=[account_list("qnb-other", date(2026, 7, 1), date(2026, 10, 31), -24000)], accounts=(QNB_OTHER,)
    )
    (overdraft,) = forecast(ds, interpret(ds), date(2026, 11, 1), []).accounts
    assert overdraft.negative == (date(2026, 11, 1), Decimal(-24000))  # the chart still shows where it stands
    assert overdraft.warning is None
    assert "Ek hesap (KMH): eksi bakiye kullanılan krediyi gösterir; eksiye düşmesi uyarı sayılmaz." in overdraft.notes


def test_an_account_the_user_tops_up_for_what_it_pays_warns_of_nothing_and_says_why():
    # Each month 5.000 TL comes in from another own account and pays the card: the balance stays near zero, and the
    # card payments the forecast spreads take it below it without the transfers that would come.
    coverage = {"cash": dict.fromkeys(MONTHS, 1.0)}
    txns = []
    for m in MONTHS:
        year, month = int(m[:4]), int(m[5:])
        txns.append(tx(date(year, month, 5), "Kendi hesabınızdan", -5000, TransactionKind.OWN_TRANSFER))
        txns.append(tx(date(year, month, 6), "Kart ödemesi", 5000, TransactionKind.CARD_PAYMENT))
    ds = dataset(txns, [account_list("cash", date(2026, 4, 1), date(2026, 10, 31), 0)], coverage=coverage)
    (cash,) = forecast(ds, interpret(ds), date(2026, 11, 1), []).accounts
    assert cash.negative is not None and cash.warning is None
    assert cash.notes[-1] == (
        "Bu hesaba kendi hesaplarınızdan düzenli para aktarılıyor: Nisan 2026 – Eylül 2026 arasında 30.000,00 TL geldi, "
        "hesaptan 30.000,00 TL çıktı. Öngörü bu aktarmaları saymaz; bu hesabın eksi günleri uyarı sayılmaz."
    )


def test_the_accounts_total_warns_when_it_goes_below_zero_and_says_more_than_one_account():
    # The rent takes the TL account below zero; the overdraft account says nothing of itself, but the total does.
    statements = [
        account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 6000),
        account_list("qnb-other", date(2026, 7, 1), date(2026, 10, 31), -2000),
    ]
    ds = dataset(statements=statements, accounts=(CASH, QNB_OTHER))
    result = forecast(ds, interpret(ds), date(2026, 11, 1), [due(date(2026, 11, 3), "Ev kirası", "cash", 5000)])
    assert result.total_negative == (date(2026, 11, 3), Decimal(-1000))
    assert result.warnings == [("", (date(2026, 11, 3), Decimal(-1000)))]  # the cash account stays at 1.000 TL
    assert result.total_lowest == (date(2026, 11, 3), Decimal(-1000))  # the first day of the lowest
    assert result.expects_income is False


def test_the_total_says_its_lowest_and_whether_an_income_comes():
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000)])
    items = [due(date(2026, 11, 3), "Ev kirası", "cash", 5000), due(date(2026, 11, 10), "Maaş", "cash", -3000)]
    result = forecast(ds, interpret(ds), date(2026, 11, 1), items)
    assert result.total_lowest == (date(2026, 11, 3), Decimal(-4000)) and result.expects_income


def test_one_account_below_zero_is_told_once_not_again_as_the_total():
    ds = dataset(statements=[account_list("cash", date(2026, 7, 1), date(2026, 10, 31), 1000)])
    result = forecast(ds, interpret(ds), date(2026, 11, 1), [due(date(2026, 11, 3), "Ev kirası", "cash", 15000)])
    assert result.warnings == [("cash", (date(2026, 11, 3), Decimal(-14000)))]


def test_a_total_below_zero_already_today_is_no_forecast_and_warns_of_nothing():
    ds = dataset(
        statements=[account_list("qnb-other", date(2026, 7, 1), date(2026, 10, 31), -500)], accounts=(QNB_OTHER,)
    )
    assert forecast(ds, interpret(ds), date(2026, 11, 1), []).warnings == []
