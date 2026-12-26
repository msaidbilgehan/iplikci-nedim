"""Month-end closing and reports: when a month closes, what an ended month's next documents add, the pages."""

from datetime import date, datetime
from decimal import Decimal

import pytest

from iplikci import cli, month_end
from iplikci.analysis import Dataset, build
from iplikci.categorize import Categorizer
from iplikci.domain.codes import AccountType, TransactionKind
from iplikci.domain.dates import Cut
from iplikci.domain.models import Account, ParseResult, Security, Statement, Transaction
from iplikci.fakes import teb
from iplikci.insights import complete_months, interpret, tl
from iplikci.parsers.contract import Document

from conftest import JANUARY, RULES, add

HOLDER = "ÖRNEK KULLANICI"
CHECKING = Account("teb-123456789", "TEB Vadesiz TL 123456789", "TEB", AccountType.CURRENT, number="123456789")
CARD = Account("teb-4321", "TEB Bonus •4321", "TEB", AccountType.CREDIT_CARD, number="4321")
STOCKS = Account(
    "garanti-yatirim-1-101", "Garanti BBVA Yatırım 1-101", "Garanti BBVA", AccountType.BROKERAGE, number="1-101"
)


@pytest.fixture(scope="module")
def cat(tmp_path_factory):
    rules = tmp_path_factory.mktemp("kurallar") / "kategoriler.yaml"
    rules.write_text(RULES, encoding="utf-8")
    return Categorizer(rules)


def spend(
    d: date, desc: str, amount: Decimal, account: Account = CARD, kind: TransactionKind = TransactionKind.PURCHASE
) -> Transaction:
    return Transaction(d, desc, amount, kind, account.id, source="belge")


def listing(
    start: date, end: date, *rows: Transaction, checks: tuple[int, int] = (1, 1), opening: Decimal = Decimal(5000)
) -> ParseResult:
    closing = round(opening - sum(r.amount for r in rows), 2)
    s = Statement(
        CHECKING.id,
        end,
        "TRY",
        f"liste-{end}.xls",
        opening,
        closing,
        list(rows),
        start=start,
        checks_ok=checks[0],
        checks_total=checks[1],
        balances={f"{end:%Y-%m}": closing},
    )
    return ParseResult("liste", accounts=[CHECKING], statements=[s])


def card(cut: date, *rows: Transaction, previous: Decimal = Decimal(0), next_cut: date | None = None) -> ParseResult:
    s = Statement(
        CARD.id,
        cut,
        "TRY",
        f"ekstre-{cut}.pdf",
        previous,
        round(previous + sum(r.amount for r in rows), 2),
        list(rows),
        next_cut=next_cut,
    )
    return ParseResult("ekstre", accounts=[CARD], statements=[s])


def brokerage(month_start: date, month_last: date) -> ParseResult:
    s = Statement(
        STOCKS.id,
        month_last,
        "TRY",
        "hisse.pdf",
        Decimal(100),
        Decimal(100),
        [],
        start=month_start,
        checks_ok=1,
        checks_total=1,
        securities=[Security("ORNEK", "Örnek A.Ş.", Decimal(10), Decimal(2500), month_last)],
    )
    return ParseResult("hisse", accounts=[STOCKS], statements=[s])


def receipt(d: date, amount: Decimal, account: Account = CHECKING) -> ParseResult:
    t = Transaction(d, "Giden FAST → ALİ VELİ", amount, "aday", account.id, counterparty="ALİ VELİ", source="dekont")
    return ParseResult("dekont", accounts=[account], transactions=[t], receipt_key=f"r-{d}", holder=HOLDER)


def ledger(cat, *results: ParseResult) -> Dataset:
    docs = [(Document(f"{i}.pdf", "test", b"", f"sha{i}"), r, None) for i, r in enumerate(results)]
    return build(docs, cat, {"ad_soyad": HOLDER})


def month(cat, today: date, which: str, *results: ParseResult) -> month_end.MonthEnd:
    ds = ledger(cat, *results)
    [me] = month_end.build(ds, interpret(ds), today=today, months=[which])
    return me


def autumn(*extra: ParseResult) -> list[ParseResult]:
    """A checking account listed through October and a card whose statements cover it (cut on the 18th)."""
    return [
        listing(date(2026, 9, 1), date(2026, 10, 31), spend(date(2026, 10, 5), "MARKET", Decimal(400), CHECKING)),
        card(date(2026, 9, 18)),
        card(date(2026, 10, 18), spend(date(2026, 10, 2), "ORNEK KAHVE", Decimal(120))),
        card(date(2026, 11, 18), spend(date(2026, 10, 25), "MARKET ALISVERIS", Decimal(300))),
        *extra,
    ]


def by_label(me: month_end.MonthEnd) -> dict[str, month_end.AccountClose]:
    return {a.account.label: a for a in me.accounts}


# --- closing -----------------------------------------------------------------------------------------


def test_a_month_closes_when_every_account_covers_it_and_checks_out(cat):
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn())
    assert me.status == month_end.CLOSED
    assert {a.status for a in me.accounts} == {month_end.CLOSED}
    assert me.summary.startswith("Bütün hesapların belgeleri ayın tamamını kapsıyor")
    assert me.totals.expense == Decimal(820) and me.totals.income == Decimal(0)


