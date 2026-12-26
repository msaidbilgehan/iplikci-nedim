"""Adding documents by hand (F02, ADR-0007): uploads wait in vault/staging until their plan is confirmed; the inbox
folder is taken in without a plan once it is quiet."""

import os
import time
from datetime import date
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.api.routes import uploads as routes
from iplikci.app import background, uploads
from iplikci.domain.codes import SourceKind
from iplikci.fakes import garanti, vakifbank
from iplikci.ingest.inbox import InboxWatcher
from iplikci.storage import audit, documents, events

from conftest import FEBRUARY, add, put

TOKEN = "deneme-belirteci"
BASE = "http://127.0.0.1:8643"
OWN_PAGE = {"Origin": BASE, "X-Iplikci": "1"}


def client_on(ws, today: date) -> TestClient:
    client = TestClient(create_app(Context(ws=ws, token=TOKEN, today=lambda: today)), base_url=BASE)
    url = client.post("/api/login-links", headers={"Authorization": f"Bearer {TOKEN}"}).json()["url"]
    client.get(url, follow_redirects=False)
    return client


@pytest.fixture
def client(ws) -> TestClient:
    return client_on(ws, date(2026, 11, 3))


def upload(client: TestClient, name: str, data: bytes, batch: str = "") -> dict:
    response = client.post(
        "/api/uploads",
        params={"batch": batch} if batch else None,
        content=data,
        headers=OWN_PAGE | {"X-Filename": quote(name)},
    )
    assert response.status_code == 200, response.text
    return response.json()


def kept(ws) -> list[documents.DocumentRow]:
    with ws.db() as db:
        return documents.every(db)


def test_an_upload_waits_for_its_plan_and_goes_into_the_vault_on_confirmation(client, ws):
    first = upload(client, "Şubat Hesap Hareketleri.xls", FEBRUARY)
    assert first["status"] == "eklendi" and first["name"] == "Şubat Hesap Hareketleri.xls"
    assert kept(ws) == []  # nothing taken in before the plan is confirmed
    plan = client.post("/api/inbox/plan", json={"upload": first["batch"]}, headers=OWN_PAGE).json()
    assert plan["changes"] == 1 and plan["items"][0]["action"] == "processed"
    assert plan["items"][0]["document"]["kind"] == "hesap"
    done = client.post("/api/inbox/apply", json={"plan_id": plan["plan_id"]}, headers=OWN_PAGE).json()
    assert done["stored"] == 1
    [doc] = kept(ws)
    with ws.db() as db:
        assert documents.sources(db, doc.sha256)[0].kind is SourceKind.UPLOAD
    assert not (ws.layout.staging / uploads.UPLOADS / first["batch"]).exists()  # the staging copy left


def test_a_card_statement_that_is_there_already_says_which_one_the_card_waits_for(ws):
    add(ws, "ekstre.pdf", garanti.bonus_statement())  # cut on 5 October, the next on 4 November

    def plan(data: bytes, day: date) -> dict:
        client = client_on(ws, day)
        batch = upload(client, "ekstre.pdf", data)["batch"]
        return client.post("/api/inbox/plan", json={"upload": batch}, headers=OWN_PAGE).json()

    copy = plan(garanti.bonus_statement() + b"\n%", date(2026, 11, 4))
    assert [i["label"] for i in copy["items"]] == [
        "bu belge zaten var — bu dosyası da arşive alınacak, işlemleri bir kez sayılır"
    ]
    [told] = copy["awaited"]
    assert told.startswith(
        "Garanti Bonus •1234: Ekim ekstresi (05.10.2026 kesimli) geldi; 6–31 Ekim harcamaları 4 Kasım kesimli "
        "ekstreyle eklenecek; yeni ekstre kesimin ertesi günü çıkar (05.11.2026), o güne kadar yapacak bir şey yok"
    )
    same = plan(garanti.bonus_statement(), date(2026, 11, 5))
    assert "eklenecek; yeni ekstre çıktı; banka bu kartın" in same["awaited"][0]
    # A new statement, or an account's list, needs no such word.
    assert plan(garanti.bonus_statement(cut=date(2026, 9, 5)), date(2026, 11, 4))["awaited"] == []
    assert plan(FEBRUARY, date(2026, 11, 4))["awaited"] == []


def test_the_same_file_twice_in_a_batch_is_one_file(client):
    first = upload(client, "a.xls", FEBRUARY)
    again = upload(client, "b.xls", FEBRUARY, batch=first["batch"])
    assert (again["status"], again["name"]) == ("zaten-var", "a.xls")


