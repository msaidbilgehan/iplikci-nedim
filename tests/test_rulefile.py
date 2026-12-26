"""Editing the user's rule file as text: the user's comments and layout survive every change."""

from decimal import Decimal
from itertools import permutations

import pytest
import yaml

from iplikci import rulefile

from conftest import RULES


def test_new_merchant_goes_above_the_keywords_and_keeps_comments():
    text = rulefile.add_merchant_rule(RULES, "kafe & kahve", "Kahve Durağı", ["KAHVE DURAGI", "re:\\bKDURAK\\b"])
    lines = text.splitlines()
    i = lines.index('    Kahve Durağı: [KAHVE DURAGI, "re:\\\\bKDURAK\\\\b"]')
    assert lines[i + 1].startswith("    _: [KAHVE]")  # named rules first, as in the rest of the file
    assert "# Deneme kuralları" in text and "# isimli işletme" in text
    data = yaml.safe_load(text)
    assert data["Yeme & İçme"]["Kafe & Kahve"]["Kahve Durağı"] == ["KAHVE DURAGI", "re:\\bKDURAK\\b"]


def test_known_merchant_gets_more_patterns_and_keeps_its_comment():
    text = rulefile.add_merchant_rule(RULES, "Kafe & Kahve", "örnek kahve", ["ORNEKKAHVE", "ORNEK KAHVE"])
    assert "    Örnek Kahve: [ORNEK KAHVE, ORNEKKAHVE]  # isimli işletme\n" in text


def test_empty_category_gets_its_first_merchant():
    text = rulefile.add_merchant_rule(RULES, "Boş Kategori", "Yes", ["5555"])
    assert yaml.safe_load(text)["Yeme & İçme"]["Boş Kategori"] == {"Yes": ["5555"]}  # quoted: no bool, no int


def test_unknown_category_is_refused():
    with pytest.raises(ValueError, match="kategori yok"):
        rulefile.add_merchant_rule(RULES, "Gerekli", "X", ["X"])  # a necessity level, not a category


def test_ended_payment_is_added_updated_and_created():
    text = rulefile.add_ended(RULES, "Örnek Dergi", "2026-10", "kullanıcı iptal etti")
    assert "  Eski Abonelik: 2025-01  # örnek not\n  Örnek Dergi: 2026-10  # kullanıcı iptal etti\n" in text
    text = rulefile.add_ended(text, "eski abonelik", "2025-03")
    assert "  Eski Abonelik: 2025-03  # örnek not\n" in text  # same entry, old note kept
    fresh = rulefile.add_ended("Diğer:\n  Diğer Harcamalar: {}\n", "Örnek Müzik", "2026-09")
    assert yaml.safe_load(fresh)["_biten"] == {"Örnek Müzik": "2026-09"}
    with pytest.raises(ValueError):
        rulefile.add_ended(RULES, "Örnek Dergi", "2026-13")


def test_validate_reads_the_rules_like_the_program():
    rulefile.validate(RULES)
    rulefile.validate("")  # an empty personal file: the defaults alone
    with pytest.raises(ValueError, match="YAML"):
        rulefile.validate("Yeme: [")
    with pytest.raises(ValueError, match="gereklilik"):
        rulefile.validate("_gereklilik:\n  Şart: [Kira]\n")
    with pytest.raises(ValueError, match="kurallar okunamadı"):
        rulefile.validate('Grup:\n  Kategori:\n    İşyeri: ["re:("]\n')
    with pytest.raises(ValueError, match="eşlemelerinden"):
        rulefile.validate("- bir liste\n")


def test_a_rule_can_go_to_a_category_only_the_defaults_have():
    homes = {"Restoran & Yemek": "Yeme & İçme", "Akaryakıt": "Ulaşım & Araç"}
    text = rulefile.add_merchant_rule(RULES, "restoran & yemek", "Ofis Kantini", ["OFIS KANTIN"], homes)
    assert yaml.safe_load(text)["Yeme & İçme"]["Restoran & Yemek"] == {"Ofis Kantini": ["OFIS KANTIN"]}
    assert "# Deneme kuralları" in text  # the rest of the file is untouched
    text = rulefile.add_merchant_rule("", "Akaryakıt", "Ornek Petrol", ["ORNEK PETROL"], homes)
    assert text == "Ulaşım & Araç:\n  Akaryakıt:\n    Ornek Petrol: [ORNEK PETROL]\n"
    with pytest.raises(ValueError, match="kategori yok"):
        rulefile.add_merchant_rule("", "Uydurma", "X", ["X"], homes)