def test_an_ended_month_says_which_days_the_statement_after_the_next_cut_adds(cat):
    # The statement of 18 October prints no next cut: the next one is reckoned a month on and said with "~".
    me = month(cat, date(2026, 11, 10), "2026-10", *autumn()[:-1])
    assert me.status == month_end.WAITING
    waiting = by_label(me)["TEB Bonus •4321"]
    assert (waiting.status, waiting.next_cut, waiting.late) == (
        month_end.WAITING,
        Cut(date(2026, 11, 18), printed=False),
        False,
    )
    # The user calls the statement cut in October the October statement and has sent it: the note says it came.
    added = "19–31 Ekim harcamaları ~18 Kasım kesimli ekstreyle eklenecek"
    came = "Ekim ekstresi (18.10.2026 kesimli) geldi"
    comes = "yeni ekstre kesimden sonra e-postayla gelir (kesim günü tahmini)"
    assert (waiting.waiting_for, waiting.note) == (added, f"{came}; {comes}")
    assert waiting.said == f"{came}; {added}; {comes}"  # alone, the note says what is added too
    # The month itself is over; with no complete month before it, nothing tells how much its last days hold.
    assert (me.label, me.rest, me.nearly_complete) == ("Bitti", None, False)
    assert me.summary == f"TEB Bonus •4321: {added}. Rakamlar o zaman artabilir."
    assert me.closes_by == date(2026, 11, 18)


def test_an_ended_month_names_the_statement_to_come_by_the_cut_the_one_before_prints(cat):
    # A statement runs from one cut to the next, so October's last days come with the one cut in November. The bank
    # moves the cut day: the statement of 18 October prints 17 November for the next one, and that is the day.
    *before, _, _ = autumn()
    me = month(cat, date(2026, 11, 10), "2026-10", *before, card(date(2026, 10, 18), next_cut=date(2026, 11, 17)))
    waiting = by_label(me)["TEB Bonus •4321"]
    assert (waiting.next_cut, waiting.closes_by, me.closes_by) == (
        Cut(date(2026, 11, 17), printed=True),
        date(2026, 11, 17),
        date(2026, 11, 17),
    )
    assert waiting.waiting_for == "19–31 Ekim harcamaları 17 Kasım kesimli ekstreyle eklenecek"
    assert waiting.note == "Ekim ekstresi (18.10.2026 kesimli) geldi; yeni ekstre kesimden sonra e-postayla gelir"


@pytest.mark.parametrize(
    ("day", "to_come"),
    [(date(2026, 11, 16), True), (date(2026, 11, 17), True), (date(2026, 11, 18), False)],
)
def test_a_statement_is_there_the_day_after_its_cut_not_on_the_cut_day(cat, day, to_come):
    # The bank makes it in the night after the cut: on the cut day the newest one to download is still the last one.
    *before, _, _ = autumn()
    me = month(cat, day, "2026-10", *before, card(date(2026, 10, 18), next_cut=date(2026, 11, 17)))
    assert by_label(me)["TEB Bonus •4321"].to_come is to_come


def test_days_past_the_next_cut_wait_for_the_statement_after_it_too_and_the_first_is_late(cat):
    # The statement cut on 18 September is the newest: October needs the one cut on 18 October, which it printed and
    # which is days late, and the one after it. The card is in use: its statement leaves a debt.
    listed = listing(date(2026, 9, 1), date(2026, 10, 31))
    used = card(date(2026, 9, 18), spend(date(2026, 9, 2), "ORNEK KAHVE", Decimal(120)), next_cut=date(2026, 10, 18))
    me = month(cat, date(2026, 11, 10), "2026-10", listed, used)
    waiting = by_label(me)["TEB Bonus •4321"]
    assert waiting.awaited == [Cut(date(2026, 10, 18), printed=True), Cut(date(2026, 11, 18), printed=False)]
    assert waiting.late and me.closes_by is None
    added = "1–31 Ekim harcamaları 18 Ekim kesimli ve sonraki ekstreyle eklenecek (ekstre gecikti)"
    assert waiting.waiting_for == added
    # No statement was cut in October yet: there is none to say it came.
    assert waiting.note.startswith("ilki kesimden sonra e-postayla gelir; beklenen tarih geçti")
    assert waiting.said == f"{added}; {waiting.note}"


def test_a_statement_past_its_cut_date_is_late(cat):
    me = month(cat, date(2026, 11, 30), "2026-10", *autumn()[:-1])
    assert by_label(me)["TEB Bonus •4321"].late
    assert "e-posta gelmediyse ekstreyi bankadan indirin" in by_label(me)["TEB Bonus •4321"].note


def test_a_missing_list_between_two_others_is_a_document_to_download(cat):
    me = month(
        cat,
        date(2026, 12, 5),
        "2026-10",
        listing(date(2026, 9, 1), date(2026, 9, 30)),
        listing(date(2026, 11, 1), date(2026, 11, 30)),
    )
    checking = by_label(me)["TEB Vadesiz TL 123456789"]
    assert (me.status, checking.status, checking.covered, checking.needed) == (
        month_end.MISSING,
        month_end.MISSING,
        0,
        31,
    )
    assert (checking.waiting_for, checking.note) == (
        "1–31 Ekim için hesap dökümü eksik",
        "bankadan indirip Belge ekle'den yükleyin",
    )
    assert me.summary == "Kapanması için eksik belge var: TEB Vadesiz TL 123456789 (1–31 Ekim için hesap dökümü eksik)."