def test_a_plan_counts_every_file_and_lists_what_would_be_kept_first(client, ws, monkeypatch):
    """A folder of years, most of it kept already: what is new must not hide behind the files the list ends with."""
    monkeypatch.setattr(routes, "_LISTED", 2)
    old = [garanti.bonus_statement(cut=date(2026, month, 5)) for month in (6, 7, 8)]
    for i, data in enumerate(old):
        add(ws, f"a{i}.pdf", data)
    batch = upload(client, "a0.pdf", old[0])["batch"]
    for name, data in [("a1.pdf", old[1]), ("a2.pdf", old[2]), ("z.xls", FEBRUARY)]:
        upload(client, name, data, batch)
    plan = client.post("/api/inbox/plan", json={"upload": batch}, headers=OWN_PAGE).json()
    assert plan["counts"] == {"processed": 1, "known": 3} and plan["changes"] == 4
    assert [(i["name"], i["action"]) for i in plan["items"]] == [("z.xls", "processed"), ("a0.pdf", "known")]


def test_a_file_that_is_no_document_is_refused_with_the_reason(client, ws):
    refused = upload(client, "notlar.txt", b"merhaba")
    assert refused["status"] == "reddedildi" and "belge değil" in refused["reason"]
    assert not any((ws.layout.staging / uploads.UPLOADS / refused["batch"]).iterdir())


def test_a_download_without_an_extension_is_taken_in_by_its_content(client):
    taken = upload(client, "Belge-2026-10-31", vakifbank.account_xlsx())
    assert (taken["status"], taken["name"]) == ("eklendi", "Belge-2026-10-31.xlsx")


def test_a_plan_is_applied_only_as_it_was_shown(client, ws):
    first = upload(client, "a.xls", FEBRUARY)
    plan = client.post("/api/inbox/plan", json={"upload": first["batch"]}, headers=OWN_PAGE).json()
    (ws.layout.staging / uploads.UPLOADS / first["batch"] / "a.xls").write_bytes(FEBRUARY + b" ")
    stale = client.post("/api/inbox/apply", json={"plan_id": plan["plan_id"]}, headers=OWN_PAGE)
    assert stale.status_code == 409 and stale.json()["code"] == "plan_stale"
    gone = client.post("/api/inbox/apply", json={"plan_id": "yok"}, headers=OWN_PAGE)
    assert gone.status_code == 404 and kept(ws) == []


def test_uploads_are_writes_of_the_services_own_pages(client):
    response = client.post("/api/uploads", content=FEBRUARY, headers={"X-Filename": "a.xls"})
    assert response.status_code == 403


def test_a_batch_name_must_be_one_the_service_gave(client):
    response = client.post("/api/uploads", params={"batch": "../../etc"}, content=FEBRUARY, headers=OWN_PAGE)
    assert response.status_code in (400, 422)


def test_the_inbox_can_be_planned_and_applied_through_the_api_too(client, ws):
    put(ws.inbox / "ekstre.xls", FEBRUARY)
    plan = client.post("/api/inbox/plan", json={}, headers=OWN_PAGE).json()
    assert plan["changes"] == 1 and plan["items"][0]["fromInbox"]
    assert client.post("/api/inbox/apply", json={"plan_id": plan["plan_id"]}, headers=OWN_PAGE).json()["stored"] == 1
    assert list(ws.inbox.iterdir()) == []


def test_the_service_takes_the_inbox_in_without_a_plan(ws):
    put(ws.inbox / "Banka" / "ekstre.xls", FEBRUARY)
    assert background.take_inbox(ws) == 1
    assert not (ws.inbox / "Banka").exists()
    with ws.db() as db:
        assert [e.kind for e in events.entries(db)][:2] == ["document.received", "document.processed"]


def test_the_inbox_watcher_waits_until_the_folder_is_quiet(tmp_path):
    now = [0.0]
    folder = tmp_path / "gelen"
    folder.mkdir()
    watcher = InboxWatcher(folder, lambda: None, quiet=20, clock=lambda: now[0])
    assert not watcher.look()  # empty
    put(folder / "a.pdf", b"%PDF-1.4")
    assert not watcher.look()  # just arrived
    now[0] += 10
    assert not watcher.look()  # quiet for 10 seconds only
    put(folder / "a.pdf", b"%PDF-1.4 still being written")
    now[0] += 15
    assert not watcher.look()  # it changed: the quiet time starts again
    now[0] += 21
    assert watcher.look()
    assert not watcher.look()  # told once for this state of the folder
    put(folder / ".yukleniyor-x", b"half")  # hidden files are not waiting documents
    now[0] += 30
    assert not watcher.look()


def test_upload_batches_nobody_applied_go_to_the_trash_after_a_day(client, ws, private_trash):
    first = upload(client, "a.xls", FEBRUARY)
    folder = ws.layout.staging / uploads.UPLOADS / first["batch"]
    old = time.time() - 2 * 24 * 3600
    os.utime(folder, (old, old))
    background.purge(ws)
    assert not folder.exists()
    with ws.db() as db:
        assert audit.targets(db, "upload.abandoned") == {""}