def test_replace_keeps_the_previous_file_in_the_history(tmp_path):
    rules = tmp_path / "personal.yaml"
    rules.write_text(RULES, encoding="utf-8")
    backup = rulefile.replace(rules, RULES + "\n# yeni\n", tmp_path / "history")
    assert backup is not None and backup.name.startswith("personal ")
    assert backup.read_text(encoding="utf-8") == RULES and rules.read_text(encoding="utf-8").endswith("# yeni\n")
    assert sorted(p.name for p in tmp_path.iterdir()) == ["history", "personal.yaml"]  # no temp file left


def test_the_first_personal_file_has_nothing_to_keep(tmp_path):
    rules = tmp_path / "rules" / "personal.yaml"
    assert rulefile.replace(rules, RULES, tmp_path / "rules" / "history") is None
    assert rules.read_text(encoding="utf-8") == RULES
    assert not (tmp_path / "rules" / "history").exists()


def test_an_ended_payment_is_taken_off_the_list_and_an_unknown_one_is_refused():
    text = rulefile.remove_ended(RULES, "eski abonelik")
    assert "Eski Abonelik" not in text and "# Deneme kuralları" in text
    rulefile.validate(text)
    with pytest.raises(ValueError, match="bitmiş olarak yazılı değil"):
        rulefile.remove_ended(RULES, "Örnek Dergi")


def test_a_monthly_income_is_added_changed_and_taken_off_with_its_comment_kept():
    text = rulefile.add_income(RULES, "Örnek Yazılım", Decimal("1800.00"), "EUR", 5)
    assert "# Her ay geldiğini bildiğiniz gelirler" in text and "# Deneme kuralları" in text
    assert "_düzenli_gelir:\n  Örnek Yazılım: {tutar: 1800, para: EUR, gün: 5}\n" in text
    rulefile.validate(text)
    commented = text.replace("gün: 5}\n", "gün: 5}  # sözleşme\n")
    changed = rulefile.add_income(commented, "örnek yazılım", Decimal("2750.50"), "EUR", 3)
    assert "  Örnek Yazılım: {tutar: 2750.5, para: EUR, gün: 3}  # sözleşme\n" in changed  # the entry's own spelling
    tl = rulefile.add_income(changed, "Örnek Kira Geliri", Decimal(7500), "TRY", 5)
    assert yaml.safe_load(tl)["_düzenli_gelir"]["Örnek Kira Geliri"] == {"tutar": 7500, "para": "TL", "gün": 5}
    back = rulefile.remove_income(tl, "Örnek Yazılım")
    assert "Örnek Yazılım" not in back and "Örnek Kira Geliri" in back
    rulefile.validate(back)
    with pytest.raises(ValueError, match="her ay gelen bir gelir olarak yazılı değil"):
        rulefile.remove_income(back, "Örnek Yazılım")
    with pytest.raises(ValueError, match="sıfırdan büyük"):
        rulefile.add_income(RULES, "Örnek Yazılım", Decimal(0), "EUR", 1)


def test_a_merchants_own_necessity_is_set_changed_and_taken_back():
    text = rulefile.set_merchant_necessity(RULES, "Örnek Kahve", "Gereksiz")
    assert yaml.safe_load(text)["_gereklilik_işyeri"] == {"Örnek Kahve": "Gereksiz"}
    text = rulefile.set_merchant_necessity(text, "örnek kahve", "Gerekli")
    assert yaml.safe_load(text)["_gereklilik_işyeri"] == {"Örnek Kahve": "Gerekli"}
    rulefile.validate(text)
    back = rulefile.remove_merchant_necessity(text, "Örnek Kahve")
    assert yaml.safe_load(back)["_gereklilik_işyeri"] is None  # the section stays, empty
    rulefile.validate(back)


@pytest.mark.parametrize(
    "start",
    [RULES, RULES + "\n_düzenli:\n  - Kira  # ev\n", RULES + "\n_düzenli: [Kira]  # ev\n"],
    ids=["no list yet", "block list", "flow list"],
)
def test_a_commitment_category_is_added_once_and_taken_off_whatever_the_lists_style(start):
    text = rulefile.add_regular(start, "Dijital Abonelikler")
    assert rulefile.add_regular(text, "dijital abonelikler") == text  # once
    assert "Dijital Abonelikler" in yaml.safe_load(text)["_düzenli"]
    assert "# Deneme kuralları" in text and ("# ev" in text) == ("# ev" in start)
    rulefile.validate(text)
    back = rulefile.remove_regular(text, "Dijital Abonelikler")
    assert "Dijital Abonelikler" not in (yaml.safe_load(back)["_düzenli"] or [])
    with pytest.raises(ValueError, match="düzenli ödeme kategorisi olarak yazılı değil"):
        rulefile.remove_regular(back, "Dijital Abonelikler")