def test_a_list_that_does_not_check_out_or_misses_a_receipt_needs_a_look(cat):
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn(receipt(date(2026, 10, 10), Decimal(300))))
    checking = by_label(me)["TEB Vadesiz TL 123456789"]
    assert (me.status, checking.status) == (month_end.CHECK, month_end.CHECK)
    assert checking.waiting_for == checking.said == "1 dekont satırı ekstrede yok" and checking.note == ""
    assert [line.txn.amount for line in me.unmatched] == [Decimal(300)]

    me = month(cat, date(2026, 11, 25), "2026-10", listing(date(2026, 10, 1), date(2026, 10, 31), checks=(3, 4)))
    assert me.status == month_end.CHECK
    assert by_label(me)["TEB Vadesiz TL 123456789"].said == "01.10–31.10 dökümünde bakiye 3/4 satır tutarlı"


SAVINGS = Account("vakifbank-0012345", "Vakıfbank Vadesiz USD …012345", "Vakıfbank", AccountType.FX, "USD", "0012345")


def passbook(day: date) -> ParseResult:
    s = Statement(SAVINGS.id, day, "USD", "e-cuzdan.pdf", Decimal(0), Decimal(0), [], start=day, one_off=True)
    return ParseResult("cuzdan", accounts=[SAVINGS], statements=[s])


def test_an_account_known_only_from_its_passbook_holds_no_month_after_it(cat):
    # The bank mailed the passbook once, when the account opened; no list of it ever comes by e-mail.
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn(passbook(date(2026, 9, 2))))
    assert me.status == month_end.CLOSED
    assert "Vakıfbank Vadesiz USD …012345" not in by_label(me)
    me = month(cat, date(2026, 11, 25), "2026-09", *autumn(passbook(date(2026, 9, 2))))
    savings = by_label(me)["Vakıfbank Vadesiz USD …012345"]
    assert (savings.status, savings.needed, savings.covered) == (month_end.CLOSED, 1, 1)
    assert savings.note == "02.09.2026 tarihli e-cüzdandan sonrası için banka e-postayla döküm göndermiyor"
    # A list of the account that came after all is awaited again, as any other list.
    later = listing(date(2026, 10, 1), date(2026, 10, 15))
    later.accounts, later.statements[0].account = [SAVINGS], SAVINGS.id
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn(passbook(date(2026, 9, 2)), later))
    assert by_label(me)["Vakıfbank Vadesiz USD …012345"].status == month_end.WAITING


def test_the_brokerage_statement_never_holds_the_month_open(cat):
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn(brokerage(date(2026, 9, 1), date(2026, 9, 30))))
    stocks = by_label(me)["Garanti BBVA Yatırım 1-101"]
    assert (stocks.status, stocks.blocking, me.status) == (month_end.WAITING, False, month_end.CLOSED)
    # The October statement comes in the first days of November: on the 25th it is late.
    assert stocks.said == (
        "1–31 Ekim hareketleri ekstreyle eklenecek (ekstre gecikti); ay sonu ekstresi e-postayla gelir; beklenen tarih "
        "geçti: e-posta gelmediyse ekstreyi bankadan indirin"
    )


def test_the_current_month_runs_and_counts_its_provisional_receipts(cat):
    me = month(cat, date(2026, 11, 12), "2026-11", *autumn(receipt(date(2026, 11, 3), Decimal(250))))
    assert me.status == month_end.RUNNING
    assert [t.amount for t in me.provisional] == [Decimal(250)]
    assert "1 işlem dekontlardan geçici olarak işlendi" in me.summary
    assert by_label(me)["TEB Vadesiz TL 123456789"].needed == 12  # the days so far


def test_income_is_unknown_in_a_month_only_card_statements_cover(cat):
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn()[1:])
    assert me.totals.income is None and me.totals.left is None
    assert me.income_note == "bu ay için hesap dökümü yok: gelir bilinmiyor"


def test_the_current_month_knows_its_income_from_a_list_of_its_days_so_far(cat):
    pay = Transaction(
        date(2026, 11, 3), "MAAS ODEMESI", Decimal(-1000), TransactionKind.INCOME, CHECKING.id, source="belge"
    )
    me = month(cat, date(2026, 11, 12), "2026-11", listing(date(2026, 11, 1), date(2026, 11, 12), pay))
    assert (me.status, me.totals.income, me.income_note) == (month_end.RUNNING, Decimal(1000), month_end.INCOME_NOTE)


def salary(d: date) -> Transaction:
    return Transaction(d, "ORNEK ISVEREN MAAS", Decimal(-40000), TransactionKind.INCOME, CHECKING.id, source="belge")


