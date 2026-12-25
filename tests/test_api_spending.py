"""The Değerlendirme screen's spending cards (F10, the MVP report's): tiles, months by group and by necessity,
categories, merchants, money in and out by month and the three-month forecast, narrowed by the Transactions screen's
filters; the forecast by every filter but the period. Averages use complete months only."""

from dataclasses import replace
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from iplikci import demo, month_end
from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.app.spending import spending
from iplikci.app.transactions import Filter
from iplikci.app.workspace import Workspace
from iplikci.domain.codes import CARD_TYPES, MonthStatus

TOKEN = "deneme-belirteci"
BASE = "http://127.0.0.1:8643"
OWN_PAGE = {"Origin": BASE, "X-Iplikci": "1"}


@pytest.fixture(scope="module")
def client(tmp_path_factory) -> TestClient:
    ws = Workspace.load(demo.build(tmp_path_factory.mktemp("demo") / "veri"))
    return TestClient(
        create_app(Context(ws=ws, token=TOKEN, today=lambda: demo.AS_OF)), base_url="http://127.0.0.1:8643"
    )


def bearer() -> dict[str, str]:
    return {"Authorization": f"Bearer {TOKEN}"}


def cards(client: TestClient, **query: str | list[str]) -> dict:
    response = client.get("/api/spending", params=query, headers=bearer())
    assert response.status_code == 200
    return response.json()


@pytest.fixture(scope="module")
def found(client) -> dict:
    return cards(client)


def test_without_a_period_the_last_twelve_months_of_the_data_count(found):
    # The cards' November statements bring the running month's first days.
    assert found["period"] == {"start": "2026-01", "end": "2026-11", "first": "2026-01", "last": "2026-11"}
    tiles = found["tiles"]
    assert tiles["total"]["minor"] == sum(c["total"]["minor"] for c in found["categories"])
    assert tiles["count"] == sum(c["count"] for c in found["categories"])


def test_the_monthly_average_leaves_out_a_month_the_documents_cover_only_partly(found):
    tiles = found["tiles"]
    # July has a gap in the documents, and November is still running.
    assert (tiles["average_months"], tiles["partial_months"]) == (9, 2)
    assert [m["month"] for m in found["by_group"]["months"] if m["partial"]] == ["2026-07", "2026-11"]
    assert tiles["income_average"]["minor"] > 0 and float(tiles["income_share"]) < 1


def test_a_month_that_ended_with_little_still_to_come_is_drawn_as_the_others_and_averaged_nowhere(client):
    # October's last days on one card come with its next statement, and usually hold a small part of the month.
    a = client.app.state.context.analysis.get()  # type: ignore[attr-defined]
    card = next(k for k, c in a.dataset.coverage.items() if "2026-10" in c and a.dataset.accounts[k].type in CARD_TYPES)
    coverage = {**a.dataset.coverage, card: {**a.dataset.coverage[card], "2026-10": 0.6}}
    rest = month_end.Rest("gider", Decimal(100), Decimal("0.04"), 6)
    ended = [replace(me, status=MonthStatus.WAITING, rest=rest) if me.month == "2026-10" else me for me in a.months]
    ended_october = replace(a, dataset=replace(a.dataset, coverage=coverage), months=ended)

    def october(**narrowed: object) -> tuple[bool, bool]:
        found = spending(ended_october, Filter(**narrowed))  # type: ignore[arg-type]
        [row] = [m for m in found.by_group.months if m.month == "2026-10"]
        [flow] = [m for m in found.flow if m.month == "2026-10"] or [row]
        assert (flow.partial, flow.nearly_complete) == (row.partial, row.nearly_complete)
        return row.partial, row.nearly_complete

    assert october() == (True, True)
    assert spending(ended_october, Filter()).tiles.average_months == 8  # one fewer than with October whole
    assert spending(ended_october, Filter(end=date(2026, 10, 31))).tiles.last_nearly_complete
    # Of one account's or one category's money much may still come, and a period that ends mid-month cuts it.
    assert october(accounts=frozenset({card})) == october(groups=frozenset({"Yeme & İçme"})) == (True, False)
    assert october(end=date(2026, 10, 20)) == (True, False)