def test_a_place_that_counts_as_one_thing_alone_moves_there_with_its_patterns():
    """A place taught once could never be taught again: its earlier entry stood before the new one (v1.3.0's review)."""
    first = rulefile.add_merchant_rule(RULES, "Kafe & Kahve", "Örnek Kahve", ["ORNEKKAHVE"])
    text = rulefile.add_merchant_rule(first, "Market & Gıda", "örnek kahve", ["ORNEK KAHVE"], only=True)
    data = yaml.safe_load(text)["Yeme & İçme"]
    assert "Örnek Kahve" not in data["Kafe & Kahve"]
    assert data["Market & Gıda"]["örnek kahve"] == ["ORNEK KAHVE", "ORNEKKAHVE"]
    assert data["Kafe & Kahve"]["_"] == ["KAHVE"]  # what is not the place's stays
    # Under its own category it is a known merchant, and a listed entry is read as one on a line is.
    again = rulefile.add_merchant_rule(text, "Market & Gıda", "Örnek Kahve", ["ORNK KHV"], only=True)
    assert yaml.safe_load(again)["Yeme & İçme"]["Market & Gıda"]["örnek kahve"][-1] == "ORNK KHV"
    listed = "Yeme & İçme:\n  Kafe & Kahve:\n    Örnek Kahve:\n      - ORNEK KAHVE\n      - KHV\n  Market & Gıda: {}\n"
    moved = yaml.safe_load(rulefile.add_merchant_rule(listed, "Market & Gıda", "Örnek Kahve", ["KHV"], only=True))
    assert moved == {"Yeme & İçme": {"Kafe & Kahve": None, "Market & Gıda": {"Örnek Kahve": ["KHV", "ORNEK KAHVE"]}}}


def test_a_category_written_on_one_line_is_opened_for_a_rule():
    line = '  Kafe & Kahve: {Örnek Kahve: [ORNEK KAHVE], "Kahve: Evi": KHV}  # köşedeki\n'
    text = f"Yeme & İçme:\n{line}  Market & Gıda: {{}}\n"
    # The place moves out of it, which left it there unseen before; a line nothing is said of stays as it is.
    moved = rulefile.add_merchant_rule(text, "Market & Gıda", "Örnek Kahve", ["ORNEK"], only=True)
    assert "  Kafe & Kahve:  # köşedeki\n" in moved
    assert yaml.safe_load(moved)["Yeme & İçme"] == {
        "Kafe & Kahve": {"Kahve: Evi": ["KHV"]},
        "Market & Gıda": {"Örnek Kahve": ["ORNEK", "ORNEK KAHVE"]},
    }
    assert line in rulefile.add_merchant_rule(text, "Market & Gıda", "Başka Yer", ["BASKA"], only=True)
    added = rulefile.add_merchant_rule(text, "Kafe & Kahve", "Başka Yer", ["BASKA"])
    assert yaml.safe_load(added)["Yeme & İçme"]["Kafe & Kahve"]["Başka Yer"] == ["BASKA"]


def test_one_change_is_taken_back_and_the_ones_after_it_stay():
    """Two answers in a row write one file: taking the first back put the whole earlier file back, and the second
    answer was lost (v1.3.0's review)."""
    first = rulefile.add_merchant_rule(RULES, "Kafe & Kahve", "Kahve Durağı", ["KAHVE DURAGI"])
    second = rulefile.add_merchant_rule(first, "Kafe & Kahve", "Kahve Evi", ["KAHVE EVI"])
    third = rulefile.add_income(second, "Örnek İşveren", Decimal(40000), "TRY", 5)
    text = rulefile.take_back(third, first, RULES)
    assert "Kahve Durağı" not in text and "Kahve Evi: [KAHVE EVI]" in text and "Örnek İşveren" in text
    assert rulefile.take_back(first, first, RULES) == RULES  # nothing came after it
    # The other way round: the later one goes, the earlier stays.
    assert rulefile.take_back(third, second, first) == rulefile.add_income(
        first, "Örnek İşveren", Decimal(40000), "TRY", 5
    )
    # What it took out comes back beside what was written since.
    ended = rulefile.remove_ended(RULES, "Eski Abonelik")
    later = rulefile.add_merchant_rule(ended, "Kafe & Kahve", "Kahve Evi", ["KAHVE EVI"])
    back = rulefile.take_back(later, ended, RULES)
    assert "  Eski Abonelik: 2025-01  # örnek not\n" in back and "Kahve Evi" in back