def test_a_salary_missing_from_a_month_its_list_covers_only_partly_is_not_put_down_to_its_payment_day(cat):
    # The salary comes on the 1st; 1–4 July were never downloaded, so July's may be on a day no list covers.
    first = listing(date(2026, 5, 1), date(2026, 6, 30), salary(date(2026, 5, 1)), salary(date(2026, 6, 1)))
    later = listing(date(2026, 7, 5), date(2026, 9, 30), salary(date(2026, 8, 1)), salary(date(2026, 9, 1)))
    me = month(cat, date(2026, 10, 15), "2026-07", first, later)
    assert (me.status, me.totals.income) == (month_end.MISSING, Decimal(0))
    assert me.income_note == (
        "gelir eksik olabilir: TEB Vadesiz TL 123456789 dökümü ayın tamamını kapsamıyor; maaş bu ay görünmüyor: "
        "dökümün kapsamadığı günlerde yatmış olabilir"
    )
    # A month the list covers in full: the salary came on the last day of the month before.
    days = (date(2026, 5, 1), date(2026, 6, 1), date(2026, 7, 1), date(2026, 7, 31), date(2026, 9, 1))
    me = month(cat, date(2026, 10, 15), "2026-08", listing(date(2026, 5, 1), date(2026, 9, 30), *map(salary, days)))
    assert me.income_note == "maaş bu ay görünmüyor: ödeme günü bir önceki ya da sonraki aya denk geldi"


def test_a_month_end_balance_is_the_one_the_list_printed(cat):
    me = month(cat, date(2026, 11, 25), "2026-10", *autumn())
    assert by_label(me)["TEB Vadesiz TL 123456789"].balance == Decimal(4600)
    assert by_label(me)["TEB Bonus •4321"].balance is None  # a card's balance is its statement total


# --- pages ---------------------------------------------------------------------------------------------


def test_pages_escape_statement_text_and_carry_no_script(cat, tmp_path):
    shop = spend(date(2026, 10, 2), '<img src=x onerror="alert(1)"> KAHVE', Decimal(120))
    docs = [
        (Document(f"{i}.pdf", "test", b"", f"sha{i}"), r, None)
        for i, r in enumerate([listing(date(2026, 9, 1), date(2026, 10, 31)), card(date(2026, 10, 18), shop)])
    ]
    ds = build(docs, cat, {"ad_soyad": HOLDER})
    months = month_end.build(ds, interpret(ds), today=date(2026, 11, 2))
    written = month_end.write_all(months, ds, tmp_path / "ay-sonu", made=datetime(2026, 11, 2, 9, 30))
    assert [p.name for p in written] == ["2026-09.html", "2026-10.html", "2026-11.html", "index.html"]
    page = (tmp_path / "ay-sonu" / "2026-10.html").read_text(encoding="utf-8")
    assert "<script" not in page and "<img" not in page and "&lt;img src=x" in page
    assert f'content="{month_end.CSP}"' in page.replace("&#x27;", "'")
    assert '<a href="2026-09.html">' in page and '<a href="2026-11.html">' in page
    assert 'href="../gider_raporu.html"' in page
    index = (tmp_path / "ay-sonu" / "index.html").read_text(encoding="utf-8")
    assert index.count('href="2026-') == 3 and "Ay sonu raporları" in index
    # November has no list yet: the index says why its income and what was left are unknown.
    assert "Bu ay için hesap dökümü yok: gelir bilinmiyor." in index


def test_the_month_end_command_writes_a_months_page_and_refuses_a_month_to_come(ws, monkeypatch, capsys):
    add(ws, "ocak.xls", teb.account_export(JANUARY))
    monkeypatch.setenv("IPLIKCI_HOME", str(ws.home))
    assert cli.main(["aysonu", "2026-01"]) == 0
    assert "Ocak 2026 — Kapandı" in capsys.readouterr().out
    assert (ws.exports / month_end.FOLDER / "2026-01.html").exists()
    with pytest.raises(SystemExit):
        cli.main(["aysonu", "2999-01"])
    assert "2999-01 henüz gelmedi" in capsys.readouterr().err


def test_the_pages_cover_the_current_month_and_the_twelve_before_it(cat):
    docs = [
        (
            Document("0.pdf", "test", b"", "sha0"),
            card(date(2023, 1, 18), spend(date(2023, 1, 2), "MARKET", Decimal(1))),
            None,
        )
    ]
    ds = build(docs, cat, {"ad_soyad": HOLDER})
    months = month_end.report_months(ds, date(2026, 11, 2))
    assert (months[0], months[-1], len(months)) == ("2025-11", "2026-11", 13)


# --- a quiet card ---------------------------------------------------------------------------------------------------


def paid_off_card(*later: ParseResult) -> list[ParseResult]:
    """The checking account and a card used in September whose debt was paid on the 19th: its statement of 18 October
    owes nothing and prints 18 November for the next cut."""
    paid = spend(date(2026, 9, 19), "ODEME TESEKKUR EDERIZ", Decimal(-120), kind=TransactionKind.CARD_PAYMENT)
    return [
        card(date(2026, 9, 18), spend(date(2026, 9, 2), "ORNEK KAHVE", Decimal(120))),
        card(date(2026, 10, 18), paid, previous=Decimal(120), next_cut=date(2026, 11, 18)),
        *later,
    ]


