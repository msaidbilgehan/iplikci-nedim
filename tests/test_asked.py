"""What the movements' search box understands (iplikci.asked): days, amounts and what a movement is, beside the words
looked for in a row."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from iplikci import asked
from iplikci.categorize import UNCATEGORIZED
from iplikci.domain.codes import Certainty, Necessity, SavingPart, TransactionKind
from iplikci.domain.text import fold

TODAY = date(2026, 11, 15)  # a Sunday


@dataclass(frozen=True)
class Row:
    words: str = "ORNEK MARKET"
    day: date = TODAY
    amount: Decimal = Decimal(100)
    kind: TransactionKind = TransactionKind.PURCHASE
    category: str = "Market & Gıda"
    necessity: Necessity | None = Necessity.REQUIRED
    certainty: Certainty = Certainty.CONFIRMED
    installment: str = ""
    note: str = ""
    tags: tuple[str, ...] = ()
    saving_part: SavingPart | None = None


def finds(search: str, row: Row) -> bool:
    return asked.read(search, TODAY).finds(row, fold(row.words))


def said(search: str) -> str:
    return asked.read(search, TODAY).said


@pytest.mark.parametrize(
    ("search", "first", "last", "name"),
    [
        ("bugün", "2026-11-15", "2026-11-15", "Bugün"),
        ("dün", "2026-11-14", "2026-11-14", "Dün"),
        ("bu hafta", "2026-11-09", "2026-11-15", "Bu hafta"),
        ("geçen hafta", "2026-11-02", "2026-11-08", "Geçen hafta"),
        ("bu ay", "2026-11-01", "2026-11-30", "Kasım 2026"),
        ("Geçen Ay", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("gecen ayki", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("bu yıl", "2026-01-01", "2026-12-31", "2026"),
        ("geçen sene", "2025-01-01", "2025-12-31", "2025"),
        ("son 30 gün", "2026-10-17", "2026-11-15", "Son 30 gün"),
        ("son 2 hafta", "2026-11-02", "2026-11-15", "Son 2 hafta"),
        ("son 3 ay", "2026-08-16", "2026-11-15", "Son 3 ay"),
        ("son yıl", "2025-11-16", "2026-11-15", "Son yıl"),
        ("ekim", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("ekimde", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("Ekim’deki", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("ekim ayında", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("aralık", "2025-12-01", "2025-12-31", "Aralık 2025"),  # this year's has not come yet
        ("ekim 2024", "2024-10-01", "2024-10-31", "Ekim 2024"),
        ("2024 ekim", "2024-10-01", "2024-10-31", "Ekim 2024"),
        ("2024 yılının ekim ayı", "2024-10-01", "2024-10-31", "Ekim 2024"),
        ("ekim 2024 yılında", "2024-10-01", "2024-10-31", "Ekim 2024"),
        ("geçen yıl ekim", "2025-10-01", "2025-10-31", "Ekim 2025"),
        ("ekim geçen sene", "2025-10-01", "2025-10-31", "Ekim 2025"),
        ("geçen yılın ekim ayı", "2025-10-01", "2025-10-31", "Ekim 2025"),
        ("bu yıl ekim", "2026-10-01", "2026-10-31", "Ekim 2026"),
        ("geçen yıl 12 ekim", "2025-10-12", "2025-10-12", "12 Ekim 2025"),
        ("şubat 2024", "2024-02-01", "2024-02-29", "Şubat 2024"),
        ("2025", "2025-01-01", "2025-12-31", "2025"),
        ("2025’te", "2025-01-01", "2025-12-31", "2025"),
        ("2025 yılında", "2025-01-01", "2025-12-31", "2025"),
        ("12 ekim", "2026-10-12", "2026-10-12", "12 Ekim 2026"),
        ("20 kasım", "2025-11-20", "2025-11-20", "20 Kasım 2025"),
        ("12-15 ekim 2025", "2025-10-12", "2025-10-15", "12–15 Ekim 2025"),
        ("12.10", "2026-10-12", "2026-10-12", "12 Ekim 2026"),
        ("12.10.2024", "2024-10-12", "2024-10-12", "12 Ekim 2024"),
        ("2026-10-12", "2026-10-12", "2026-10-12", "12 Ekim 2026"),
    ],
)
def test_days_are_understood_as_a_person_says_them(search, first, last, name):
    found = asked.read(search, TODAY)
    assert found.days == (date.fromisoformat(first), date.fromisoformat(last))
    assert found.said == name


def test_a_month_and_a_word_are_both_needed():
    assert said("ekim market") == "Ekim 2026 + “market”"
    assert finds("ekim market", Row(day=date(2026, 10, 3)))
    assert not finds("ekim market", Row(day=date(2026, 9, 3)))
    assert not finds("ekim market", Row("ORNEK KAHVE", day=date(2026, 10, 3)))


@pytest.mark.parametrize(
    ("search", "name", "kept", "left_out"),
    [
        ("2000 üstü", "2.000 TL ve üstü", ["2000", "2500.50"], ["1999.99"]),
        ("2.000 TL’den fazla", "2.000 TL ve üstü", ["2000"], ["1999.99"]),
        ("2000 den fazla", "2.000 TL ve üstü", ["2000"], ["1999.99"]),
        ("en az 2 bin tl", "2.000 TL ve üstü", ["2000"], ["1999.99"]),
        ("2 binden fazla", "2.000 TL ve üstü", ["2000"], ["1999.99"]),
        ("> 750", "750 TL ve üstü", ["750"], ["749"]),
        ("500 altı", "500 TL ve altı", ["500", "3"], ["500.01"]),
        ("en fazla 500", "500 TL ve altı", ["500"], ["501"]),
        ("<500", "500 TL ve altı", ["500"], ["501"]),
        ("500’e kadar", "500 TL ve altı", ["500"], ["501"]),
        ("1000 ile 2000 arası", "1.000–2.000 TL arası", ["1000", "2000"], ["999", "2001"]),
        ("2000-1000 TL arası", "1.000–2.000 TL arası", ["1000", "2000"], ["999", "2001"]),
        ("349,90", "349,90 TL", ["349.90"], ["349", "349.91"]),
        ("349 TL", "349 TL", ["349", "349.90"], ["350"]),
        ("2020 üstü", "2.020 TL ve üstü", ["2020"], ["2019"]),
        ("2025 TL", "2.025 TL", ["2025"], ["2024"]),  # money, said so: no year
    ],
)
def test_amounts_are_understood_with_the_words_beside_them(search, name, kept, left_out):
    assert said(search) == name
    assert all(finds(search, Row(amount=Decimal(value))) for value in kept)
    assert not any(finds(search, Row(amount=Decimal(value))) for value in left_out)


def test_a_bare_number_is_an_amount_or_a_number_the_row_prints():
    assert not asked.read("350", TODAY).is_understood
    assert finds("350", Row(amount=Decimal("350.75")))
    assert finds("350", Row("SUBE 350", amount=Decimal(12)))
    assert not finds("350", Row(amount=Decimal(3500)))


@pytest.mark.parametrize(
    ("search", "name", "row"),
    [
        ("gelenler", "Gelenler", Row(kind=TransactionKind.INCOME)),
        ("gidenler", "Gidenler", Row(kind=TransactionKind.P2P_TRANSFER)),
        ("harcamalarım", "Harcamalar", Row(kind=TransactionKind.INTEREST_FEE)),
        ("iade", "Geri gelenler", Row(kind=TransactionKind.REFUND)),
        ("iade", "Geri gelenler", Row("VERGI IADESI", kind=TransactionKind.INCOME)),
        ("kart borcu", "Kart borcu ödemeleri", Row(kind=TransactionKind.CARD_PAYMENT)),
        ("kendi hesaplarım arası", "Kendi hesaplarınız arası", Row(kind=TransactionKind.OWN_TRANSFER)),
        ("kenara", "Kenara konanlar", Row(kind=TransactionKind.OWN_TRANSFER, saving_part=SavingPart.DEPOSIT)),
        ("taksit", "Taksitliler", Row(installment="2/6")),
        ("geçici", "Ekstresini bekleyenler", Row(certainty=Certainty.PROVISIONAL)),
        ("notlu", "Notlular", Row(note="doğum günü")),
        ("belirsiz", "Ne olduğu belirsizler", Row(category=UNCATEGORIZED)),
        ("gereksiz", "Gereksizler", Row(necessity=Necessity.UNNECESSARY)),
        ("#Tatil", "#Tatil", Row(tags=("tatil",))),
    ],
)
def test_what_a_movement_is_is_understood(search, name, row):
    assert said(search) == name
    assert finds(search, row)
    assert not finds(search, Row(kind=TransactionKind.CASH_ADVANCE))


def test_an_amount_that_looks_like_a_year_beside_a_month_is_still_an_amount():
    assert said("ekim 2025 tl") == "Ekim 2026 + 2.025 TL"
    assert said("ekim 2025 üstü") == "Ekim 2026 + 2.025 TL ve üstü"
    assert said("ekim 2025") == "Ekim 2025"


@pytest.mark.parametrize("search", ["gelir idaresi", "Gelir Vergisi 2. taksit", "zorunlu deprem sigortası"])
def test_a_name_that_begins_with_an_understood_word_is_looked_for_as_written(search):
    assert "Gelenler" not in said(search) and "Gerekliler" not in said(search)
    assert finds(search, Row(fold(search), kind=TransactionKind.PURCHASE, installment="2/3"))
    assert said("gelir ekim") == "Gelenler + Ekim 2026"  # the word itself is understood as before


def test_a_comma_leaves_each_part_its_own_days():
    search = "ekim migros, eylül şok"
    assert said(search) == "Ekim 2026 + “migros” ya da Eylül 2026 + “şok”"
    assert finds(search, Row("MIGROS", day=date(2026, 10, 3)))
    assert finds(search, Row("SOK", day=date(2026, 9, 3)))
    assert not finds(search, Row("MIGROS", day=date(2026, 9, 3)))
    assert asked.read(search, TODAY).days == (date(2026, 9, 1), date(2026, 10, 31))
    assert asked.read("ekim, migros", TODAY).days == (None, None)  # the second part names no day


@pytest.mark.parametrize("search", ["martı", "martin", "ekimci", "sonbahar", "31 kasımpaşa", "bin", "son", "faturalar"])
def test_a_word_that_only_begins_like_a_known_one_is_looked_for_as_written(search):
    assert not asked.read(search, TODAY).is_understood
    assert finds(search, Row(search))


def test_a_quoted_word_is_looked_for_as_written_and_the_answer_offers_that_search():
    found = asked.read("kasım yılmaz", TODAY)
    assert found.literal == '"kasım" yılmaz'
    literal = asked.read(found.literal, TODAY)
    assert not literal.is_understood and literal.literal == found.literal
    assert finds(found.literal, Row("FAST KASIM YILMAZ", day=date(2020, 1, 1)))
    assert literal.said == "“kasım yılmaz”"


def test_the_same_search_without_its_days_is_offered_for_other_days():
    assert asked.read("ekim market", TODAY).undated == "market"
    assert asked.read("ekim migros, eylül şok", TODAY).undated == "migros, şok"
    assert asked.read('geçen ay "ekim" 2000 üstü', TODAY).undated == '"ekim" 2000 üstü'
    assert asked.read("ekim", TODAY).undated == ""


def test_without_a_day_the_words_alone_are_looked_for():
    found = asked.read("ekim 2000 üstü gelenler", None)
    assert not found.is_understood and found.days == (None, None)
    assert found.finds(Row("EKIM 2000 USTU GELENLER"), "EKIM 2000 USTU GELENLER")


@pytest.mark.parametrize(
    ("name", "search"),
    [
        ("ORNEK MARKET", "ORNEK MARKET"),
        ("MART KIRTASIYE", '"MART KIRTASIYE"'),
        ("ORNEK GIDA, KADIKOY", '"ORNEK GIDA, KADIKOY"'),
        ("TAKSIT 3", '"TAKSIT 3"'),
    ],
)
def test_a_name_searched_exactly_is_never_understood_as_something_else(name, search):
    assert asked.exactly(name) == search


WORDS = st.lists(
    st.sampled_from(
        ["ekim", "31", "kasım", "2025", "2000", "üstü", "en", "az", "son", "3", "ay", "bin", "TL", "market", "gelen"]
        + ["para", "arası", "ile", ",", '"', "12.10", "30.02", "0", "-", ">", "#", "1,5", "’den", "2100"]
    ),
    max_size=8,
).map(" ".join)


@given(WORDS)
def test_any_words_are_read_and_the_literal_search_finds_a_row_that_prints_them(text):
    found = asked.read(text, TODAY)
    literal = asked.read(found.literal, TODAY)
    assert not literal.is_understood
    for part in literal.parts:
        words = fold(" ".join(term.text for term in part.terms))
        assert part.finds(Row(words, day=date(1999, 1, 1), amount=Decimal("0.01")), words)


@given(st.text(max_size=40))
def test_a_name_searched_exactly_finds_its_own_row(name):
    assert asked.read(asked.exactly(name), TODAY).finds(Row(name, day=date(1999, 1, 1)), fold(name))


def test_every_phrase_of_the_file_is_understood():
    words = asked.vocabulary()
    for phrase in (*words.days, *words.movements):
        found = asked.read(" ".join(phrase), TODAY)
        assert found.is_understood and len(found.parts[0].terms) == 1, phrase
