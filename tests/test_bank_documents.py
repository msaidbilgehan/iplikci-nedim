"""Receipts, passbooks and brokerage statements, read from synthetic PDFs laid out like the banks' own,
and the bank documents without money movements, which are named rather than called unknown."""

from datetime import date
from decimal import Decimal

import pytest

from iplikci import parsers
from iplikci.analysis import CONFIRMED, resolve_masked
from iplikci.app import intake
from iplikci.app.analysis import analyze
from iplikci.domain.codes import AccountType, TransactionKind
from iplikci.domain.models import Account, ParseResult, SourceRef, Statement
from iplikci.fakes import HOLDER, Move, garanti, isbank, qnb, teb, vakifbank
from iplikci.fakes.files import text_pdf
from iplikci.parsers.common import not_a_statement, set_business_names
from iplikci.parsers.contract import Document
from iplikci.parsers.pdf import Line, Word
from iplikci.parsers.teb import passbook
from iplikci.vault.names import account_names, display_path

from conftest import put


def read(data: bytes, name: str = "belge.pdf") -> ParseResult:
    return parsers.parse_document(Document(name, "test", data, "sha"))


# --- Garanti BBVA receipts ------------------------------------------------------------------------


FAST = garanti.fast_body("EKİM KİRA ÖDEMESİ", "VELİ ÖRNEKSOY")


def test_garanti_fast_receipt_leaves_the_receiver_to_the_analysis():
    r = read(garanti.receipt("HESAPTAN FAST", "106/1234567", HOLDER, FAST, "- 650,00 TL"))
    assert [a.id for a in r.accounts] == ["garanti-1234567"]  # the id the Garanti account lists use
    assert (r.title, r.holder, r.receipt_key) == ("Giden FAST", HOLDER, "garanti-dekont-2024-10-22-00.03.19.000001")
    transfer, fee = r.transactions
    assert (transfer.date, transfer.amount, transfer.kind, transfer.counterparty) == (
        date(2024, 10, 22),
        Decimal(650),
        TransactionKind.TRANSFER_CANDIDATE,
        "VELİ ÖRNEKSOY",
    )
    assert transfer.description == "Giden FAST → VELİ ÖRNEKSOY (Ziraat Bankası) — EKİM KİRA ÖDEMESİ"
    assert (fee.amount, fee.kind, fee.account) == (Decimal("4.43"), TransactionKind.INTEREST_FEE, "garanti-1234567")


def test_garanti_havale_receipt_names_the_receiver_after_the_account_number():
    body = [
        (40, 322, "2024 OCAK KİRA"),
        (40, 350, "ALACAKLI HESAP"),
        (172, 350, ":"),
        (184, 350, "00759 / 7654321 VELİ ÖRNEKSOY"),
        (40, 421, "MASRAF TOPLAMI"),
        (172, 421, ":"),
        (184, 421, "4,43 TL"),
    ]
    r = read(garanti.receipt("HESAPTAN HESABA HAVALE", "106/1234567", HOLDER, body, "- 8.400,00 TL"))
    transfer, fee = r.transactions
    assert (r.title, transfer.amount, transfer.counterparty) == ("Giden Havale", Decimal(8400), "VELİ ÖRNEKSOY")
    assert transfer.description.endswith("— 2024 OCAK KİRA") and fee.amount == Decimal("4.43")


def test_a_masked_incoming_receipt_lands_on_the_account_the_lists_name():
    body = [
        (40, 336, "HAVALE ÖDEME - HESABA"),
        (40, 364, "GÖNDEREN"),
        (122, 364, ":"),
        (133, 364, "ÖRNEK FİRMA"),
        (40, 378, "GÖNDEREN BANKA"),
        (122, 378, ":"),
        (133, 378, "DENEME BANK NV (EX BANK)"),
    ]
    receipt = read(garanti.receipt("GELEN FON TRANSFERİ", "1012/****321", "ÖR***** KU*****", body, "+ 1.000,00 EUR"))
    [row] = receipt.transactions
    assert (receipt.title, receipt.holder, row.amount, row.original) == (
        "Gelen Transfer",
        "",
        Decimal(-1000),
        "1.000,00 EUR",
    )
    assert receipt.accounts[0].label == "Garanti BBVA Vadesiz EUR …321"
    eur = Account(
        "garanti-7654321", "Garanti BBVA Vadesiz EUR 7654321", "Garanti BBVA", AccountType.FX, "EUR", "7654321"
    )
    usd = Account(
        "garanti-1111321", "Garanti BBVA Vadesiz USD 1111321", "Garanti BBVA", AccountType.FX, "USD", "1111321"
    )
    resolve_masked([receipt, ParseResult("liste", accounts=[eur]), ParseResult("liste", accounts=[usd])])
    assert receipt.accounts == [eur] and row.account == "garanti-7654321"  # same bank, currency and visible digits