def test_a_month_waiting_only_for_a_quiet_cards_statement_closes_once_its_cut_has_passed(cat):
    # A period without spending or debt needs no statement: on the 24th the documents are past the cut of 18 November
    # and nothing moved on the card, so its October days close without one.
    listed = listing(date(2026, 9, 1), date(2026, 11, 24))
    me = month(cat, date(2026, 11, 30), "2026-10", listed, *paid_off_card())
    quiet = by_label(me)["TEB Bonus •4321"]
    assert (me.status, quiet.status, quiet.covered, quiet.quiet_days) == (
        month_end.CLOSED,
        month_end.CLOSED,
        31,
        (date(2026, 10, 19), date(2026, 10, 31)),
    )
    assert quiet.note == (
        "19–31 Ekim için ekstre beklenmiyor: 18.10.2026 ekstresinde ödenecek borç yoktu ve kartta o günden beri "
        "hareket yok (banka böyle bir dönem için ekstre çıkarmayabilir, çıkarsa da boştur; kartı kullandıysanız "
        "ekstresini ekleyin)"
    )
    assert me.summary == (
        "Bütün hesapların belgeleri ayın tamamını kapsıyor ve tutarlı; TEB Bonus •4321 için ekstre beklenmiyor: borcu "
        "yoktu ve hareket görünmüyor."
    )
    # November's days after the skipped cut wait for the statement after it, from the day after that cut.
    me = month(cat, date(2026, 11, 30), "2026-11", listed, *paid_off_card())
    waiting = by_label(me)["TEB Bonus •4321"]
    assert (waiting.status, waiting.awaited, waiting.late) == (
        month_end.WAITING,
        [Cut(date(2026, 12, 18), printed=False)],
        False,
    )
    assert waiting.waiting_for == "19–30 Kasım, kart kullanılmadıysa eklenecek bir şey yok"
    assert waiting.note.startswith("1–18 Kasım için ekstre beklenmiyor: 18.10.2026 ekstresinde ödenecek borç yoktu")


def test_a_quiet_cards_next_statement_is_never_late_nor_asked_of_the_user(cat):
    # On 28 December the documents still end at the cut of 18 December, so November waits for the card. Its bank may
    # print no statement, and one it prints is empty: it is not asked for, but sending it closes the days at once.
    listed = listing(date(2026, 9, 1), date(2026, 12, 18))
    me = month(cat, date(2026, 12, 28), "2026-11", listed, *paid_off_card())
    waiting = by_label(me)["TEB Bonus •4321"]
    assert (me.status, waiting.status) == (month_end.WAITING, month_end.WAITING)
    assert (waiting.late, waiting.to_come, waiting.to_fetch, me.closes_by) == (False, False, False, None)
    assert waiting.note.endswith(
        "bir şey yapmanız şart değil: kart hareketsiz kalırsa, öbür belgeler ~18.12.2026 kesimini birkaç gün geçince "
        "bu günler ekstresiz tamamlanır; ekstresi çıkınca gönderirseniz beklemeden tamamlanır"
    )
    # Nothing is to come of the card: November reads as the finished month it is, and no measure is told.
    assert (me.rest, me.nearly_complete) == (month_end.Rest("gider", Decimal(0), Decimal(0), 0), True)
    assert me.summary == "TEB Bonus •4321: 19–30 Kasım, kart kullanılmadıysa eklenecek bir şey yok."
    # December holds none of the days without a statement: its note says itself why nothing is asked.
    december = by_label(month(cat, date(2026, 12, 28), "2026-12", listed, *paid_off_card()))["TEB Bonus •4321"]
    assert december.note == (
        "18.10.2026 ekstresinden beri kartta borç ve hareket yok; bir şey yapmanız şart değil: kart hareketsiz "
        "kalırsa, öbür belgeler ~18.01.2027 kesimini birkaç gün geçince bu günler ekstresiz tamamlanır; ekstresi "
        "çıkınca gönderirseniz beklemeden tamamlanır"
    )
    # The empty statement the bank did print, or any document some days past the cut, closes November.
    empty = card(date(2026, 12, 18), next_cut=date(2027, 1, 18))
    closed = month(cat, date(2026, 12, 28), "2026-11", listed, *paid_off_card(empty))
    assert closed.status == month_end.CLOSED and by_label(closed)["TEB Bonus •4321"].quiet is None
    listed = listing(date(2026, 9, 1), date(2026, 12, 24))
    assert month(cat, date(2026, 12, 28), "2026-11", listed, *paid_off_card()).status == month_end.CLOSED


def test_a_quiet_card_is_awaited_while_its_statement_may_still_come(cat):
    listed = listing(date(2026, 9, 1), date(2026, 11, 22))  # four days after the cut
    me = month(cat, date(2026, 11, 22), "2026-10", listed, *paid_off_card())
    waiting = by_label(me)["TEB Bonus •4321"]
    assert (me.status, waiting.quiet, waiting.late) == (month_end.WAITING, None, False)
    assert waiting.waiting_for == "19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek"