def test_the_last_month_is_compared_with_up_to_three_whole_months_before_it_and_says_how_many(client, found):
    tiles = found["tiles"]
    assert (tiles["last_month"], tiles["last_partial"], tiles["last_base_months"]) == ("2026-11", True, 3)
    assert tiles["last_change"] is not None
    # Over July to October only August and September come before October: July, not whole, never counts.
    narrowed = cards(client, **{"from": "2026-07-01", "to": "2026-10-31"})["tiles"]
    assert narrowed["last_base_months"] == 2


def test_the_months_by_group_and_by_necessity_keep_their_fixed_colour_slots(found):
    groups = found["by_group"]
    assert groups["months"][0]["month"] == "2026-01" and len(groups["months"]) == 11
    assert all(len(m["values"]) == len(groups["slices"]) for m in groups["months"])
    assert {s["slot"] for s in groups["slices"]} <= set(range(9))
    levels = {s["key"]: s["slot"] for s in found["by_level"]["slices"]}
    assert levels == {"required": 1, "optional": 4, "unnecessary": 5}


def test_categories_and_merchants_lead_to_their_rows(found):
    first = found["categories"][0]
    # The period's days and the spending's kinds written out, so the Transactions screen keeps the rows counted here.
    period = {"from": "2026-01-01", "to": "2026-11-30", "kind": ["interest_fee", "purchase", "refund"]}
    assert first["category"] == "Kira" and first["link"]["query"] == {**period, "category": "Kira"}
    shares = sum(float(c["share"]) for c in found["categories"])
    assert 0.99 < shares < 1.01
    totals = [m["total"]["minor"] for m in found["merchants"]]
    assert totals == sorted(totals, reverse=True)
    assert found["merchants"][0]["link"]["query"] == {**period, "merchant": found["merchants"][0]["merchant"]}


def test_a_category_or_a_merchant_leads_to_the_rows_that_make_its_total_in_the_period_and_filters(client):
    for query in ({"from": "2026-08-01", "to": "2026-10-31"}, {"account": "teb-123456789", "necessity": "required"}):
        found = cards(client, **query)
        lines = [*found["categories"], *found["merchants"]]
        assert lines
        for line in lines:
            rows = client.get("/api/transactions", params=line["link"]["query"], headers=bearer()).json()
            assert rows["totals"]["spent"] == line["total"], line["link"]["query"]


def test_money_in_and_out_by_month_says_what_is_left(found):
    for m in found["flow"]:
        others = m["people"]["minor"] + m["debt"]["minor"] + m["saving"]["minor"]
        assert m["net"]["minor"] == m["income"]["minor"] - m["expense"]["minor"]
        assert m["left"]["minor"] == m["net"]["minor"] - others


def test_the_forecast_goes_three_months_ahead_from_the_last_six_complete_ones(found):
    forecast = found["forecast"]
    assert forecast["months"] == ["2026-12", "2027-01", "2027-02"]  # after November, which the data reaches
    assert forecast["base"] == ["2026-04", "2026-05", "2026-06", "2026-08", "2026-09", "2026-10"]
    rent = forecast["lines"][0]
    assert (rent["part"], rent["necessity"]) == ("regular", "required") and len(set(map(str, rent["amounts"]))) == 1
    assert forecast["totals"][0]["minor"] == sum(line["amounts"][0]["minor"] for line in forecast["lines"])
    left = forecast["income"]["minor"] - forecast["totals"][0]["minor"]
    left -= forecast["saving"]["minor"] + forecast["other"]["minor"]
    assert forecast["left"]["minor"] == left
    assert [m["month"] for m in forecast["actual"]["months"]][-1] == "2026-11"


def test_a_period_narrows_the_cards_but_never_the_forecast(client, found):
    march = cards(client, **{"from": "2026-03-01", "to": "2026-03-31"})
    assert march["period"]["start"] == march["period"]["end"] == "2026-03"
    assert [m["month"] for m in march["by_group"]["months"]] == ["2026-03"]
    assert march["forecast"] == found["forecast"]
    coffee = cards(client, category="Kafe & Kahve")
    assert {c["category"] for c in coffee["categories"]} == {"Kafe & Kahve"}
    assert [line["label"] for line in coffee["forecast"]["lines"] if line["part"] == "regular"] == ["Ornek Kahve"]


