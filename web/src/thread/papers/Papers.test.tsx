import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import {
  ACCOUNT_LIST,
  ACCOUNTS,
  COVERAGE,
  FIRST_PAGE,
  LIST_DETAIL,
  LOCKED,
  server,
  systemStatus,
  tl,
} from "../../test/server";
import { AddSheet } from "../frame/AddSheet";
import { Message } from "../parts/message";
import Paper from "./Paper";
import Papers from "./Papers";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

const open = (path = "/belgeler") => ({
  user: userEvent.setup(),
  ...renderScreen(
    <>
      <Routes>
        <Route path="/belgeler" element={<Papers />} />
        <Route path="/belgeler/:id" element={<Paper />} />
        <Route path="*" element={<p>başka sayfa</p>} />
      </Routes>
      <AddSheet />
      <Message />
    </>,
    { path },
  ),
});
const headline = () => screen.findByRole("heading", { level: 1 });
const covers = (cash: { start: string; end: string }[]) =>
  server.use(
    http.get("/api/accounts/coverage", () =>
      HttpResponse.json({
        ...COVERAGE,
        accounts: COVERAGE.accounts.map((one, i) => (i === 0 ? { ...one, stretches: cash } : one)),
      }),
    ),
  );
const mail = (own: Partial<ReturnType<typeof systemStatus>["mail"]>) => {
  const status = systemStatus();
  server.use(http.get("/api/system", () => HttpResponse.json({ ...status, mail: { ...status.mail, ...own } })));
};
const asked = () => {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get("/api/documents", ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json({ ...FIRST_PAGE, next: "" });
    }),
  );
  return queries;
};

describe("Belgeler: whether they are all here", () => {
  it("says which days of which account are missing", async () => {
    open();
    expect(await headline()).toHaveTextContent("Belgeler yerinde, Örnek Vadesiz TL’nin 15–31 Temmuz günleri dışında.");
  });

  it("calls a whole missing month by its name, and says when nothing is missing", async () => {
    covers([
      { start: "2026-01-01", end: "2026-06-30" },
      { start: "2026-08-01", end: "2026-10-31" },
    ]);
    const { unmount } = open();
    expect(await headline()).toHaveTextContent("Belgeler yerinde, Örnek Vadesiz TL’nin Temmuz ayı dışında.");
    unmount();
    covers([{ start: "2026-01-01", end: "2026-10-31" }]);
    open();
    expect(await headline()).toHaveTextContent("Belgelerin hepsi yerinde.");
  });

  it("opens adding documents from the tear itself", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    const { user } = open();
    await user.click(
      await screen.findByRole("button", { name: "Örnek Vadesiz TL, 15–31 Temmuz: belgesi yok. Belge ekle" }),
    );
    const sheet = screen.getByRole("dialog", { name: "Belge ekle" });
    expect(sheet).toBeVisible();
    await user.click(within(sheet).getByRole("button", { name: "Kapat" }));
    vi.restoreAllMocks();
  });

  it("says how they come by themselves, or what stands in the way", async () => {
    const { unmount } = open();
    expect(await screen.findByText(/^Banka iletileri e-postanızdan kendiliğinden geliyor, son bakış 1 Kasım’da\./)).toBeVisible();
    unmount();
    mail({ configured: false });
    const second = open();
    expect(await screen.findByRole("link", { name: "Bağlayın" })).toHaveAttribute("href", "/ayarlar?acik=eposta");
    second.unmount();
    mail({ stopped: true });
    open();
    expect(await screen.findByText(/^E-postanıza bakılamıyor\./)).toBeVisible();
    expect(screen.getByRole("link", { name: "Düzeltin" })).toBeVisible();
  });

  it("says what comes next, and who sends it", async () => {
    const [cards, ...rest] = ACCOUNTS.groups;
    const card = cards!.accounts[0]!;
    const cash = ACCOUNTS.groups[1]!.accounts[0]!;
    const freshness = { ...cash.freshness!, expected: "2026-11-28", unmailed: true };
    server.use(
      http.get("/api/accounts", () =>
        HttpResponse.json({ ...ACCOUNTS, groups: [{ ...cards, accounts: [{ ...card, freshness }] }, ...rest] }),
      ),
    );
    open();
    const next = await screen.findByRole("complementary", { name: "Sırada" });
    expect(within(next).getByRole("link", { name: "Örnek Kart •1234 çıkınca indirip gönderin" })).toBeVisible();
    expect(within(next).getByText("28 Kas")).toBeVisible();
  });
});