def test_a_later_statement_that_does_not_start_from_the_quiet_balance_tells_the_one_between_is_missing(cat):
    # The card was used after all: the statement of 18 December carries a debt the one of 18 November left, so that
    # statement was printed and its days are missing, not quiet.
    listed = listing(date(2026, 9, 1), date(2026, 12, 24))
    later = card(date(2026, 12, 18), spend(date(2026, 12, 1), "ORNEK MARKET", Decimal(80)), previous=Decimal(300))
    me = month(cat, date(2026, 12, 28), "2026-10", listed, *paid_off_card(later))
    missing = by_label(me)["TEB Bonus •4321"]
    assert (me.status, missing.status, missing.quiet) == (month_end.MISSING, month_end.MISSING, None)
    assert missing.waiting_for == "19–31 Ekim için ekstre eksik"
    # Had it started from the balance the quiet card left, the bank skipped the month and October is closed.
    later = card(date(2026, 12, 18), spend(date(2026, 12, 1), "ORNEK MARKET", Decimal(80)))
    assert month(cat, date(2026, 12, 28), "2026-10", listed, *paid_off_card(later)).status == month_end.CLOSED


# --- how much an ended month's last days usually hold --------------------------------------------------------------


def used_card(late: str, *, first: int = 3, opening: Decimal = Decimal(0)) -> list[ParseResult]:
    """A card cut on the 18th, its statements from a month's (March's unless said) up to October's: 1.000 TL spent on
    every 5th and an amount on every 25th, which comes with the statement of the month after."""
    statements: list[ParseResult] = []
    before = opening
    for m in range(first, 11):
        rows = [spend(date(2026, m, 5), "ORNEK MARKET", Decimal(1000))]
        if m > first and Decimal(late):
            rows.insert(0, spend(date(2026, m - 1, 25), "ORNEK KAHVE", Decimal(late)))
        statements.append(card(date(2026, m, 18), *rows, previous=before))
        before = statements[-1].statements[0].total or Decimal(0)
    return statements


@pytest.mark.parametrize(
    ("late", "typical", "nearly", "said"),
    [
        ("40", "40", True, "Önceki 6 tam ayda bu günlerde ortalama 40 TL harcanmıştı: gider biraz artabilir."),
        ("900", "900", False, "Önceki 6 tam ayda bu günlerde ortalama 900 TL harcanmıştı: gider belirgin artacak."),
        ("0", "0", True, "Önceki 6 tam ayda bu günlerde harcama ya da gelir olmamıştı: rakamlar büyük olasılıkla değişmez."),
    ],
)  # fmt: skip
def test_an_ended_month_is_told_as_finished_when_its_last_days_usually_hold_little(cat, late, typical, nearly, said):
    # October's 19th to 31st come with the statement cut in November: the same days of the six complete months before
    # tell how much they hold beside the 1.000 TL October has so far. 40 of 1.040 TL are little, 900 of 1.900 much.
    listed = listing(date(2026, 3, 1), date(2026, 10, 31))
    me = month(cat, date(2026, 11, 10), "2026-10", listed, *used_card(late))
    assert (me.status, me.label, me.totals.expense) == (month_end.WAITING, "Bitti", Decimal(1000))
    assert me.rest is not None
    assert (me.rest.figure, me.rest.typical, me.rest.months) == ("gider", Decimal(typical), 6)
    assert me.nearly_complete is nearly
    assert me.summary == f"TEB Bonus •4321: 19–31 Ekim harcamaları ~18 Kasım kesimli ekstreyle eklenecek. {said}"
    # It is in no average before it closes: only the documents decide that.
    assert "2026-10" not in complete_months(ledger(cat, listed, *used_card(late)))


def of(account: Account, result: ParseResult) -> ParseResult:
    """A document of another account than the one it was built for."""
    result.accounts, result.statements[0].account = [account], account.id
    return result


def test_a_month_most_accounts_of_which_are_still_to_come_counts_them(cat):
    # In a month's first days every account of the month before is still to come: named one by one they fill the screen.
    others = [Account(f"teb-90000000{i}", f"TEB Vadesiz TL 90000000{i}", "TEB", AccountType.CURRENT) for i in range(3)]
    lists = [listing(date(2026, 9, 1), date(2026, 10, 22))]
    lists += [of(account, listing(date(2026, 9, 1), date(2026, 10, 22))) for account in others]
    me = month(cat, date(2026, 11, 3), "2026-10", *lists, card(date(2026, 9, 18)), card(date(2026, 10, 18)))
    assert me.status == month_end.WAITING and len(me.open) == 5
    assert me.summary == (
        "4 hesabın kalan günleri hesap dökümleriyle, 1 kartın kalan günleri sonraki ekstreleriyle eklenecek. Rakamlar o "
        "zaman artabilir."
    )
    assert me.income_note == "gelir eksik olabilir: 4 hesabın dökümü ayın tamamını kapsamıyor"
    # A few are named, each with its days.
    me = month(cat, date(2026, 11, 3), "2026-10", *lists[:2], card(date(2026, 9, 18)), card(date(2026, 10, 18)))
    assert me.summary.count("eklenecek") == 3 and "TEB Vadesiz TL 900000000: 23–31 Ekim hareketleri" in me.summary