def test_other_kinds_than_spending_are_counted_only_when_asked_for(client):
    income = cards(client, kind="income")
    assert income["tiles"]["count"] == 9 and income["categories"][0]["category"] == "Diğer Gelirler"


def test_monthly_averages_go_over_the_whole_months_only_and_months_without_spending_count(client, found):
    rent = next(c for c in found["categories"] if c["category"] == "Kira")
    assert rent["average"]["minor"] == 1500000  # the nine whole months, not July's gap
    july_only = next(c for c in found["categories"] if c["category"] == "Uçak, Tren & Otobüs")
    assert july_only["total"]["minor"] > 0 and july_only["average"]["minor"] == 0  # spent only in the partial month
    once = cards(client, category="Elektronik")["tiles"]  # one purchase in ten months
    assert (once["average_months"], once["average"]["minor"]) == (9, round(once["total"]["minor"] / 9))
    assert found["tiles"]["income_months"] == 9  # July's income is known, but July is not whole
    assert [m["month"] for m in found["flow"] if m["partial"]] == ["2026-07"]


def test_a_period_of_days_counts_those_days_as_the_transactions_screen_does(client):
    days = {"from": "2026-03-15", "to": "2026-03-20"}
    narrowed = cards(client, **days)
    listed = client.get(
        "/api/transactions",
        params={**days, "kind": ["purchase", "refund", "interest_fee"]},
        headers={"Authorization": f"Bearer {TOKEN}"},
    ).json()["totals"]
    assert (narrowed["tiles"]["total"], narrowed["tiles"]["count"]) == (listed["spent"], listed["counted"])
    assert narrowed["by_group"]["months"][0]["partial"] and narrowed["tiles"]["average"] is None  # a cut month


def test_the_forecasts_regular_payments_follow_the_tag_and_certainty_filters_too(client, found):
    assert [line["label"] for line in found["forecast"]["lines"] if line["part"] == "regular"]
    for narrowing in ({"tag": "hicbir-satirda-olmayan"}, {"certainty": "excluded"}):
        assert cards(client, **narrowing)["forecast"] is None  # no row kept: nothing to forecast
    worded = cards(client, q="kahve")["forecast"]
    assert [line["label"] for line in worded["lines"] if line["part"] == "regular"] == ["Ornek Kahve"]


def test_a_split_regular_payment_is_forecast_as_its_parts_and_never_again_as_variable_spending(tmp_path):
    ws = Workspace.load(demo.build(tmp_path / "veri"))
    client = TestClient(create_app(Context(ws=ws, token=TOKEN, today=lambda: demo.AS_OF)), base_url=BASE)
    url = client.post("/api/login-links", headers={"Authorization": f"Bearer {TOKEN}"}).json()["url"]
    client.get(url, follow_redirects=False)
    before = cards(client)["forecast"]["lines"]
    rents = client.get("/api/transactions", params={"category": "Kira", "limit": 500}, headers=OWN_PAGE).json()["rows"]
    for rent in rents:  # rent and the building's dues, every month
        minor = rent["amount"]["minor"]
        parts = [{"minor": minor - 100000, "category": "Kira"}, {"minor": 100000, "category": "Market & Gıda"}]
        put = client.put(f"/api/transactions/{rent['fingerprint']}/annotation", json={"parts": parts}, headers=OWN_PAGE)
        assert put.status_code == 200
    after = cards(client)["forecast"]["lines"]
    rent = before[0]
    shares = [line for line in after if line["label"] == rent["label"]]
    assert [(line["part"], line["note"].split(" · ")[0]) for line in shares] == [
        ("regular", "Kira"),
        ("regular", "Market & Gıda"),
    ]
    assert [line["amounts"][0]["minor"] for line in shares] == [rent["amounts"][0]["minor"] - 100000, 100000]
    others = [line for line in after if line["label"] != rent["label"]]
    assert others == [line for line in before if line["label"] != rent["label"]]  # no part in the variable spending
    # Under a category, the regular payment counts for its parts in it.
    market = cards(client, category="Market & Gıda")["forecast"]["lines"]
    assert [(line["part"], line["amounts"][0]["minor"]) for line in market if line["label"] == rent["label"]] == [
        ("regular", 100000)
    ]