@pytest.mark.parametrize("start", [RULES, "", "# Kurallarım\n\nYeme & İçme:\n  Kafe & Kahve: {}\n"])
def test_changes_are_taken_back_in_any_order(start):
    """Each answer may stand on a group or a category an earlier one made: it stays until nothing is in it."""

    def said(text: str) -> dict:  # what the file says; a heading left empty says nothing
        read = yaml.safe_load(text) or {}
        found = {k: {c: m for c, m in v.items() if m} for k, v in read.items() if isinstance(v, dict)}
        return {k: v for k, v in found.items() if v}

    homes = {"Kafe & Kahve": "Yeme & İçme", "Market & Gıda": "Yeme & İçme"}
    edits = [
        lambda text: rulefile.add_merchant_rule(text, "Kafe & Kahve", "Kahve Durağı", ["KAHVE DURAGI"], homes),
        lambda text: rulefile.add_merchant_rule(text, "Market & Gıda", "Örnek Market", ["ORNEK MARKET"], homes),
        lambda text: rulefile.add_income(text, "Örnek İşveren", Decimal(40000), "TRY", 5),
        lambda text: rulefile.add_ended(text, "Örnek Dergi", "2026-10"),
    ]
    made, text = [], start
    for change in edits:
        after = change(text)
        made.append((after, text))
        text = after
    for order in permutations(made):
        now = text
        for after, before in order:
            now = rulefile.take_back(now, after, before)
            rulefile.validate(now)
        assert said(now) == said(start)
        assert now == start or start == ""


HOMES = {"İnternet & Telefon": "Ev & Faturalar", "Kira": "Ev & Faturalar", "Market & Gıda": "Yeme & İçme"}
HOUSE = "Ev & Faturalar:\n  Kira:\n    Ev sahibi: [VELI ORNEKSOY]\n_düzenli: [Kira]\n"


def test_a_rule_written_beside_a_changed_line_keeps_its_own_category():
    """Two places taught the same new category, which was then made a commitment: with the first taken back the second
    moved to the category above, unseen (the last review of 1.3.0)."""
    first = rulefile.add_merchant_rule(HOUSE, "İnternet & Telefon", "Ada Net", ["ADA NET"], HOMES)
    second = rulefile.add_merchant_rule(first, "İnternet & Telefon", "Bora Net", ["BORA NET"], HOMES)
    third = rulefile.add_regular(second, "İnternet & Telefon")
    text = rulefile.take_back(third, first, HOUSE)
    assert text == third.replace("    Ada Net: [ADA NET]\n", "")
    # A line put back stands under the rule written above it since, not before it: the file could not be read.
    regular = rulefile.add_regular(HOUSE, "İnternet & Telefon")
    taught = rulefile.add_merchant_rule(regular, "Kira", "Bora Han", ["BORA HAN"], HOMES)
    assert rulefile.take_back(taught, regular, HOUSE) == rulefile.add_merchant_rule(
        HOUSE, "Kira", "Bora Han", ["BORA HAN"], HOMES
    )


def test_a_list_two_changes_wrote_into_loses_only_what_the_first_added():
    first = rulefile.add_regular(HOUSE, "İnternet & Telefon")
    second = rulefile.add_regular(first, "Market & Gıda")
    assert rulefile.take_back(second, first, HOUSE) == rulefile.add_regular(HOUSE, "Market & Gıda")
    taken = rulefile.remove_regular(second, "Kira")
    assert "_düzenli: [Market & Gıda, Kira]" in rulefile.take_back(
        rulefile.remove_regular(taken, "İnternet & Telefon"), taken, second
    )


def test_blank_lines_at_the_end_of_a_file_stand_in_no_changes_way():
    start = "Yeme & İçme:\n  Market & Gıda:\n    Bakkal: [BAKKAL AMCA]\n\n\n"
    first = rulefile.add_merchant_rule(start, "Kira", "Ev sahibi", ["VELI ORNEKSOY"], HOMES)
    second = rulefile.add_ended(first, "Örnek Dergi", "2026-10")
    text = rulefile.take_back(rulefile.take_back(second, first, start), second, first)
    assert text.strip() == start.strip()


def test_what_comes_out_of_a_change_taken_back_is_checked_by_what_it_says(monkeypatch):
    """Whatever the lines do, a rule never moves unseen: what cannot be told is refused with its reason."""
    first = rulefile.add_merchant_rule(HOUSE, "İnternet & Telefon", "Ada Net", ["ADA NET"], HOMES)
    second = rulefile.add_merchant_rule(first, "İnternet & Telefon", "Bora Net", ["BORA NET"], HOMES)
    monkeypatch.setattr(rulefile, "_needed", lambda *_: set())  # the category would go from above the second rule
    with pytest.raises(ValueError, match="o zamandan beri değişti"):
        rulefile.take_back(second, first, HOUSE)


def test_a_change_whose_own_line_changed_since_is_not_taken_back():
    made = rulefile.add_income(RULES, "Örnek İşveren", Decimal(40000), "TRY", 5)
    raised = rulefile.add_income(made, "Örnek İşveren", Decimal(45000), "TRY", 5)
    with pytest.raises(ValueError, match="o zamandan beri değişti"):
        rulefile.take_back(raised, made, RULES)