describe("Belgeler: what came", () => {
  it("lists statements and lists first, receipts and messages, and what was not read on demand", async () => {
    const queries = asked();
    const { user, location } = open();
    expect(await screen.findByRole("link", { name: /^TEB Hesap Dökümü Şubat 2026/ })).toHaveAttribute(
      "href",
      `/belgeler/${ACCOUNT_LIST}`,
    );
    expect(queries[0]?.getAll("kind")).toEqual(["card_statement", "account_statement", "invoice"]);
    await user.click(screen.getByRole("radio", { name: "Dekont ve bildirimler" }));
    await waitFor(() => expect(queries.at(-1)?.getAll("kind")).toEqual(["receipt", "notice"]));
    await user.click(screen.getByRole("radio", { name: "Okunmayanlar" }));
    await waitFor(() => expect(queries.at(-1)?.getAll("status")).toEqual(["unprocessed", "unreadable"]));
    expect(location()).toBe("/belgeler?status=unprocessed&status=unreadable");
    expect(await screen.findByText("Asılları saklanır, hiçbir toplama girmezler.")).toBeVisible();
    expect(screen.getByRole("link", { name: /^sifreli PDF şifreli$/ })).toBeVisible();
  });

  it("searches them by their words", async () => {
    const queries = asked();
    const { user, location } = open();
    await user.type(await screen.findByRole("searchbox", { name: "Belgelerde ara" }), "ekstre");
    await waitFor(() => expect(queries.at(-1)?.get("q")).toBe("ekstre"));
    expect(location()).toBe("/belgeler?q=ekstre");
  });

  it("shows what a link narrowed it to and takes it off", async () => {
    const queries = asked();
    const { user } = open(`/belgeler?account=${ACCOUNTS.groups[1]!.accounts[0]!.account.id}`);
    await user.click(await screen.findByRole("button", { name: "Hesap: Örnek Vadesiz TL süzgecini kaldır" }));
    await waitFor(() => expect(queries.at(-1)?.has("account")).toBe(false));
  });

  it("goes further back page by page", async () => {
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Daha eskiler" }));
    expect(await screen.findByRole("link", { name: /^TEB Hesap Dökümü Ocak 2026/ })).toBeVisible();
  });
});

describe("Belgeler: one document", () => {
  it("says what it covers, how it came and that its rows add up", async () => {
    const check = {
      account: "Örnek Vadesiz TL",
      start: "2026-02-01",
      cut: "2026-02-28",
      printed: tl(120000),
      counted: tl(120000),
      verified: true,
      balance_checks: null,
      rows: 2,
    };
    server.use(http.get("/api/documents/:id", () => HttpResponse.json({ ...LIST_DETAIL, checks: [check] })));
    const { unmount } = open(`/belgeler/${ACCOUNT_LIST}`);
    expect(await headline()).toHaveTextContent("TEB Hesap Dökümü Şubat 2026");
    expect(screen.getByText(/^1–28 Şubat\. \d+ hareket\. Siz eklediniz, 1 Kasım\.$/)).toBeVisible();
    expect(screen.getByText(/^Satırların toplamı belgenin yazdığıyla tutuyor: 1\.200,00\sTL$/)).toBeVisible();
    unmount();
    server.use(
      http.get("/api/documents/:id", () =>
        HttpResponse.json({ ...LIST_DETAIL, checks: [{ ...check, counted: tl(110000), verified: false }] }),
      ),
    );
    open(`/belgeler/${ACCOUNT_LIST}`);
    expect(
      await screen.findByText(/^Satırların toplamı 1\.100,00\sTL, belge 1\.200,00\sTL yazıyor\. Bu belge doğrulanamadı\.$/),
    ).toBeVisible();
  });

  it("marks a chosen row in the document and leads to its movement", async () => {
    const { user, location } = open(`/belgeler/${ACCOUNT_LIST}`);
    const rows = within(await screen.findByRole("region", { name: "Okunan satırlar" })).getAllByRole("link");
    await user.click(rows[0]!);
    const chosen = LIST_DETAIL.rows[0]!.fingerprint;
    expect(location()).toBe(`/belgeler/${ACCOUNT_LIST}?satir=${chosen}`);
    expect(screen.getByRole("link", { name: "Hareketi aç" })).toHaveAttribute("href", `/islemler?satir=${chosen}`);
    await user.click(screen.getByRole("link", { current: true }));
    expect(location()).toBe(`/belgeler/${ACCOUNT_LIST}`);
  });

  it("says why one was not read, and that its original is kept", async () => {
    open(`/belgeler/${LOCKED}`);
    expect(await screen.findByText("Bu belge okunamadı")).toBeVisible();
    expect(screen.getByText("PDF şifreli")).toBeVisible();
    expect(screen.getByText("Aslı saklanır, hiçbir toplama girmez.")).toBeVisible();
  });

  it("goes to the Trash only once it is said, then the list says so", async () => {
    let removed = "";
    server.use(
      http.post("/api/documents/:id/remove", ({ params }) => {
        removed = String(params["id"]);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, location } = open(`/belgeler/${ACCOUNT_LIST}`);
    await user.click(await screen.findByRole("button", { name: "TEB Hesap Dökümü Şubat 2026 için" }));
    await user.click(screen.getByRole("button", { name: "Çöpe taşı" }));
    const sheet = screen.getByRole("dialog", { name: "Çöpe taşınsın mı?" });
    expect(removed).toBe("");
    await user.click(within(sheet).getByRole("button", { name: "Çöpe taşı" }));
    await waitFor(() => expect(location()).toBe("/belgeler"));
    expect(removed).toBe(ACCOUNT_LIST);
    expect(
      await screen.findByText("TEB Hesap Dökümü Şubat 2026 çöpe taşındı.", { selector: "section span" }),
    ).toBeVisible();
  });

  it("says that there is no such document", async () => {
    server.use(
      http.get("/api/documents/:id", () => HttpResponse.json({ code: "not_found", title: "Yok" }, { status: 404 })),
    );
    open("/belgeler/yok");
    expect(await screen.findByText("Böyle bir belge yok.")).toBeVisible();
  });
});