def test_a_missing_document_is_named_apart_from_what_is_still_to_come(cat):
    me = month(
        cat,
        date(2026, 11, 10),
        "2026-10",
        listing(date(2026, 9, 1), date(2026, 10, 10)),
        listing(date(2026, 10, 16), date(2026, 11, 5)),
        card(date(2026, 9, 18)),
        card(date(2026, 10, 18), next_cut=date(2026, 11, 17)),
    )
    assert me.status == month_end.MISSING
    assert me.summary == (
        "Kapanması için eksik belge var: TEB Vadesiz TL 123456789 (11–15 Ekim için hesap dökümü eksik). Ayrıca TEB "
        "Bonus •4321: 19–31 Ekim harcamaları 17 Kasım kesimli ekstreyle eklenecek."
    )


def test_a_card_too_new_to_measure_leaves_its_month_unfinished(cat):
    # Two complete months tell too little of what the card's last days hold: half of the spending may be on them.
    listed = listing(date(2026, 3, 1), date(2026, 10, 31))
    me = month(cat, date(2026, 11, 10), "2026-10", listed, *used_card("40", first=8, opening=Decimal(500)))
    assert me.status == month_end.WAITING and me.rest is None and not me.nearly_complete
    assert me.summary.endswith("eklenecek. Rakamlar o zaman artabilir.")


def test_a_month_whose_income_comes_on_the_days_to_come_is_not_told_as_finished(cat):
    # The account's list ends on 20 October and its salary comes on the 28th: the income is what will change most.
    paid = [salary(date(2026, m, 28)) for m in range(3, 10)]
    listed = listing(date(2026, 3, 1), date(2026, 10, 20), *paid)
    me = month(cat, date(2026, 11, 25), "2026-10", listed)
    assert me.status == month_end.WAITING and me.rest is not None
    assert (me.rest.figure, me.rest.share, me.nearly_complete) == ("gelir", Decimal(1), False)
    assert me.summary == (
        "TEB Vadesiz TL 123456789: 21–31 Ekim hareketleri hesap dökümüyle eklenecek. Önceki 6 tam ayda bu günlerde "
        f"ortalama {tl(-paid[0].amount)} gelmişti: gelir belirgin artacak."
    )


def test_the_last_day_of_a_long_month_is_measured_on_the_last_day_of_the_shorter_ones(cat):
    # Only 31 October is still to come: September and April have no 31st, February ends on the 28th.
    assert month_end._last_days("2026-02", 31) == [date(2026, 2, 28)]
    assert month_end._last_days("2026-04", 29) == [date(2026, 4, 29), date(2026, 4, 30)]
    assert month_end._ends(date(2026, 2, 28), 31) and not month_end._ends(date(2026, 4, 29), 30)


def test_only_an_ended_month_whose_documents_are_to_come_is_measured(cat):
    listed = listing(date(2026, 3, 1), date(2026, 10, 31))
    cards = used_card("40")
    del cards[3]  # the statement of 18 June: the last days of May and the first of June are missing
    for which, status in (
        ("2026-05", month_end.MISSING),
        ("2026-09", month_end.CLOSED),
        ("2026-11", month_end.RUNNING),
    ):
        me = month(cat, date(2026, 11, 10), which, listed, *cards)
        assert (me.status, me.rest, me.nearly_complete) == (status, None, False)


# --- a card whose bank does not e-mail its statements ------------------------------------------------------------


def test_a_card_whose_bank_does_not_mail_its_statements_tells_where_the_awaited_one_is(cat):
    # Every document came by upload: nothing brings the statement cut on 18 November, the user fetches it.
    docs = [(Document(f"{i}.pdf", "test", b"", f"sha{i}"), r, None) for i, r in enumerate(autumn()[:-1])]
    ds = build(docs, cat, {"ad_soyad": HOLDER}, mailed={})
    said = "Ekim ekstresi (18.10.2026 kesimli) geldi; yeni ekstre"
    unmailed = "banka bu kartın ekstresini size e-postayla göndermiyor:"
    fetch = "bankanın uygulamasından indirip Belge ekle'den ya da Telegram botundan gönderin"

    def on(day: date) -> month_end.AccountClose:
        [me] = month_end.build(ds, interpret(ds), today=day, months=["2026-10"])
        return by_label(me)["TEB Bonus •4321"]

    # Up to the cut day, that day included, the bank has not made it: the note says so before where to fetch it.
    for day in (date(2026, 11, 10), date(2026, 11, 18)):
        waiting = on(day)
        assert waiting.unmailed
        assert waiting.waiting_for == "19–31 Ekim harcamaları ~18 Kasım kesimli ekstreyle eklenecek"
        assert (waiting.to_come, waiting.to_fetch, waiting.late) == (True, False, False)
        assert waiting.note == (
            f"{said} kesimin ertesi günü çıkar (~19.11.2026, kesim günü tahmini), o güne kadar yapacak bir şey yok; "
            f"{unmailed} çıkınca {fetch}"
        )
    # From the day after it is the user's turn; a reckoned cut may still be a few days off.
    after = on(date(2026, 11, 19))
    assert (after.to_come, after.to_fetch, after.late) == (False, True, False)
    assert after.note == f"{said} çıkmış olmalı (kesim günü tahmini); {unmailed} {fetch}"
    late = on(date(2026, 11, 30))
    assert (late.to_fetch, late.late, late.note) == (True, True, f"{said} çıktı; {unmailed} {fetch}")