# --- QNB transfer receipts ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    "side, amount, who, text",
    [
        (qnb.INCOMING, Decimal(-2400), "AYŞE SOYADOĞLU", "Gelen transfer ← Garanti BBVA (kk odemesi)"),
        (qnb.OUTGOING, Decimal(2400), "VELİ ÖRNEKSOY", "Giden transfer (kira)"),
    ],
)
def test_qnb_transfer_receipt_names_the_other_side_and_leaves_the_rest_to_the_analysis(side, amount, who, text):
    r = read(qnb.transfer_receipt(side))
    [t] = r.transactions
    assert (t.date, t.amount, t.kind, t.counterparty, t.account) == (
        date(2026, 11, 3),
        amount,
        TransactionKind.TRANSFER_CANDIDATE,
        who,
        "qnb-12345678",
    )
    assert (t.description, r.receipt_key) == (text, "qnb-202611000000001")


# --- TEB card payment receipt -------------------------------------------------------------------------


def test_teb_card_payment_receipt_is_a_payment_to_a_card_with_no_statement_and_points_at_its_total():
    r = read(teb.card_payment_receipt(Decimal("3250.00"), date(2026, 10, 15)))
    [payment] = r.transactions
    assert (payment.date, payment.amount, payment.kind, payment.account) == (
        date(2026, 10, 15),
        Decimal(3250),
        TransactionKind.CARD_PAYMENT_NO_STATEMENT,
        "teb-1234",
    )
    assert (r.receipt_key, r.title) == ("teb-123456789", "Kart Ödemesi 1234")
    assert payment.ref == SourceRef(page=1, line=7)  # the TOPLAM line, not the first line holding the amount


# --- İş Bankası receipt and passbook ------------------------------------------------------------------


def test_isbank_fast_receipt_reads_both_columns():
    r = read(isbank.fast_receipt())
    assert ([a.id for a in r.accounts], r.title, r.holder) == (["isbank-1234-0123456"], "Giden FAST", HOLDER)
    transfer, fee = r.transactions
    assert (transfer.date, transfer.amount, transfer.kind, transfer.counterparty) == (
        date(2024, 2, 8),
        Decimal(8400),
        TransactionKind.TRANSFER_CANDIDATE,
        "Veli Örneksoy",
    )
    assert transfer.description == "Giden FAST → Veli Örneksoy (Yapı Kredi) — 2024 Şubat Kira Ödemesi"
    assert (fee.amount, fee.kind, r.receipt_key) == (
        Decimal("8.86"),
        TransactionKind.INTEREST_FEE,
        "isbank-dekont-100000000001",
    )


def test_isbank_passbook_is_a_verified_list_of_a_new_term_deposit():
    r = read(isbank.passbook())
    [account], [s] = r.accounts, r.statements
    assert (account.id, account.type, account.label) == (
        "isbank-1234-0765432",
        AccountType.DEPOSIT,
        "İş Bankası Vadeli TL 1234-0765432",
    )
    assert (s.start, s.cut_date, s.previous, s.total) == (
        date(2024, 1, 17),
        date(2024, 1, 17),
        Decimal(0),
        Decimal(7500),
    )
    assert s.verified and (s.checks_ok, s.checks_total) == (3, 3)  # from zero: the account was opened that day
    assert s.one_off  # sent once, when the account opened: no monthly list follows it
    [opening] = s.transactions  # rows of zero carry no money
    assert (opening.amount, opening.kind, opening.counterparty) == (
        Decimal(-7500),
        TransactionKind.TRANSFER_CANDIDATE,
        HOLDER,
    )  # from an own account


def test_vakifbank_passbook_reads_the_account_page_after_the_terms():
    r = read(vakifbank.passbook())
    [account], [s] = r.accounts, r.statements
    assert (account.id, account.currency, account.label) == (
        "vakifbank-0158000000012345",
        "USD",
        "Vakıfbank Vadesiz USD …012345 (Birikim)",
    )
    assert (s.start, s.cut_date, s.verified, s.transactions, s.one_off) == (
        date(2026, 5, 2),
        date(2026, 5, 2),
        True,
        [],
        True,
    )


