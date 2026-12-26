"""The Transactions screen (F04): the rows filtered, sorted and paged with their totals and the months of their days
that have not closed, as CSV too; one row with where it is printed and why it is what it is; corrections on one row or
many, kept by fingerprint; kept views."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from iplikci import demo, report
from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.api.models import link_out
from iplikci.app.analysis import analyze
from iplikci.app.transactions import Direction, Filter, Period, TransactionKind, period_days, rows_link
from iplikci.app.workspace import Workspace
from iplikci.fakes import garanti, teb

from conftest import add

TOKEN = "deneme-belirteci"
BASE = "http://127.0.0.1:8643"
OWN_PAGE = {"Origin": BASE, "X-Iplikci": "1"}
COFFEE = {"category": "Kafe & Kahve"}


def bearer() -> dict[str, str]:
    return {"Authorization": f"Bearer {TOKEN}"}


def client_for(ws: Workspace) -> TestClient:
    return TestClient(create_app(Context(ws=ws, token=TOKEN, today=lambda: demo.AS_OF)), base_url=BASE)


def signed_in(client: TestClient) -> TestClient:
    url = client.post("/api/login-links", headers=bearer()).json()["url"]
    assert client.get(url, follow_redirects=False).status_code == 303
    return client


@pytest.fixture(scope="module")
def demo_home(tmp_path_factory):
    return demo.build(tmp_path_factory.mktemp("demo") / "veri")


@pytest.fixture
def client(demo_home) -> TestClient:
    return client_for(Workspace.load(demo_home))


@pytest.fixture
def own(tmp_path) -> TestClient:
    """A demo of its own, for the tests that change it."""
    return signed_in(client_for(Workspace.load(demo.build(tmp_path / "demo"))))


def coffee(client: TestClient) -> list[dict]:
    return client.get("/api/transactions", params=COFFEE, headers=bearer()).json()["rows"]


def test_the_list_pages_the_rows_newest_first_with_the_totals_of_all_of_them(client):
    found = client.get("/api/transactions", params={"limit": 10}, headers=bearer()).json()
    days = [r["day"] for r in found["rows"]]
    assert len(days) == 10 and days == sorted(days, reverse=True) and found["next"] == 10
    total = found["totals"]
    # The account's rows and the four cards' statements' rows.
    assert (total["count"], total["counted"], total["excluded"], total["provisional"]) == (156, 156, 0, 0)
    last = client.get("/api/transactions", params={"offset": 150, "limit": 10}, headers=bearer()).json()
    assert len(last["rows"]) == 6 and last["next"] is None


def test_the_filters_keep_a_category_a_merchant_or_words_and_the_totals_follow(client):
    rows = coffee(client)
    assert len(rows) == 10 and {r["category"] for r in rows} == {"Kafe & Kahve"}
    found = client.get("/api/transactions", params=COFFEE, headers=bearer()).json()["totals"]
    assert found["spent"]["minor"] == sum(r["amount"]["minor"] for r in rows) > 0
    by_merchant = client.get("/api/transactions", params={"merchant": "ornek kahve"}, headers=bearer()).json()
    assert by_merchant["totals"]["count"] == 10
    words = client.get("/api/transactions", params={"q": "kahve ornek"}, headers=bearer()).json()
    assert words["totals"]["count"] == 10
    cheapest = client.get(
        "/api/transactions", params={**COFFEE, "sort": "amount", "order": "asc"}, headers=bearer()
    ).json()["rows"]
    assert [r["amount"]["minor"] for r in cheapest] == sorted(r["amount"]["minor"] for r in rows)


def test_a_comma_in_the_search_lists_the_rows_of_either_part_with_what_each_finds(client):
    either = rows_of(client, q="spotify, turkcell")
    assert either["totals"]["count"] == 20 and {r["title"] for r in either["rows"]} == {"Spotify", "Turkcell"}
    assert either["search_parts"] == [
        {"text": "spotify", "said": "“spotify”", "count": 10},
        {"text": "turkcell", "said": "“turkcell”", "count": 10},
    ]
    one = rows_of(client, q="spotify")
    assert one["totals"]["count"] == 10 and one["search_parts"] == []  # one part's count is the list's


def test_a_part_that_finds_no_row_says_so_and_each_counts_within_the_other_filters(client):
    misspelt = rows_of(client, q="spotify, spotfy")
    assert misspelt["totals"]["count"] == 10
    assert [(p["text"], p["count"]) for p in misspelt["search_parts"]] == [("spotify", 10), ("spotfy", 0)]
    market = rows_of(client, q="spotify, migros", category="Market & Gıda")
    # The account's 20 Migros rows and the Garanti card's 4.
    assert [(p["text"], p["count"]) for p in market["search_parts"]] == [("spotify", 0), ("migros", 24)]
    assert market["totals"]["count"] == 24


def test_the_search_understands_days_amounts_and_what_a_movement_is(client):
    october = rows_of(client, q="geçen ay migros")
    assert {r["day"][:7] for r in october["rows"]} == {"2026-10"} and {r["title"] for r in october["rows"]} == {
        "Migros"
    }
    assert october["asked"] == {
        "said": "Ekim 2026 + “migros”",
        "literal": '"geçen ay" migros',
        "undated": "migros",
    }
    assert october["totals"]["count"] == rows_of(client, **OCTOBER, merchant="Migros")["totals"]["count"]
    income = rows_of(client, q="gelenler")
    assert {r["kind"] for r in income["rows"]} == {"income"}
    assert income["totals"]["count"] == rows_of(client, kind="income")["totals"]["count"]
    large = rows_of(client, q="en az 5 bin", sort="amount", order="asc")
    assert large["rows"] and large["rows"][0]["amount"]["minor"] >= 500_000
    assert rows_of(client, q="migros")["asked"] is None  # words alone were understood as nothing else
    assert rows_of(client, q=october["asked"]["literal"])["totals"]["count"] == 0  # no row prints "geçen ay"


def test_the_understood_days_are_the_ones_whose_open_months_are_told(client):
    assert [m["month"] for m in rows_of(client, q="bu ay")["open"]] == ["2026-11"]
    assert rows_of(client, q="şubat")["open"] == []


def test_a_cards_payment_stands_once_when_both_its_sides_are_listed(client):
    both = rows_of(client, kind="card_payment")
    out = [r for r in both["rows"] if r["direction"] == "out"]
    assert out and all(r["other_account"]["label"].startswith("TEB Bonus") for r in out)
    once = rows_of(client, kind="card_payment", once="true")
    # The account's row stands for the card's own; a card paid from an account no document tells keeps its row.
    assert once["totals"]["count"] == both["totals"]["count"] - len(out)
    assert {r["fingerprint"] for r in out} <= {r["fingerprint"] for r in once["rows"]}
    card = next(r for r in both["rows"] if r["other_account"] and r["direction"] == "in")
    alone = rows_of(client, kind="card_payment", account=card["account"]["id"], once="true")
    assert card["fingerprint"] in {r["fingerprint"] for r in alone["rows"]}  # the other side is filtered out
    pair = client.get(f"/api/transactions/{card['fingerprint']}", headers=bearer()).json()["why"]["pair"]
    assert pair["account"] == card["other_account"] and pair["direction"] == "out"


def test_card_payments_alone_are_told_as_money_moved(client):
    found = summary_of(client, q="kart borcu", once="true")
    rows = rows_of(client, q="kart borcu", once="true")["rows"]
    assert found["main"] == "moved" and found["all"]["count"] == len(rows)
    assert found["all"]["moved"]["minor"] == sum(r["amount"]["minor"] for r in rows)
    assert (found["all"]["came"]["minor"], found["all"]["went"]["minor"]) == (0, 0)


def test_a_row_is_found_on_its_page_wherever_that_is(client):
    everything = rows_of(client, limit=100)["rows"]
    wanted = everything[37]["fingerprint"]
    page = rows_of(client, limit=10, at=wanted)
    assert page["offset"] == 30 and page["next"] == 40
    assert page["rows"][7]["fingerprint"] == wanted
    assert rows_of(client, limit=10, at="0" * 20)["offset"] == 0  # no such row: the list's beginning


def summary_of(client: TestClient, **params: object) -> dict:
    found = client.get("/api/transactions/summary", params=params, headers=bearer())
    assert found.status_code == 200, found.text
    return found.json()


OCTOBER = {"from": "2026-10-01", "to": "2026-10-31"}


def test_a_months_summary_is_the_month_ends_figures(client):
    found = summary_of(client, **OCTOBER)
    month = client.get("/api/month-end/2026-10", headers=bearer()).json()["month"]["totals"]
    assert found["all"]["came"] == month["income"]
    went = sum(month[part]["minor"] for part in ("expense", "people", "debt"))
    assert found["all"]["went"]["minor"] == went > 0
    assert found["all"]["aside"] == month["saving"]
    assert [m["month"] for m in found["months"]] == ["2026-10"] and found["months"][0]["sums"] == found["all"]
    assert found["all"]["count"] == rows_of(client, **OCTOBER)["totals"]["count"]
    assert found["usual"] is None  # one month is not a usual one


def test_the_summarys_days_months_and_categories_add_up_to_it(client):
    found = summary_of(client)
    for figure in ("came", "went", "aside"):
        total = found["all"][figure]["minor"]
        assert sum(m["sums"][figure]["minor"] for m in found["months"]) == total
        assert sum(d["sums"][figure]["minor"] for d in found["days"]) == total  # the demo fits in the twelve months
    assert (found["shown_from"], found["shown_to"]) == ("2025-12", "2026-11")
    assert found["first"] == rows_of(client, order="asc", limit=1)["rows"][0]["day"]
    assert found["all"]["went_count"] == sum(w["count"] for w in found["where"])
    assert found["all"]["came_count"] == rows_of(client, kind="income")["totals"]["count"]
    top = found["where"][0]
    rows = rows_of(client, category=top["category"], limit=100)
    assert rows["totals"]["count"] == top["count"]
    assert summary_of(client, category=top["category"])["all"]["went"] == top["amount"]


def test_the_places_behind_a_category_or_an_income_are_told(client):
    markets = summary_of(client, category="Market & Gıda")
    assert sum(p["amount"]["minor"] for p in markets["places"]) == markets["all"]["went"]["minor"]
    top = markets["places"][0]
    assert (
        top["name"] == "Migros"
        and top["is_merchant"]
        and rows_of(client, merchant=top["name"])["totals"]["count"] == top["count"]
    )
    income = summary_of(client, q="gelenler")
    assert sum(p["amount"]["minor"] for p in income["places"]) == income["all"]["came"]["minor"]


def test_the_picture_moves_to_the_year_that_is_asked(client):
    before = summary_of(client, q="2025")
    assert (before["shown_from"], before["shown_to"]) == ("2025-01", "2025-12")
    assert before["days"] == [] and before["first"] is not None
    spring = summary_of(client, q="mart")
    assert (spring["shown_from"], spring["shown_to"]) == ("2025-12", "2026-11")  # it lies in the last twelve months
    winter = summary_of(client, **{"from": "2025-10-01", "to": "2026-02-28"})
    assert (winter["shown_from"], winter["shown_to"]) == ("2025-03", "2026-02")  # neither of them holds all its days


def test_a_usual_month_is_the_mean_of_the_complete_ones(client):
    found = summary_of(client, q="migros")
    usual = found["usual"]
    assert usual["side"] == "went" and usual["months"] >= 2
    newest_first = [m["sums"]["went"]["minor"] for m in found["months"]]
    assert min(newest_first) <= usual["amount"]["minor"] <= max(newest_first)
    assert summary_of(client, q="gelenler")["usual"]["side"] == "came"
    assert summary_of(client, q="hiç yok böyle bir şey") | {"first": None} == {
        "today": "2026-11-15",
        "main": None,
        "all": {"count": 0, "came_count": 0, "went_count": 0, "aside_count": 0}
        | {k: {"minor": 0, "currency": "TRY"} for k in ("came", "went", "aside", "moved")},
        "first": None,
        "shown_from": "2025-12",
        "shown_to": "2026-11",
        "days": [],
        "months": [],
        "where": [],
        "places": [],
        "usual": None,
    }


def test_the_csv_holds_the_rows_of_every_part_too(client):
    text = client.get("/api/transactions.csv", params={"q": "spotify, turkcell"}, headers=bearer()).text
    assert len(text.strip().splitlines()) == 1 + 20


def test_the_filters_take_the_names_the_other_screens_link_with(client):
    march = client.get("/api/transactions", params={"from": "2026-03-01", "to": "2026-03-31"}, headers=bearer())
    assert {r["day"][:7] for r in march.json()["rows"]} == {"2026-03"}
    fees = client.get("/api/transactions", params={"kind": "interest_fee"}, headers=bearer()).json()
    assert fees["totals"]["count"] == 11
    both = client.get("/api/transactions", params={"kind": ["interest_fee", "income"]}, headers=bearer()).json()
    assert both["totals"]["count"] == 20
    assert client.get("/api/transactions", params={"certainty": "provisional"}, headers=bearer()).json()["rows"] == []
    assert client.get("/api/transactions", params={"kind": "faks"}, headers=bearer()).status_code == 422


def rows_of(client: TestClient, **params: str) -> dict:
    response = client.get("/api/transactions", params={"limit": "500", **params}, headers=bearer())
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    ("period", "today", "first", "last"),
    [
        ("this_month", date(2026, 11, 15), date(2026, 11, 1), date(2026, 11, 30)),
        ("last_month", date(2026, 11, 15), date(2026, 10, 1), date(2026, 10, 31)),
        ("last_month", date(2026, 1, 10), date(2025, 12, 1), date(2025, 12, 31)),  # across the year's turn
        ("last_30_days", date(2026, 3, 1), date(2026, 1, 31), date(2026, 3, 1)),
        ("last_3_months", date(2026, 2, 28), date(2025, 12, 1), date(2026, 2, 28)),
        ("last_3_months", date(2028, 2, 1), date(2027, 12, 1), date(2028, 2, 29)),  # a leap year's February
        ("this_year", date(2026, 11, 15), date(2026, 1, 1), date(2026, 12, 31)),
        ("last_year", date(2026, 11, 15), date(2025, 1, 1), date(2025, 12, 31)),
    ],
)
def test_a_named_period_is_its_days_reckoned_from_today(period, today, first, last):
    assert period_days(Period(period), today) == (first, last)


def test_a_named_period_keeps_its_days_as_the_screen_names_them(client):
    # The demo's today is 15 November 2026.
    october = rows_of(client, period="last_month")
    assert october["rows"] and {r["day"][:7] for r in october["rows"]} == {"2026-10"}
    assert october["totals"] == rows_of(client, **{"from": "2026-10-01", "to": "2026-10-31"})["totals"]
    recent = {r["day"] for r in rows_of(client, period="last_30_days")["rows"]}
    assert recent and min(recent) >= "2026-10-17" and max(recent) <= "2026-11-15"
    three = {r["day"][:7] for r in rows_of(client, period="last_3_months")["rows"]}
    assert three and three <= {"2026-09", "2026-10", "2026-11"} and "2026-09" in three
    assert {r["day"][:4] for r in rows_of(client, period="this_year")["rows"]} == {"2026"}
    # The period stands for its days: a from or a to beside it changes nothing.
    assert rows_of(client, period="last_month", **{"from": "2026-03-01"})["totals"] == october["totals"]
    assert client.get("/api/transactions", params={"period": "gecen_ay"}, headers=bearer()).status_code == 422


def test_the_money_in_or_out_alone_and_an_amounts_bounds_keep_their_rows_and_the_totals_follow(client):
    came, went = rows_of(client, direction="in"), rows_of(client, direction="out")
    assert {r["direction"] for r in came["rows"]} == {"in"} and {r["direction"] for r in went["rows"]} == {"out"}
    assert came["totals"]["money_out"]["minor"] == 0 < came["totals"]["money_in"]["minor"]
    assert went["totals"]["money_in"]["minor"] == 0 < went["totals"]["money_out"]["minor"]
    assert came["totals"]["count"] + went["totals"]["count"] == rows_of(client)["totals"]["count"]
    # The amount is the row's own, whichever way it goes, in TL as the list shows it.
    window = rows_of(client, min="100", max="500.50")
    amounts = [r["amount"]["minor"] for r in window["rows"]]
    assert amounts and all(10000 <= a <= 50050 for a in amounts)
    every = [r["amount"]["minor"] for r in rows_of(client)["rows"]]
    assert len(amounts) == sum(10000 <= a <= 50050 for a in every)
    assert rows_of(client, min="100", direction="out")["totals"]["count"] <= went["totals"]["count"]
    for bad in ({"min": "-1"}, {"max": "on"}, {"direction": "sideways"}):
        assert client.get("/api/transactions", params=bad, headers=bearer()).status_code == 422


@pytest.fixture
def waiting(ws) -> TestClient:
    """The Garanti current account's October list and the Bonus card's statement it pays, on 3 November: October waits
    for the card's next statement, September misses the card's first days and November runs."""
    add(ws, "ekim.xls", garanti.account_xls())
    add(ws, "ekstre.pdf", garanti.bonus_statement())
    return TestClient(create_app(Context(ws=ws, token=TOKEN, today=lambda: date(2026, 11, 3))), base_url=BASE)


def open_of(client: TestClient, **params: str) -> list[dict]:
    return rows_of(client, **params)["open"]


def test_a_month_of_the_listed_days_that_has_not_closed_says_what_it_waits_for_and_by_when(waiting):
    [october] = open_of(waiting, **{"from": "2026-10-01", "to": "2026-10-31"})
    assert october == {
        "month": "2026-10",
        "status": "waiting",
        "accounts": [
            {
                "account": {"id": "garanti-1234", "label": october["accounts"][0]["account"]["label"]},
                "status": "waiting",
                "days": [{"start": "2026-10-06", "end": "2026-10-31"}],
                "waiting_for": "6–31 Ekim harcamaları 4 Kasım kesimli ekstreyle eklenecek",
                "late": False,
                "to_fetch": False,
            }
        ],
        "closes_by": "2026-11-04",
        "link": {"screen": "month", "id": "2026-10", "query": {}},
    }


def test_the_open_days_are_the_listed_ones_and_the_accounts_the_filter_keeps(waiting):
    [october] = open_of(waiting, **{"from": "2026-10-01", "to": "2026-10-10"})
    assert october["accounts"][0]["days"] == [{"start": "2026-10-06", "end": "2026-10-10"}]
    # The days before the card's open ones are all in: nothing to wait for.
    assert open_of(waiting, **{"from": "2026-10-01", "to": "2026-10-05"}) == []
    # October waits only for the card: the current account's October is whole.
    assert open_of(waiting, account="garanti-1234567", **{"from": "2026-10-01", "to": "2026-10-31"}) == []


def test_every_day_lists_the_months_not_closed_the_oldest_first_and_a_running_month_names_no_account(waiting):
    found = open_of(waiting)
    assert [(m["month"], m["status"]) for m in found] == [
        ("2026-09", "missing"),
        ("2026-10", "waiting"),
        ("2026-11", "running"),
    ]
    september, _, november = found
    assert september["accounts"][0]["waiting_for"] == "1–5 Eylül için ekstre eksik"
    assert september["closes_by"] is None
    assert (november["accounts"], november["closes_by"]) == ([], None)


def test_the_tags_given_rows_are_offered_the_most_used_first(own):
    fingerprints = [r["fingerprint"] for r in coffee(own)][:3]
    for tags, rows in ((["iş"], fingerprints), (["tatil"], fingerprints[:1])):
        body = {"fingerprints": rows, "tags": tags}
        assert own.post("/api/transactions/bulk", json=body, headers=OWN_PAGE).status_code == 200
    assert own.get("/api/tags", headers=bearer()).json() == [
        {"tag": "iş", "count": 3},
        {"tag": "tatil", "count": 1},
    ]


def test_a_filter_written_as_a_links_query_opens_the_list_on_the_same_rows(client):
    kinds = frozenset({TransactionKind.PURCHASE, TransactionKind.REFUND, TransactionKind.INTEREST_FEE})
    f = Filter(start=date(2026, 8, 1), end=date(2026, 10, 31), kinds=kinds, categories=frozenset({"Kafe & Kahve"}))
    link = link_out(rows_link(f))
    assert link is not None and link.screen == "transactions"
    assert link.query == {  # many values as a list, one as a string, in a steady order
        "from": "2026-08-01",
        "to": "2026-10-31",
        "kind": ["interest_fee", "purchase", "refund"],
        "category": "Kafe & Kahve",
    }
    found = client.get("/api/transactions", params=link.query, headers=bearer()).json()
    assert found["totals"]["count"] == 3 and {r["day"][:7] for r in found["rows"]} == {"2026-08", "2026-09", "2026-10"}
    # The way the money goes and the amount's bounds go into a link too.
    bounded = Filter(direction=Direction.OUT, least=Decimal(100), most=Decimal("500.50"))
    assert bounded.query() == (("direction", "out"), ("min", "100"), ("max", "500.50"))
    assert (
        rows_of(client, **dict(bounded.query()))["totals"]
        == rows_of(client, direction="out", min="100", max="500.50")["totals"]
    )


def test_the_csv_holds_every_row_the_filters_keep_for_turkish_excel(client):
    response = client.get("/api/transactions.csv", params=COFFEE, headers=bearer())
    assert response.headers["content-type"].startswith("text/csv")
    assert 'filename="iplikci-islemler-2026-11-15.csv"' in response.headers["content-disposition"]
    text = response.content.decode("utf-8")
    lines = text.lstrip("﻿").splitlines()
    assert text.startswith("﻿") and lines[0].startswith("Tarih;Ay;Banka;Hesap") and len(lines) == 11
    assert ";Kafe & Kahve;" in lines[1] and "," in lines[1].split(";")[10]


def test_a_description_that_starts_like_a_formula_is_exported_as_text(ws, tmp_path):
    formula = '=HYPERLINK("http://ornek.example";"tikla")'  # a transfer's description, which its sender writes
    moves = [("20/10/2026", formula, "-50,00", "950,00"), ("21/10/2026", "ORNEK GELEN", "50,00", "1.000,00")]
    add(ws, "hareket.xls", teb.account_export(moves))
    text = client_for(ws).get("/api/transactions.csv", headers=bearer()).content.decode("utf-8")
    rows = text.lstrip("\ufeff").splitlines()[1:]
    assert any("'=HYPERLINK" in row for row in rows)
    assert any(";-50,00;" in row for row in rows) and "'-50,00" not in text  # money in stays a number
    a = analyze(ws)
    report.write_csv(a.dataset, tmp_path / "rapor.csv")
    assert "'=HYPERLINK" in (tmp_path / "rapor.csv").read_text(encoding="utf-8-sig")
    report.write_xlsx(a.dataset, tmp_path / "rapor.xlsx", a.insights, a.months)
    sheet = load_workbook(tmp_path / "rapor.xlsx")["İşlemler"]
    found = [c.data_type for line in sheet.iter_rows() for c in line if str(c.value).startswith("=HYPERLINK")]
    assert found and set(found) == {"s"}  # the merchant's and the description's cells, as text


def test_a_rows_detail_names_where_it_is_printed_and_why_it_is_what_it_is(client):
    row = coffee(client)[0]
    found = client.get(f"/api/transactions/{row['fingerprint']}", headers=bearer()).json()
    assert found["printed"]["document"] == row["document"] and found["printed"]["row"] is not None
    why = found["why"]
    assert (why["category"], why["rule"], why["layer"]) == ("transfer_rule", "KAHVE", "shipped")
    assert why["transfer"] == "rule"  # an account list's row, resolved by the rule that names its party
    assert (why["necessity"], why["necessity_layer"]) == ("category", "shipped")
    assert found["correctable"] and found["annotation"] is None and found["told"] == []


def test_a_receipts_row_says_no_statement_covers_its_days(client):
    rows = client.get("/api/transactions", params={"account": "garanti-1234567"}, headers=bearer()).json()["rows"]
    found = client.get(f"/api/transactions/{rows[0]['fingerprint']}", headers=bearer()).json()
    [told] = found["told"]
    assert told["status"] == "no_statement" and told["printed"]["kind"] == "receipt"


def test_an_unknown_fingerprint_is_not_found(client):
    assert client.get(f"/api/transactions/{'0' * 20}", headers=bearer()).status_code == 404
    assert client.get("/api/transactions/kahve", headers=bearer()).status_code == 422


def test_a_correction_on_one_row_is_kept_shown_and_given_back_to_the_rules(own):
    fp = coffee(own)[0]["fingerprint"]
    body = {"category": "market & gıda", "note": "deneme", "tags": ["ev"]}
    assert own.put(f"/api/transactions/{fp}/annotation", json=body, headers=bearer()).status_code == 403
    kept = own.put(f"/api/transactions/{fp}/annotation", json=body, headers=OWN_PAGE).json()
    assert (kept["category"], kept["note"], kept["tags"]) == ("Market & Gıda", "deneme", ["ev"])
    found = own.get(f"/api/transactions/{fp}", headers=bearer()).json()
    assert (found["row"]["category"], found["row"]["tags"]) == ("Market & Gıda", ["ev"])
    assert found["why"]["category"] == "user"
    back = own.put(f"/api/transactions/{fp}/annotation", json={"category": "", "necessity": ""}, headers=OWN_PAGE)
    assert back.json()["category"] == "" and back.json()["note"] == "deneme"
    assert own.get(f"/api/transactions/{fp}", headers=bearer()).json()["row"]["category"] == "Kafe & Kahve"
    gone = own.put(f"/api/transactions/{fp}/annotation", json={"note": "", "tags": []}, headers=OWN_PAGE)
    assert gone.status_code == 200 and gone.json() is None


def test_a_correction_the_rules_cannot_name_is_refused(own):
    fp = coffee(own)[0]["fingerprint"]
    wrong = own.put(f"/api/transactions/{fp}/annotation", json={"category": "Kafe ve Kahve"}, headers=OWN_PAGE)
    assert (wrong.status_code, wrong.json()["code"]) == (400, "correction_refused")
    assert "Kafe & Kahve" in wrong.json()["title"]  # the near miss is suggested
    nothing = own.put(f"/api/transactions/{fp}/annotation", json={}, headers=OWN_PAGE)
    assert nothing.status_code == 400


def test_the_selected_rows_get_one_category_or_more_tags(own):
    first, second = (r["fingerprint"] for r in coffee(own)[:2])
    body = {"fingerprints": [first, second, "f" * 20], "tags": ["iş", "toplantı"]}
    found = own.post("/api/transactions/bulk", json=body, headers=OWN_PAGE).json()
    assert (found["changed"], found["skipped"]) == (2, ["f" * 20])
    tagged = own.get("/api/transactions", params={"tag": "toplantı"}, headers=bearer()).json()["rows"]
    assert {r["fingerprint"] for r in tagged} == {first, second}
    moved = own.post(
        "/api/transactions/bulk", json={"fingerprints": [first], "category": "Market & Gıda"}, headers=OWN_PAGE
    ).json()
    assert moved["changed"] == 1
    row = own.get(f"/api/transactions/{first}", headers=bearer()).json()["row"]
    assert (row["category"], row["tags"]) == ("Market & Gıda", ["iş", "toplantı"])
    assert own.post("/api/transactions/bulk", json={"fingerprints": [first]}, headers=OWN_PAGE).status_code == 400


def test_a_change_to_the_selected_rows_is_taken_back_as_each_was(own):
    """One of them had a category the user gave it: taken back, it is not left to the rules (v1.3.0's review: there
    was no way back at all)."""
    first, second = (r["fingerprint"] for r in coffee(own)[:2])
    given = own.put(
        f"/api/transactions/{first}/annotation",
        json={"category": "Restoran & Yemek", "tags": ["iş"]},
        headers=OWN_PAGE,
    ).json()
    body = {"fingerprints": [first, second], "category": "Market & Gıda", "tags": ["toplu"]}
    done = own.post("/api/transactions/bulk", json=body, headers=OWN_PAGE).json()
    assert done["was"] == [
        {"fingerprint": first, "category": "Restoran & Yemek", "tags": ["iş"], "updated_at": given["updated_at"]},
        {"fingerprint": second, "category": "", "tags": [], "updated_at": ""},
    ]

    def kept() -> list[dict[str, object] | None]:
        return [own.get(f"/api/transactions/{fp}", headers=bearer()).json()["annotation"] for fp in (first, second)]

    assert [a and a["category"] for a in kept()] == ["Market & Gıda"] * 2
    rows = [{**row, "updated_at": row["updated_at"] or None} for row in done["was"]]
    assert own.post("/api/transactions/take-back", json={"rows": rows}, headers=OWN_PAGE).status_code == 204
    assert kept() == [given, None]
    # A change of the category alone leaves the tags given since where they are.
    moved = own.post("/api/transactions/bulk", json={**body, "tags": []}, headers=OWN_PAGE).json()["was"]
    assert [row["tags"] for row in moved] == [None, None]
    wrong = {"rows": [{"fingerprint": first, "category": "Olmayan"}]}
    assert own.post("/api/transactions/take-back", json=wrong, headers=OWN_PAGE).status_code == 400
    gone = {"rows": [{"fingerprint": "f" * 20, "category": ""}]}
    assert own.post("/api/transactions/take-back", json=gone, headers=OWN_PAGE).status_code == 404


def test_a_row_is_split_into_parts_listed_on_their_own_and_joined_again(own):
    row = coffee(own)[0]
    fp, minor = row["fingerprint"], row["amount"]["minor"]
    parts = [{"minor": minor - 1000, "category": "Kafe & Kahve"}, {"minor": 1000, "category": "market & gıda"}]
    kept = own.put(f"/api/transactions/{fp}/annotation", json={"parts": parts}, headers=OWN_PAGE)
    assert kept.status_code == 200
    listed = [r for r in own.get("/api/transactions", headers=bearer()).json()["rows"] if r["split_of"] == fp]
    assert [(r["fingerprint"], r["amount"]["minor"], r["category"]) for r in listed] == [
        (f"{fp}-1", minor - 1000, "Kafe & Kahve"),
        (f"{fp}-2", 1000, "Market & Gıda"),
    ]
    market = own.get("/api/transactions", params={"category": "Market & Gıda"}, headers=bearer()).json()
    assert f"{fp}-2" in {r["fingerprint"] for r in market["rows"]}
    # A part's detail is its row's, whole, with every part.
    found = own.get(f"/api/transactions/{fp}-2", headers=bearer()).json()
    assert (found["row"]["fingerprint"], found["row"]["amount"]["minor"], found["splittable"]) == (fp, minor, True)
    assert [p["fingerprint"] for p in found["parts"]] == [f"{fp}-1", f"{fp}-2"] and found["why"]["category"] != "split"
    # A category for many rows leaves a split one alone; its tags go on the row.
    bulk = own.post(
        "/api/transactions/bulk", json={"fingerprints": [f"{fp}-1"], "category": "Market & Gıda"}, headers=OWN_PAGE
    )
    assert bulk.json() == {"changed": 0, "skipped": [f"{fp}-1"], "was": []}
    tags = {"fingerprints": [f"{fp}-1", f"{fp}-2"], "tags": ["bölünmüş"]}
    tagged = own.post("/api/transactions/bulk", json=tags, headers=OWN_PAGE).json()
    assert (tagged["changed"], tagged["skipped"]) == (1, [])
    assert own.get(f"/api/transactions/{fp}", headers=bearer()).json()["annotation"]["tags"] == ["bölünmüş"]
    joined = own.put(f"/api/transactions/{fp}-1/annotation", json={"parts": []}, headers=OWN_PAGE).json()
    assert joined["tags"] == ["bölünmüş"]
    assert not [r for r in own.get("/api/transactions", headers=bearer()).json()["rows"] if r["split_of"]]


def test_a_split_that_does_not_add_up_or_a_row_that_cannot_be_split_is_refused(own):
    row = coffee(own)[0]
    fp, minor = row["fingerprint"], row["amount"]["minor"]
    short = [{"minor": minor - 1000, "category": "Kafe & Kahve"}, {"minor": 999, "category": "Market & Gıda"}]
    refused = own.put(f"/api/transactions/{fp}/annotation", json={"parts": short}, headers=OWN_PAGE)
    assert (refused.status_code, refused.json()["code"]) == (400, "correction_refused")
    assert "toplamı" in refused.json()["title"]
    zero = [{"minor": 0, "category": "Kafe & Kahve"}, {"minor": minor, "category": "Market & Gıda"}]
    assert own.put(f"/api/transactions/{fp}/annotation", json={"parts": zero}, headers=OWN_PAGE).status_code == 422


def test_a_split_rows_category_is_in_its_parts_and_one_for_the_row_itself_is_refused(own):
    row = coffee(own)[0]
    fp, minor = row["fingerprint"], row["amount"]["minor"]
    url = f"/api/transactions/{fp}/annotation"
    parts = [{"minor": minor - 1000, "category": "Kafe & Kahve"}, {"minor": 1000, "category": "Market & Gıda"}]
    both = own.put(url, json={"parts": parts, "category": "Market & Gıda"}, headers=OWN_PAGE)
    assert (both.status_code, both.json()["code"]) == (400, "correction_refused")
    assert own.put(url, json={"parts": parts}, headers=OWN_PAGE).status_code == 200
    for change in ({"category": "Market & Gıda"}, {"necessity": "required"}):  # it would not show: the parts count
        refused = own.put(f"/api/transactions/{fp}-1/annotation", json=change, headers=OWN_PAGE)
        assert (refused.status_code, refused.json()["code"]) == (400, "correction_refused")
        assert "her parçada" in refused.json()["title"]
    noted = own.put(url, json={"note": "ikiye bölündü"}, headers=OWN_PAGE).json()
    assert [p["minor"] for p in noted["parts"]] == [minor - 1000, 1000]  # the split as the user made it
    joined = own.put(url, json={"parts": [], "category": "Market & Gıda"}, headers=OWN_PAGE).json()
    assert (joined["category"], joined["parts"], joined["note"]) == ("Market & Gıda", [], "ikiye bölündü")


def test_a_split_a_rule_change_no_longer_takes_is_previewed_flagged_and_put_on_the_to_do_list(own):
    row = coffee(own)[0]
    fp, minor = row["fingerprint"], row["amount"]["minor"]
    parts = [{"minor": minor - 1000, "category": "Kafe & Kahve"}, {"minor": 1000, "category": "Market & Gıda"}]
    assert own.put(f"/api/transactions/{fp}/annotation", json={"parts": parts}, headers=OWN_PAGE).status_code == 200
    # A rule counting the merchant as savings makes its rows a kind that is not split: the parts' move is shown too.
    pension = {
        "action": "merchant",
        "category": "Bireysel Emeklilik (BES)",
        "merchant": "Ornek Kahve",
        "patterns": ["ORNEK KAHVE"],
    }
    preview = own.post("/api/rules/categories/preview", json=pension, headers=bearer()).json()
    moves = {(m["before"], m["after"]): m["count"] for m in preview["moves"]}
    assert moves == {("Kafe & Kahve", "Bireysel Emeklilik (BES)"): 10, ("Market & Gıda", "Bireysel Emeklilik (BES)"): 1}
    assert own.put("/api/rules/categories", json=pension, headers=OWN_PAGE).json()["saved"]
    found = own.get(f"/api/transactions/{fp}-2", headers=bearer()).json()  # a part's address finds its row whole
    assert (found["row"]["fingerprint"], found["parts"], found["split_dropped"]) == (fp, [], True)
    assert [p["minor"] for p in found["annotation"]["parts"]] == [minor - 1000, 1000]
    listed = own.get("/api/todos", headers=bearer()).json()
    [todo] = [t for t in listed["items"] if t["kind"] == "split_dropped"]
    assert (todo["target"], todo["link"]["screen"], todo["link"]["id"]) == (fp, "transaction", fp)
    assert "2 parçaya" in todo["detail"] and "BES ve yatırım" in todo["detail"]
    assert listed["counts"]["split_dropped"] == 1


def test_money_moved_between_own_accounts_cannot_be_split(ws):
    add(ws, "giden.xls", teb.account_export([("20/10/2026", "FAST GIDEN", "-500,00", "1.250,00")], number="111111111"))
    add(ws, "gelen.xls", teb.account_export([("20/10/2026", "FAST GELEN", "500,00", "500,00")], number="222222222"))
    client = signed_in(client_for(ws))
    [out, _] = client.get("/api/transactions", headers=bearer()).json()["rows"]
    assert client.get(f"/api/transactions/{out['fingerprint']}", headers=bearer()).json()["splittable"] is False
    halves = [{"minor": 25000, "category": "Giyim"}, {"minor": 25000, "category": "Giyim"}]
    moved = client.put(f"/api/transactions/{out['fingerprint']}/annotation", json={"parts": halves}, headers=OWN_PAGE)
    assert moved.status_code == 400 and "bölünür" in moved.json()["title"]


def test_views_are_kept_by_name_and_a_name_kept_again_replaces_its_view(own):
    assert own.get("/api/transactions/views", headers=bearer()).json() == []
    view = {"name": "Kahveler", "query": {"category": ["Kafe & Kahve"], "from": ["2026-01-01"]}}
    assert own.put("/api/transactions/views", json=view, headers=OWN_PAGE).json() == [view]
    again = {"name": "kahveler", "query": {"merchant": ["Ornek Kahve"]}}
    assert own.put("/api/transactions/views", json=again, headers=OWN_PAGE).json() == [again]
    assert own.delete("/api/transactions/views/kahveler", headers=OWN_PAGE).json() == []
    assert own.delete("/api/transactions/views/kahveler", headers=OWN_PAGE).status_code == 404


def test_a_statement_row_names_the_receipt_it_stands_for_and_an_own_transfer_its_pair(ws):
    day, paid = date(2026, 10, 15), Decimal("3250.00")
    add(ws, "kart-odeme.pdf", teb.card_payment_receipt(paid, day))
    add(ws, "teb.xls", teb.account_export([("15/10/2026", "KREDI KARTI ODEMESI", "-3.250,00", "1.750,00")]))
    add(ws, "giden.xls", teb.account_export([("20/10/2026", "FAST GIDEN", "-500,00", "1.250,00")], number="111111111"))
    add(ws, "gelen.xls", teb.account_export([("20/10/2026", "FAST GELEN", "500,00", "500,00")], number="222222222"))
    client = client_for(ws)
    rows = client.get("/api/transactions", headers=bearer()).json()["rows"]
    payment = next(r for r in rows if r["account"]["id"] == "teb-123456789")
    found = client.get(f"/api/transactions/{payment['fingerprint']}", headers=bearer()).json()
    assert [(t["status"], t["printed"]["kind"]) for t in found["told"]] == [("matched", "receipt")]
    out = next(r for r in rows if r["account"]["id"] == "teb-111111111")
    inc = next(r for r in rows if r["account"]["id"] == "teb-222222222")
    why = client.get(f"/api/transactions/{out['fingerprint']}", headers=bearer()).json()["why"]
    assert (why["transfer"], why["pair"]["fingerprint"]) == ("paired", inc["fingerprint"])