def test_only_what_is_there_and_does_not_come_by_itself_is_asked_of_the_user(cat):
    # The card's statements come by e-mail and the next is cut on 18 November; the account's list ends in October.
    [listed, *cards] = autumn()[:-1]
    me = month(cat, date(2026, 11, 20), "2026-11", listed, *cards)
    accounts = by_label(me)
    assert accounts["TEB Vadesiz TL 123456789"].to_fetch  # a list is the user's to download
    october = by_label(month(cat, date(2026, 11, 20), "2026-10", listed, *cards))
    assert october["TEB Bonus •4321"].status == month_end.WAITING
    assert not october["TEB Bonus •4321"].to_fetch  # cut two days ago: its e-mail is on its way
    assert not october["TEB Vadesiz TL 123456789"].to_fetch  # its October is whole
    late = by_label(month(cat, date(2026, 11, 30), "2026-10", listed, *cards))["TEB Bonus •4321"]
    assert late.late and late.to_fetch  # the e-mail did not come


def test_a_card_quiet_for_longer_than_the_active_days_drops_out_of_the_months_after(cat):
    listed = listing(date(2026, 9, 1), date(2027, 6, 30))
    february = month(cat, date(2027, 7, 5), "2027-02", listed, *paid_off_card())
    assert by_label(february)["TEB Bonus •4321"].status == month_end.CLOSED  # quiet up to the cut of 18 March
    may = month(cat, date(2027, 7, 5), "2027-05", listed, *paid_off_card())
    assert "TEB Bonus •4321" not in by_label(may) and may.status == month_end.CLOSED


# --- what a month spent beside what it usually does -------------------------------------------------


def months_of_spending(*amounts: tuple[int, int, int]) -> list[ParseResult]:
    """A checking account listed from June on: (month, day, lira) each a purchase at the market."""
    found: list[ParseResult] = []
    for m in range(6, 12):
        start, end = date(2026, m, 1), month_end.last_day(f"2026-{m:02d}")
        rows = [spend(date(2026, m, d), "MARKET ALISVERIS", Decimal(a), CHECKING) for n, d, a in amounts if n == m]
        found.append(listing(start, end, *rows))
    return found


def test_a_months_categories_stand_beside_what_they_usually_take(cat):
    spent = months_of_spending((6, 3, 100), (7, 3, 300), (8, 3, 200), (9, 3, 250), (10, 3, 700), (10, 20, 40))
    me = month(cat, date(2026, 11, 5), "2026-10", *spent)
    [line] = me.lines
    assert (line.amount, line.usual, line.count) == (Decimal(740), Decimal(225), 2)
    assert line.largest is not None
    assert line.largest[1] == Decimal(700)


def test_a_category_the_month_lacks_is_told_with_what_it_usually_takes(cat):
    me = month(
        cat, date(2026, 11, 5), "2026-10", *months_of_spending((6, 3, 100), (7, 3, 300), (8, 3, 200), (9, 3, 250))
    )
    [line] = me.lines
    assert (line.amount, line.usual, line.count, line.largest) == (Decimal(0), Decimal(225), 0, None)


def test_the_running_month_stands_beside_the_same_days_of_the_months_before(cat):
    spent = months_of_spending(
        (6, 3, 100), (6, 25, 900), (7, 3, 300), (7, 25, 900), (8, 3, 200), (8, 25, 900), (9, 3, 250), (9, 25, 900),
        (10, 3, 260), (10, 25, 900), (11, 4, 500),
    )  # fmt: skip
    me = month(cat, date(2026, 11, 5), "2026-11", *spent)
    [line] = me.lines
    assert (line.amount, line.usual) == (Decimal(500), Decimal(250))


@pytest.mark.parametrize(("until", "after_the_cut", "unseen"), [(20, 500, "0.4"), (20, 0, "0"), (17, 500, "0")])
def test_the_running_month_tells_how_much_of_a_usual_one_its_open_days_hold(cat, until, after_the_cut, unseen):
    # The bank's list reaches today; the card's days since its cut of the 18th wait for the next statement. Every month
    # 250 TL is paid from the account and 500 TL by card before the cut, and after_the_cut on the day after it.
    today, found, before = date(2026, 11, until), list[ParseResult](), Decimal(0)
    for m in range(6, 12):
        paid = spend(date(2026, m, 3), "MARKET ALISVERIS", Decimal(250), CHECKING)
        found.append(listing(date(2026, m, 1), min(month_end.last_day(f"2026-{m:02d}"), today), paid))
        rows = [spend(date(2026, m, 5), "ORNEK MARKET", Decimal(500))]
        if after_the_cut and m > 6:
            rows.insert(0, spend(date(2026, m - 1, 19), "ORNEK KAHVE", Decimal(after_the_cut)))
        found.append(card(date(2026, m, 18), *rows, previous=before))
        before = found[-1].statements[0].total or Decimal(0)
    assert month(cat, today, "2026-11", *found).unseen == Decimal(unseen)


def test_too_few_months_tell_no_usual_amount(cat):
    me = month(cat, date(2026, 11, 5), "2026-07", *months_of_spending((6, 3, 100), (7, 3, 300)))
    [line] = me.lines
    assert (line.amount, line.usual) == (Decimal(300), None)