def test_vakifbank_passbook_covers_the_accounts_whole_life_only_while_it_is_young():
    # It lists the last three months. An older account's was taken to begin with its opening, and the receipts of the
    # days before its rows looked as if the bank's list did not show them.
    moves = (
        Move(date(2026, 9, 15), "Gelen FAST Anlık Ödeme", Decimal(2000)),
        Move(date(2026, 10, 7), "FAST Anlık Ödeme", Decimal(-500)),
    )
    issued = date(2026, 12, 15)
    [older] = read(vakifbank.passbook(moves=moves, opened=date(2025, 3, 10), issued=issued)).statements
    assert (older.start, older.cut_date, older.verified) == (date(2026, 9, 15), issued, True)
    [young] = read(vakifbank.passbook(moves=moves[1:], opened=date(2026, 9, 20), issued=issued)).statements
    assert (young.start, young.cut_date) == (date(2026, 9, 20), issued)


# --- TEB dijital hesap cüzdanı ----------------------------------------------------------------------


def test_teb_passbook_reads_the_overdraft_accounts_movements_and_checks_every_balance():
    r = read(teb.passbook())
    [account], [s] = r.accounts, r.statements
    # The bank calls it "Vadesiz"; it runs below zero, so it is the overdraft account the CEPTETEB export names.
    assert (account.id, account.type, account.label) == (
        "teb-123456789",
        AccountType.OVERDRAFT,
        "TEB Ek Hesap 123456789",
    )
    assert (s.start, s.cut_date, s.previous, s.total, s.verified, s.one_off) == (
        date(2026, 11, 1),
        date(2026, 11, 10),
        Decimal("-300.00"),
        Decimal("0.00"),
        True,
        False,
    )
    # The first row has no balance before it to check against: nine checks for ten rows.
    assert (s.checks_ok, s.checks_total, len(s.transactions), r.holder) == (9, 9, 10, HOLDER)
    interest, *_ = s.transactions
    assert (interest.date, interest.amount, interest.kind) == (
        date(2026, 11, 2),
        Decimal("120.00"),
        TransactionKind.INTEREST_FEE,
    )
    # Its description wraps around the row's line, one line above it and one below.
    [received] = [t for t in s.transactions if t.counterparty]
    assert (received.amount, received.kind, received.counterparty, received.description) == (
        Decimal("-1500.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        "VELİ ÖRNEKSOY",
        "VELİ ÖRNEKSOY den gelen havale tutarı",
    )


def test_teb_passbook_gives_each_line_of_a_wrapped_description_to_the_nearest_row():
    moves = [
        Move(date(2026, 11, 6), "FAST Ücreti", Decimal("-7.97")),
        Move(date(2026, 11, 6), "VELİ ÖRNEKSOY den gelen\nhavale tutarı\nKASIM AYI PAYI", Decimal(250)),
        Move(date(2026, 11, 6), "123456788 no.lu hesaba\ngönderilmiştir.", Decimal("-242.03")),
        Move(date(2026, 11, 7), "FAST Ücreti BSMV", Decimal("-0.40")),
    ]
    [s] = read(teb.passbook(moves, opening=Decimal(100))).statements
    assert [(t.description, t.counterparty) for t in s.transactions] == [
        ("FAST Ücreti", ""),
        ("VELİ ÖRNEKSOY den gelen havale tutarı KASIM AYI PAYI", "VELİ ÖRNEKSOY"),
        ("123456788 no.lu hesaba gönderilmiştir.", ""),
        ("FAST Ücreti BSMV", ""),
    ]
    assert s.verified and (s.checks_ok, s.checks_total) == (3, 3)


def test_teb_passbook_without_a_movement_covers_its_range_as_an_empty_statement():
    # The bank gives no other document for an account nothing moved on (gold, a dormant currency account): the
    # cüzdan prints the table's heading and no row, and its days still count as covered.
    [s] = read(teb.passbook(moves=(), opening=Decimal("4.72"))).statements
    assert (s.start, s.cut_date) == (date(2026, 11, 1), date(2026, 11, 10))
    assert s.empty and s.verified and not s.transactions
    # The cüzdan was made on the range's last day, so the balance it prints is the range's.
    assert (s.previous, s.total) == (Decimal("4.72"), Decimal("4.72"))


def test_teb_passbook_without_a_movement_leaves_a_later_balance_out():
    # Made after the range, the balance it prints is that day's and says nothing of the range's last day.
    data = teb.passbook(moves=(), opening=Decimal("4.72"), reported=date(2026, 12, 22))
    [s] = read(data).statements
    assert s.empty and s.verified and (s.previous, s.total) == (None, None)
    assert (s.start, s.cut_date) == (date(2026, 11, 1), date(2026, 11, 10))


def test_teb_passbook_tells_a_blank_table_from_rows_it_could_not_read():
    # Only a heading followed by the page's footer is "no movement"; a line between them is a row the reader could
    # not read, and such a cüzdan is never taken as empty (it raises the format alarm instead).
    def line(text: str) -> Line:
        return Line(60.0, [Word(text, 10.0, 100.0, 60.0, 70.0)])

    heading = line("Sıra No Tarih Açıklama İşlem Tutarı Bakiye")
    footer = line("Rev.No:0001 1 / 2")
    assert passbook._blank([heading, footer], 0)
    assert passbook._blank([heading], 0)
    assert not passbook._blank([heading, line("1 03/11/2026 bir şey 100,00 2.500,00"), footer], 0)


def test_teb_passbook_of_a_positive_term_account_is_a_deposit():
    moves = [Move(date(2026, 11, 3), "Vade Sonu Faiz", Decimal("85.00"))]
    r = read(teb.passbook(moves, opening=Decimal(10000), kind="Vadeli"))
    [account] = r.accounts
    assert (account.type, account.label) == (AccountType.DEPOSIT, "TEB Vadeli TL 123456789")


def test_teb_passbook_of_an_account_that_earns_interest_is_a_deposit_whatever_its_name():
    # CEPTETEB Marifetli: no "Vadeli" in its type, but it prints its interest rate below the balance.
    day = date(2026, 11, 10)
    moves = [Move(day, "vadeli para yatırma", Decimal("2500.00"))]
    passbook = teb.passbook(
        moves, Decimal(0), period=(day, day), kind="CEPTETEB Marifetli", rate="Değişken faizlidir.", opened=day
    )
    r = read(passbook)
    [account], [s] = r.accounts, r.statements
    assert (account.type, account.label) == (AccountType.DEPOSIT, "TEB Vadeli TL 123456789")
    # Opened on the cüzdan's first day, the account starts from zero: its one row is checked too.
    assert s.verified and (s.checks_ok, s.checks_total, s.previous) == (1, 1, Decimal(0))


def test_teb_passbook_of_a_current_account_that_stays_above_zero_is_a_current_account():
    moves = [Move(date(2026, 11, 3), "vadeli para yatırma", Decimal("-2500.00"))]
    [account] = read(teb.passbook(moves, opening=Decimal(3000))).accounts
    assert (account.type, account.label) == (AccountType.CURRENT, "TEB Vadesiz TL 123456789")


def test_teb_passbook_of_a_company_stays_out_of_scope():
    set_business_names(["Örnek Teknoloji A.Ş."])
    with pytest.raises(parsers.Skipped) as found:
        read(teb.passbook(holder="ÖRNEK TEKNOLOJİ ANONİM ŞİRKETİ"))
    assert found.value.business


# --- TEB banka içi havale dekontu --------------------------------------------------------------------


def test_teb_transfer_receipt_tells_the_money_in_and_who_paid_it():
    r = read(teb.transfer_receipt(Decimal("2500.00"), date(2026, 11, 10), payer="VELİ ÖRNEKSOY"))
    [account], [came] = r.accounts, r.transactions
    # The receipt does not say what the account is: the ledger takes that from its lists.
    assert (account.id, account.type) == ("teb-123456789", AccountType.CURRENT)
    assert (came.date, came.amount, came.kind, came.counterparty, came.description) == (
        date(2026, 11, 10),
        Decimal("-2500.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        "VELİ ÖRNEKSOY",
        "Gelen Havale ← VELİ ÖRNEKSOY — vadeli para yatırma",
    )
    assert (r.title, r.holder, r.receipt_key) == ("Gelen Havale", HOLDER, "teb-havale-123456789-00012345")
    assert came.ref is not None and came.ref.page == 1


def test_teb_transfer_receipt_of_a_company_stays_out_of_scope():
    set_business_names(["Örnek Teknoloji A.Ş."])
    with pytest.raises(parsers.Skipped) as found:
        read(teb.transfer_receipt(Decimal(100), date(2026, 11, 10), holder="ÖRNEK TEKNOLOJİ ANONİM ŞİRKETİ"))
    assert found.value.business


# --- İş Bankası e-Dekont ----------------------------------------------------------------------------


def test_isbank_edekont_reads_the_incoming_side_and_names_both_parties():
    r = read(isbank.edekont(other="VELİ ÖRNEKSOY"))
    [account], [came] = r.accounts, r.transactions
    assert account.id == "isbank-1234-0123456"  # the İş Bankası IBAN of the two is the user's own account
    assert (came.date, came.amount, came.kind, came.counterparty) == (
        date(2026, 12, 4),
        Decimal("-19995.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        "VELİ ÖRNEKSOY",
    )
    assert came.description == "Gelen FAST ← VELİ ÖRNEKSOY (Türk Ekonomi Bankası A.Ş.) — FAİZE YATIRMA"
    assert (r.title, r.holder, r.receipt_key) == ("Gelen FAST", HOLDER, "isbank-edekont-A042026181640248")
    assert came.ref is not None and came.ref.page == 1


def test_isbank_edekont_of_money_sent_takes_the_senders_side():
    r = read(isbank.edekont(incoming=False, other="VELİ ÖRNEKSOY", text="kira"))
    [sent] = r.transactions
    assert (sent.amount, sent.counterparty) == (Decimal("19995.00"), "VELİ ÖRNEKSOY")
    assert sent.description.startswith("Giden FAST → VELİ ÖRNEKSOY")


def test_isbank_edekont_reads_a_receipt_that_prints_the_other_sides_iban_too():
    # Then the bank is known from that IBAN, under the name the program gives it.
    r = read(isbank.edekont(other="VELİ ÖRNEKSOY", other_iban="TR00 0003 2000 0000 0123 4567 89"))
    assert r.transactions[0].description.startswith("Gelen FAST ← VELİ ÖRNEKSOY (TEB)")


def test_isbank_edekont_drops_a_note_that_says_nothing():
    [row] = read(isbank.edekont(text=".")).transactions
    assert row.description == "Gelen FAST ← ÖRNEK KULLANICI (Türk Ekonomi Bankası A.Ş.)"


def test_isbank_edekont_of_a_havale_finds_each_sides_iban_under_its_name():
    r = read(isbank.havale_edekont())
    [account], (sent, fee) = r.accounts, r.transactions
    assert account.id == "isbank-1234-0123456"
    assert (sent.date, sent.amount, sent.kind, sent.counterparty) == (
        date(2026, 12, 7),
        Decimal("2500.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        "VE**** ÖR****",  # the bank masks the other person's name
    )
    assert sent.description == "Giden Havale → VE**** ÖR**** (İş Bankası) — aylık gönderim"
    assert (fee.amount, fee.kind, fee.account) == (Decimal("8.86"), TransactionKind.INTEREST_FEE, account.id)
    assert (r.title, r.holder, r.receipt_key) == ("Giden Havale", HOLDER, "isbank-edekont-A042026100000001")
    assert sent.ref is not None and sent.ref.page == 1


def test_isbank_edekont_of_a_havale_that_came_leaves_the_fee_to_the_sender():
    r = read(isbank.havale_edekont(sender="VE**** ÖR****", receiver=HOLDER))
    [account], [came] = r.accounts, r.transactions
    assert account.id == "isbank-1234-0654321"  # both IBANs are İş Bankası's: the holder's side is the user's
    assert (came.amount, came.counterparty) == (Decimal("-2500.00"), "VE**** ÖR****")
    assert came.description.startswith("Gelen Havale ← VE**** ÖR****")


def test_isbank_edekont_of_a_havale_between_the_users_accounts_leaves_the_senders():
    r = read(isbank.havale_edekont(receiver=HOLDER))
    assert [a.id for a in r.accounts] == ["isbank-1234-0123456"]
    assert (r.transactions[0].amount, r.transactions[0].counterparty) == (Decimal("2500.00"), HOLDER)


def test_isbank_edekont_takes_the_fee_of_a_foreign_currency_havale_from_the_tl_account_it_names():
    r = read(isbank.havale_edekont(amount="100,00 EUR", fee_iban="TR00 0006 4000 0011 2340 7654 32"))
    assert [(a.id, a.currency) for a in r.accounts] == [("isbank-1234-0123456", "EUR"), ("isbank-1234-0765432", "TRY")]
    assert [(t.amount, t.account) for t in r.transactions] == [
        (Decimal("100.00"), "isbank-1234-0123456"),
        (Decimal("8.86"), "isbank-1234-0765432"),
    ]


def test_isbank_edekont_of_a_havale_that_names_the_holder_on_neither_side_is_not_guessed():
    with pytest.raises(parsers.Unreadable, match="gönderen mi alıcı mı"):
        read(isbank.havale_edekont(sender="VE**** ÖR****", receiver="AL**** ÖR****"))


# --- TEB bankalararası transfer dekontu --------------------------------------------------------------


def test_teb_interbank_receipt_names_the_payee_an_account_list_leaves_out():
    r = read(teb.interbank_receipt(Decimal("1500.00"), date(2026, 11, 12), payee="Örnek Alacaklı"))
    [account], (sent, fee, tax) = r.accounts, r.transactions
    assert (account.id, account.type) == ("teb-123456789", AccountType.CURRENT)
    assert (sent.date, sent.amount, sent.kind, sent.counterparty, sent.description) == (
        date(2026, 11, 12),
        Decimal("1500.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        "Örnek Alacaklı",
        "Giden FAST → Örnek Alacaklı — aylık gönderim",
    )
    # What the bank charged for it: the account's own list may print it as one row, two rows or on another day.
    assert [(f.amount, f.kind, f.description) for f in (fee, tax)] == [
        (Decimal("12.19"), TransactionKind.INTEREST_FEE, "FAST Ücreti"),
        (Decimal("0.61"), TransactionKind.INTEREST_FEE, "FAST Ücreti BSMV"),
    ]
    assert (r.title, r.holder, r.receipt_key) == ("Giden FAST", HOLDER, "teb-bankalararasi-123456789-00012345")
    assert sent.ref is not None and sent.ref.page == 1


def test_teb_interbank_receipt_without_a_fee_tells_the_transfer_alone():
    r = read(teb.interbank_receipt(Decimal(300), date(2026, 11, 12), payee="Örnek Alacaklı", fee=None))
    [sent] = r.transactions
    assert (sent.amount, sent.counterparty) == (Decimal(300), "Örnek Alacaklı")


def test_teb_interbank_receipt_of_a_company_stays_out_of_scope():
    set_business_names(["Örnek Teknoloji A.Ş."])
    with pytest.raises(parsers.Skipped) as found:
        read(teb.interbank_receipt(Decimal(100), date(2026, 11, 12), holder="ÖRNEK TEKNOLOJİ ANONİM ŞİRKETİ"))
    assert found.value.business


# --- Vakıfbank dekontu ------------------------------------------------------------------------------


def test_vakifbank_receipt_reads_the_wrapped_names_and_leaves_the_account_to_the_ledger():
    r = read(vakifbank.receipt())
    [account], [sent] = r.accounts, r.transactions
    # It names no account of the sender: the ledger moves its row to the one Vakıfbank account of its currency.
    assert (account.id, account.label) == ("vakifbank-****", "Vakıfbank Vadesiz TL")
    assert (sent.date, sent.amount, sent.kind, sent.counterparty, sent.description) == (
        date(2026, 10, 20),
        Decimal("1000.00"),
        TransactionKind.TRANSFER_CANDIDATE,
        HOLDER,
        f"Giden FAST → {HOLDER} (QNB Bank A.Ş.) — KİRA",
    )
    assert (r.title, r.holder, r.receipt_key) == ("Giden FAST", HOLDER, "vakifbank-dekont-2026000000000001")


def test_vakifbank_receipt_books_its_fee_and_reads_an_empty_note_as_none():
    r = read(vakifbank.receipt(fee="5,25 TL", note=""))
    sent, fee = r.transactions
    assert sent.description == f"Giden FAST → {HOLDER} (QNB Bank A.Ş.)"
    assert (fee.amount, fee.kind, fee.account, fee.description) == (
        Decimal("5.25"),
        TransactionKind.INTEREST_FEE,
        "vakifbank-****",
        "Giden FAST masrafı",
    )


def test_vakifbank_receipt_of_a_company_stays_out_of_scope():
    set_business_names(["Örnek Teknoloji A.Ş."])
    with pytest.raises(parsers.Skipped) as found:
        read(vakifbank.receipt(sender="ÖRNEK TEKNOLOJİ\nANONİM ŞİRKETİ"))
    assert found.value.business


def test_vakifbank_receipt_goes_to_the_listed_account_and_the_lists_row_stands_for_it(ws):
    day = date(2026, 10, 20)
    sent = Move(day, "Hesabınızdan QNB Bank A.Ş. Örnek Kullanıcı hesabına FAST ile gönderildi", Decimal(-1000))
    put(ws.inbox / "Hesap Hareketleri.xlsx", vakifbank.account_xlsx([(sent, "FAST")]))
    put(ws.inbox / "dekont.pdf", vakifbank.receipt())
    intake.apply(ws, intake.plan_inbox(ws))
    ds = analyze(ws).dataset
    [line] = ds.receipts
    assert (line.status, line.txn.account) == (CONFIRMED, "vakifbank-0158000001234567")
    assert [t.amount for t in ds.transactions if t.date == day] == [Decimal(1000)]


# --- Garanti BBVA Yatırım ---------------------------------------------------------------------------


def test_brokerage_statement_holds_the_securities_and_the_cash_moves():
    r = read(garanti.brokerage_statement())
    [account], [s] = r.accounts, r.statements
    assert (account.id, account.type, r.holder) == ("garanti-yatirim-1234567-101", AccountType.BROKERAGE, HOLDER)
    # Dated the month's last business day, the statement covers the calendar month.
    assert (s.start, s.cut_date, s.previous, s.total) == (date(2026, 6, 1), date(2026, 6, 30), Decimal(0), Decimal(0))
    # Two running balances, the closing cash, the securities total and the portfolio total.
    assert s.verified and (s.checks_ok, s.checks_total) == (5, 5)
    assert [(x.code, x.name, x.quantity, x.value, x.as_of) for x in s.securities] == [
        ("ORNEK", "ÖRNEK SANAYİ A.Ş.", Decimal(20), Decimal("1234.5"), date(2026, 6, 30)),
        ("DENEM", "DENEME HOLDİNG", Decimal(5), Decimal(100), date(2026, 6, 30)),
    ]
    dividend, moved = s.transactions
    assert (dividend.kind, dividend.amount, dividend.description) == (
        TransactionKind.INCOME,
        Decimal(-10),
        "ORNEK temettüsü (20 adet)",
    )
    assert (moved.kind, moved.amount, moved.counterparty) == (
        TransactionKind.TRANSFER_CANDIDATE,
        Decimal(10),
        HOLDER,
    )  # on to the user's bank account
    assert [(t.ref.page, t.ref.box[1]) for t in s.transactions] == [(2, 272), (2, 283)]  # their lines on the cash page


def test_a_quiet_month_is_checked_against_the_totals_it_prints():
    page = garanti.holdings_page(
        "26/05/2026", [("ORNEK", "ÖRNEK SANAYİ A.Ş.", "20.000", "1,234.50")], "1,234.50", "1,234.50"
    )
    [s] = read(text_pdf(page)).statements
    assert (s.cut_date, s.verified, s.checks_total, s.transactions) == (date(2026, 5, 31), True, 3, [])
    wrong = garanti.holdings_page(
        "26/05/2026", [("ORNEK", "ÖRNEK SANAYİ A.Ş.", "20.000", "1,234.50")], "1,300.00", "1,300.00"
    )
    assert not read(text_pdf(wrong)).statements[0].verified  # a row the reader missed shows


def test_trade_form_is_a_receipt_of_the_sale_and_its_costs():
    r = read(garanti.trade_form())
    assert (r.accounts[0].id, r.receipt_key, r.holder) == (
        "garanti-yatirim-1234567-101",
        "garanti-yatirim-form-99887766",
        HOLDER,
    )
    sale, costs = r.transactions
    assert (sale.kind, sale.amount, sale.description) == (
        TransactionKind.INVESTMENT,
        Decimal("-123.4"),
        "Hisse satışı: ORNEK 10 adet × 12,34 TL",
    )
    assert (costs.kind, costs.amount, costs.date) == (TransactionKind.INTEREST_FEE, Decimal(1), date(2024, 7, 1))


# --- documents without money movements ------------------------------------------------------------------


@pytest.mark.parametrize(
    "first_page, reason",
    [
        ("KATILIM SERTİFİKA NUMARASI : 1 ANINDA KREDİ HAYAT SİGORTASI", "sigorta poliçesi/bilgilendirmesi"),
        ("İHTİYAÇ KREDİSİ BİLGİ FORMU ÜRÜNE AİT BİLGİLER", "kredi sözleşmesi/formu"),
        ("TÜKETİCİ KREDİSİ SÖZLEŞMESİ - MESAFELİ ... HAYAT SİGORTASI POLİÇESİ", "kredi sözleşmesi/formu"),
        ("SGK OTOMATİK ÖDEME TALİMAT FORMU", "talimat formu"),
        ("ÖDEME HİZMETLERİ ÇERÇEVE SÖZLEŞMESİ ... sigorta poliçesi", "sözleşme"),  # its title names it first
        ("Kampanya duyurusu", "ekstre veya hesap hareketi değil"),
    ],
)
def test_documents_without_money_movements_say_what_they_are(first_page, reason):
    assert not_a_statement(first_page) == reason


def test_an_unknown_pdf_from_a_bank_is_named_by_its_title():
    with pytest.raises(parsers.Skipped, match="talimat formu") as found:
        read(text_pdf([(201, 97, "SGK Otomatik Ödeme Talimat Formu"), (70, 146, "Türk Ekonomi Bankası A.Ş.")]))
    assert not found.value.business


def test_a_utf16_letter_to_the_company_stays_out_of_scope():
    set_business_names(["Örnek Teknoloji A.Ş."])
    letter = "<html><body>Türk Ekonomi Bankası A.Ş. ÖRNEK TEKNOLOJİ ANONİM ŞİRKETİ faiz ve stopaj</body></html>"
    with pytest.raises(parsers.Skipped) as found:
        read(b"\xff\xfe" + letter.encode("utf-16-le"), "Sonuc.htm")
    assert found.value.business


def test_a_masked_account_is_never_guessed_across_currencies():
    receipt = ParseResult(
        "dekont", accounts=[Account("garanti-****999", "x", "Garanti BBVA", AccountType.FX, "EUR", "****999")]
    )
    usd = Account("garanti-1999", "y", "Garanti BBVA", AccountType.FX, "USD", "1999")
    listed = ParseResult(
        "liste",
        accounts=[usd],
        statements=[Statement("garanti-1999", date(2026, 1, 31), "USD", "l.xls", Decimal(0), Decimal(0))],
    )
    resolve_masked([receipt, listed])
    assert receipt.accounts[0].id == "garanti-****999"  # the only candidate holds another currency


# --- filing --------------------------------------------------------------------------------------------


def test_brokerage_statements_are_kept_and_a_resent_month_is_one(ws):
    rows = [("ORNEK", "ÖRNEK SANAYİ A.Ş.", "20.000", "1,234.50")]
    put(
        ws.inbox / "HisseSenediEkstresi.pdf",
        text_pdf(garanti.holdings_page("30/06/2026", rows, "1,234.50", "1,234.50")),
    )
    resent = garanti.holdings_page("30/06/2026", rows, "1,234.50", "1,234.50") + [(37, 830, "tekrar gönderildi")]
    put(ws.inbox / "ikinci" / "HisseSenediEkstresi.pdf", text_pdf(resent))  # other bytes, the same statement
    plan = intake.plan_inbox(ws)
    first, second = plan.items
    assert (first.action, second.action, second.copy_of) == ("processed", "copy", "HisseSenediEkstresi.pdf")
    assert first.result is not None and str(display_path(first.result, ".pdf")) == (
        "Garanti BBVA/Yatırım Hesabı 1234567-101/"
        "2026-06-01 - 2026-06-30 Garanti Yatırım 1234567-101 Hesap Hareketleri.pdf"
    )
    intake.apply(ws, plan)
    a = analyze(ws)
    assert len(a.dataset.statements) == 1 and a.stats["documents"] == 2  # both originals kept, one in the ledger
    [again] = intake.plan_paths(ws, [put(ws.home.parent / "indirilen.pdf", text_pdf(resent + [(37, 845, "3")]))]).items
    assert again.copy_of == "HisseSenediEkstresi.pdf"  # the vault's copy is found too


@pytest.mark.parametrize(
    "account, names",
    [
        (
            Account(
                "garanti-yatirim-1234567-101",
                "Garanti BBVA Yatırım 1234567-101",
                "Garanti BBVA",
                AccountType.BROKERAGE,
                number="1234567-101",
            ),
            ("Yatırım Hesabı 1234567-101", "Yatırım 1234567-101"),
        ),
        (
            Account(
                "isbank-1234-0765432",
                "İş Bankası Vadeli TL 1234-0765432",
                "İş Bankası",
                AccountType.DEPOSIT,
                number="1234-0765432",
            ),
            ("Vadeli Hesap TL 1234-0765432", "Vadeli TL 1234-0765432"),
        ),
    ],
)
def test_brokerage_and_term_deposit_folders(account, names):
    assert account_names(account) == names
