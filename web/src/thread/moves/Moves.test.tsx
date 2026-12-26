import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { keys } from "../../api/queries";
import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import {
  INCOME,
  MOVES_SUMMARY,
  OPEN_OCTOBER,
  OWN_RULES,
  PURCHASE,
  row,
  RULE_CHANGE,
  server,
  sums,
  tl,
  TRANSACTIONS,
  transactionDetail,
} from "../../test/server";
import { Message } from "../parts/message";
import Moves from "./Moves";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

const open = (path = "/islemler") =>
  renderScreen(
    <main id="main" tabIndex={-1}>
      <Moves />
      <Message />
    </main>,
    { path },
  );
const list = () => screen.findByRole("region", { name: "Bulunan hareketler" });
const line = async (name: RegExp) => within(await list()).findByRole("link", { name });
const search = () => screen.getByRole("searchbox", { name: /Hareketlerde ara/ });

/** Every question the list and its summary asked, in order. */
function record() {
  const asked: URLSearchParams[] = [];
  const summed: URLSearchParams[] = [];
  server.use(
    http.get("/api/transactions", ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return HttpResponse.json({ ...TRANSACTIONS, next: null });
    }),
    http.get("/api/transactions/summary", ({ request }) => {
      summed.push(new URL(request.url).searchParams);
      return HttpResponse.json(MOVES_SUMMARY);
    }),
  );
  return { asked, summed };
}

describe("Hareketler", () => {
  it("opens with what came and went this month, and lists the movements by month", async () => {
    open();
    expect(await screen.findByRole("heading", { level: 1, name: /^Kasım’da 40\.000\sTL geldi, 2\.091\sTL gitti\.$/ })).toBeVisible();
    const found = await list();
    const november = await within(found).findByRole("region", { name: /Kasım 2026/ });
    expect(november).toHaveTextContent("2.091 TL gitti");
    expect(within(november).getByRole("link", { name: /Örnek Market/ })).toHaveAccessibleName(/haftalık alışveriş/);
    expect(within(november).getAllByRole("listitem")[2]).toHaveTextContent("ekstrede yok, sayılmıyor");
  });

  it("asks for money moved between the user's own accounts once", async () => {
    const { asked, summed } = record();
    open();
    await line(/Örnek Market/);
    expect(asked[0]?.get("once")).toBe("true");
    expect(summed[0]?.get("once")).toBe("true");
  });

  it("names money moved between the user's own accounts by the other one", async () => {
    const paid = row({
      fingerprint: "d1d1d1d1d1d1d1d1d1d1",
      title: "TEB Vadesiz TL 123456789",
      kind: "card_payment",
      category: "Kart Borcu Ödemeleri",
      other_account: { id: "teb-1111", label: "TEB Bonus •1111" },
    });
    server.use(http.get("/api/transactions", () => HttpResponse.json({ ...TRANSACTIONS, rows: [paid], next: null })));
    open();
    expect(await line(/^TEB Bonus •1111/)).toBeInTheDocument();
  });

  it("puts what is typed into the address and says how it was understood", async () => {
    server.use(
      http.get("/api/transactions", ({ request }) => {
        const q = new URL(request.url).searchParams.get("q");
        return HttpResponse.json({
          ...TRANSACTIONS,
          totals: { ...TRANSACTIONS.totals, count: q ? 12 : 93 },
          asked: q ? { said: "Ekim 2026 + “market”", literal: '"ekim" market', undated: "market" } : null,
        });
      }),
    );
    const { location } = open();
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.type(search(), "ekim market");
    await waitFor(() => expect(location()).toBe("/islemler?q=ekim+market"));
    expect(await screen.findByText("Ekim 2026 + “market”: 12 hareket")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yazıldığı gibi ara" }));
    expect(location()).toBe("/islemler?q=%22ekim%22+market");
    await user.click(screen.getByRole("button", { name: "Aramayı temizle" }));
    expect(location()).toBe("/islemler");
    expect(search()).toHaveValue("");
  });

  it("narrows to a month pressed in the picture, in place of the days the search named", async () => {
    server.use(
      http.get("/api/transactions", () =>
        HttpResponse.json({
          ...TRANSACTIONS,
          asked: { said: "Ekim 2026 + “market”", literal: '"ekim" market', undated: "market" },
        }),
      ),
    );
    const { location } = open("/islemler?q=ekim+market");
    const user = userEvent.setup();
    await line(/Örnek Market/);
    const september = screen.getByRole("button", { name: "Eyl: Eylül hareketleri" });
    await user.click(september);
    expect(location()).toBe("/islemler?q=market&from=2026-09-01&to=2026-09-30");
    expect(september).toHaveAttribute("aria-pressed", "true");
    // The chip takes the days off again.
    await user.click(screen.getByRole("button", { name: "Süzgeci kaldır: Dönem Eylül 2026" }));
    expect(location()).toBe("/islemler?q=market");
  });

  it("goes to the years before, and back", async () => {
    server.use(
      http.get("/api/transactions/summary", ({ request }) => {
        const isOld = new URL(request.url).searchParams.get("from") === "2025-01-01";
        return HttpResponse.json({
          ...MOVES_SUMMARY,
          first: "2023-04-02",
          ...(isOld ? { shown_from: "2025-01", shown_to: "2025-12" } : {}),
        });
      }),
    );
    const { location } = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "2025 yılına git" }));
    expect(location()).toBe("/islemler?from=2025-01-01&to=2025-12-31");
    expect(await screen.findByRole("button", { name: "2024 yılına git" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Son on iki aya dön" }));
    expect(location()).toBe("/islemler");
  });

  it("tells savings as what was put aside, whatever came with them", async () => {
    server.use(
      http.get("/api/transactions/summary", () =>
        HttpResponse.json({
          ...MOVES_SUMMARY,
          main: "aside",
          all: sums({ count: 4, came: tl(9000000), came_count: 1, aside: tl(1250000), aside_count: 4 }),
        }),
      ),
    );
    open("/islemler?q=kenara");
    expect(await screen.findByRole("heading", { level: 1, name: /^12\.500\sTL kenara kondu\.$/ })).toBeVisible();
  });

  it("draws only what came when that is what is searched", async () => {
    const day = { day: "2026-11-05", sums: sums({ count: 1, came: tl(4000000), came_count: 1, aside: tl(4000000) }) };
    server.use(
      http.get("/api/transactions/summary", () => HttpResponse.json({ ...MOVES_SUMMARY, main: "came", days: [day] })),
    );
    const { container } = open("/islemler?q=gelenler");
    await waitFor(() => expect(container.querySelector(".year .s-pass")?.getAttribute("d")).toMatch(/^M/));
    expect(container.querySelector(".year .s-stay")).toHaveAttribute("d", ""); // set aside too, but not asked for
  });

  it("shows where it went beside the list, a category a press away", async () => {
    const { location } = open();
    const user = userEvent.setup();
    const beside = await screen.findByRole("complementary", { name: "Bulunanların özeti" });
    await user.click(within(beside).getByRole("link", { name: "Kafe" }));
    expect(location()).toBe("/islemler?category=Kafe");
  });

  it("shows one place's months and the usual one", async () => {
    server.use(
      http.get("/api/transactions/summary", () =>
        HttpResponse.json({ ...MOVES_SUMMARY, where: MOVES_SUMMARY.where.slice(0, 1), places: [] }),
      ),
    );
    open("/islemler?merchant=%C3%96rnek+Market");
    const beside = await screen.findByRole("complementary", { name: "Bulunanların özeti" });
    expect(within(beside).getByRole("heading", { name: /^Ayda ortalama 4\.800\sTL$/ })).toBeInTheDocument();
    expect(beside).toHaveTextContent("Son 6 tam ayın ortalaması.");
  });

  it("asks for the page that holds the movement a link names, and goes on from there", async () => {
    const pages: Array<string | null> = [];
    server.use(
      http.get("/api/transactions", ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.has("merchant") || params.get("limit") === "12") {
          return HttpResponse.json(TRANSACTIONS);
        }
        pages.push(params.get("at") ?? params.get("offset"));
        return HttpResponse.json({ ...TRANSACTIONS, offset: params.has("at") ? 120 : 60, next: null });
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Daha yeniler" }));
    await waitFor(() => expect(pages).toEqual([PURCHASE.fingerprint, "60"]));
  });

  it("says what a month's documents have yet to add, with the way to the month", async () => {
    const october = row({ fingerprint: "0c0c0c0c0c0c0c0c0c0c", day: "2026-10-20", title: "Örnek Kitapçı" });
    server.use(
      http.get("/api/transactions", () =>
        HttpResponse.json({
          ...TRANSACTIONS,
          rows: [october],
          next: null,
          open: [{ ...OPEN_OCTOBER, accounts: OPEN_OCTOBER.accounts.slice(0, 1) }],
        }),
      ),
    );
    open();
    const month = await within(await list()).findByRole("region", { name: /Ekim 2026/ });
    expect(month).toHaveTextContent(/TEB Bonus •1111: .+ eklenecek\./);
    expect(within(month).getByRole("link", { name: "Ayın sayfası" })).toHaveAttribute("href", "/ay-sonu/2026-10");
  });

  it("offers every movement when none is found", async () => {
    server.use(
      http.get("/api/transactions", () =>
        HttpResponse.json({
          ...TRANSACTIONS,
          rows: [],
          next: null,
          totals: { ...TRANSACTIONS.totals, count: 0 },
        }),
      ),
      http.get("/api/transactions/summary", () =>
        HttpResponse.json({ ...MOVES_SUMMARY, main: null, all: sums(), days: [], months: [], where: [], places: [] }),
      ),
    );
    const { location } = open("/islemler?q=yokboyle");
    expect(await screen.findByRole("heading", { level: 1, name: "Aradığınız hareket yok." })).toBeInTheDocument();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Bütün hareketleri göster" }));
    expect(location()).toBe("/islemler");
  });

  it("puts the keyboard in the search box when the head's search button brought here", async () => {
    const { location } = open("/islemler?ara=1");
    await waitFor(() => expect(search()).toHaveFocus());
    expect(location()).toBe("/islemler");
  });

  it("opens the coming days when they are asked for", async () => {
    open();
    const ahead = await screen.findByRole("button", { name: /^Önümüzdeki 30 günde beklenen \d+ hareket$/ });
    await userEvent.setup().click(ahead);
    expect(ahead).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "60 günün takvimi" })).toHaveAttribute("href", "/takvim");
  });

  it("keeps a search by name and opens it again", async () => {
    const kept: unknown[] = [];
    server.use(
      http.get("/api/transactions/views", () => HttpResponse.json([{ name: "Büyükler", query: { min: ["2000"] } }])),
      http.put("/api/transactions/views", async ({ request }) => {
        kept.push(await request.json());
        return HttpResponse.json([]);
      }),
    );
    const { location } = open("/islemler?q=market");
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.click(await screen.findByRole("button", { name: "Bu aramayı sakla" }));
    const sheet = await screen.findByRole("dialog", { name: "Bu aramayı sakla" });
    await user.type(within(sheet).getByLabelText("Adı"), "Marketler");
    await user.click(within(sheet).getByRole("button", { name: "Sakla" }));
    await waitFor(() => expect(kept).toEqual([{ name: "Marketler", query: { q: ["market"] } }]));
    expect(await screen.findByText(/“Marketler” saklandı/, { selector: ".message span" })).toBeInTheDocument();
  });

  it("says that a name was taken, and gives the search kept under it back", async () => {
    const kept: unknown[] = [];
    const large = { name: "Büyükler", query: { min: ["2000"] } };
    server.use(
      http.get("/api/transactions/views", () => HttpResponse.json([large])),
      http.put("/api/transactions/views", async ({ request }) => {
        kept.push(await request.json());
        return HttpResponse.json([large]);
      }),
    );
    open("/islemler?q=market");
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.click(await screen.findByRole("button", { name: "Bu aramayı sakla" }));
    const sheet = await screen.findByRole("dialog", { name: "Bu aramayı sakla" });
    await user.type(within(sheet).getByLabelText("Adı"), "büyükler{Enter}");
    const said = await screen.findByText("“büyükler” artık bu aramayı açıyor.", { selector: ".message span" });
    expect(screen.getByRole("main")).toHaveFocus(); // the menu that opened the sheet is gone: the page has the focus
    await user.click(within(said.closest("section")!).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(kept[1]).toEqual(large));
  });

  it("asks the service nothing while a filter keeps no row, and says why the list is empty", async () => {
    const { asked, summed } = record();
    const { location } = open("/islemler?kind=");
    expect(await screen.findByText("Süzgeçlerin birinde hiçbir şey seçili değil.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Aradığınız hareket yok." })).toBeInTheDocument();
    expect([asked, summed]).toEqual([[], []]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Bütün hareketleri göster" }));
    expect(location()).toBe("/islemler");
    await line(/Örnek Market/);
  });

  it("changes several movements at once, and gives each what it had", async () => {
    const sent: unknown[] = [];
    const back: unknown[] = [];
    const was = [
      { fingerprint: PURCHASE.fingerprint, category: null, tags: ["ev"], updated_at: "2026-11-13T09:00:00+00:00" },
      { fingerprint: INCOME.fingerprint, category: null, tags: [], updated_at: "" },
    ];
    server.use(
      http.post("/api/transactions/bulk", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ changed: 2, skipped: [], was });
      }),
      http.post("/api/transactions/take-back", async ({ request }) => {
        back.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    open();
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.click(await screen.findByRole("button", { name: "Birkaçını birden değiştir" }));
    await user.click(screen.getByRole("checkbox", { name: /^Örnek Market, 12 Kas/ }));
    await user.click(screen.getByRole("checkbox", { name: /^Örnek İşveren/ }));
    expect(screen.getByRole("checkbox", { name: /^Örnek Kafe/ })).toBeDisabled(); // it counts nowhere
    const bar = screen.getByRole("region", { name: "Seçilen hareketler" });
    expect(bar).toHaveTextContent("2 hareket seçildi");
    await user.click(within(bar).getByRole("button", { name: "Etiket ekle" }));
    await user.type(await screen.findByLabelText("Etiket"), "tatil{Enter}");
    await waitFor(() =>
      expect(sent).toEqual([{ fingerprints: [PURCHASE.fingerprint, INCOME.fingerprint], tags: ["tatil"] }]),
    );
    const said = await screen.findByText("2 harekete “tatil” etiketi eklendi.", { selector: ".message span" });
    expect(screen.queryByRole("region", { name: "Seçilen hareketler" })).not.toBeInTheDocument();
    await user.click(within(said.closest("section")!).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(back).toEqual([{ rows: [was[0], { ...was[1], updated_at: null }] }]));
  });

  it("lets go of what was chosen when another search shows other rows", async () => {
    open();
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.click(await screen.findByRole("button", { name: "Birkaçını birden değiştir" }));
    await user.click(screen.getByRole("checkbox", { name: /^Örnek Market, 12 Kas/ }));
    const bar = screen.getByRole("region", { name: "Seçilen hareketler" });
    expect(bar).toHaveTextContent("1 hareket seçildi");
    // The same rows in another order are still the ones chosen.
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.click(await screen.findByRole("button", { name: "En büyükten başla" }));
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await screen.findByRole("button", { name: "En yeniden başla" });
    expect(bar).toHaveTextContent("1 hareket seçildi");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "geçen ay" }));
    await waitFor(() => expect(bar).toHaveTextContent("Değiştireceğiniz hareketleri seçin."));
  });

  it("removes a kept search once, however often it is pressed, and brings it back", async () => {
    let views = [{ name: "Büyükler", query: { min: ["2000"] } }];
    let asked = 0;
    server.use(
      http.get("/api/transactions/views", () => HttpResponse.json(views)),
      http.delete("/api/transactions/views/:name", async () => {
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 60));
        views = [];
        return HttpResponse.json(views);
      }),
    );
    open();
    const user = userEvent.setup();
    await line(/Örnek Market/);
    await user.click(screen.getByRole("button", { name: "Bu liste için daha fazlası" }));
    await user.dblClick(await screen.findByRole("button", { name: "Büyükler aramasını sil" }));
    const said = await screen.findByText("“Büyükler” silindi.", { selector: ".message span" });
    expect(within(said.closest("section")!).getByRole("button", { name: "Geri al" })).toBeVisible();
    expect(asked).toBe(1);
  });
});

describe("bir hareket", () => {
  const detail = async () => {
    const open_ = await screen.findByRole("heading", { level: 2, name: "Örnek Market" });
    return open_.closest("article")!;
  };

  it("opens beside the list and says what it counts as and why", async () => {
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const move = await detail();
    expect(move).toHaveTextContent("840,50 TL");
    expect(move).toHaveTextContent("12 Kasım Perşembe");
    expect(within(move).getByText("Market", { selector: "b" })).toBeInTheDocument();
    expect(await line(/Örnek Market/)).toHaveAttribute("aria-current", "true");
  });

  it("says why without the program's own patterns", async () => {
    server.use(
      http.get(`/api/transactions/${PURCHASE.fingerprint}`, () => {
        const found = transactionDetail();
        const why = { ...found.why, category: "rule", rule: "re:(?<![A-Z])ORNEK", layer: "shipped" };
        return HttpResponse.json({ ...found, why });
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    expect(await detail()).toHaveTextContent("Bir kural bu yeri tanıyor.");
  });

  it("teaches what a place counts as from now on, and takes it back", async () => {
    const written: unknown[] = [];
    server.use(
      http.get("/api/rules/categories", () => HttpResponse.json(OWN_RULES)),
      http.post("/api/rules/categories/preview", () =>
        HttpResponse.json({ ...RULE_CHANGE, changed: 1, examples: [] }),
      ),
      http.put("/api/rules/categories", async ({ request }) => {
        written.push(await request.json());
        return HttpResponse.json({ ...RULE_CHANGE, saved: true });
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    await user.click(within(await detail()).getByRole("button", { name: "Değiştir: Örnek Market ne sayılsın?" }));
    const menu = await screen.findByRole("dialog", { name: "Örnek Market ne sayılsın?" });
    const [first] = within(await within(menu).findByRole("group")).getAllByRole("button");
    const category = first!.textContent;
    await user.click(first!);
    await waitFor(() =>
      expect(written).toEqual([
        expect.objectContaining({ action: "merchant", category, merchant: "Örnek Market" }),
      ]),
    );
    const said = await screen.findByText(`Örnek Market artık hep “${category}”.`, { selector: ".message span" });
    await user.click(within(said.closest("section")!).getByRole("button", { name: "Geri al" }));
    await waitFor(() =>
      expect(written[1]).toEqual({ action: "take_back", content: RULE_CHANGE.content, before: RULE_CHANGE.before }),
    );
  });

  it("teaches the place of a movement that had a kind of its own, and gives that back when no rule can be found", async () => {
    const found = transactionDetail();
    const own = { note: "", tags: [], category: "Kafe", necessity: null, parts: [], updated_at: "2026-11-13T09:00:00+00:00" };
    const written: string[] = [];
    let changed = 1;
    server.use(
      http.get("/api/rules/categories", () => HttpResponse.json(OWN_RULES)),
      http.get(`/api/transactions/${PURCHASE.fingerprint}`, () => HttpResponse.json({ ...found, annotation: own })),
      http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
        written.push(`own:${((await request.json()) as { category: string }).category}`);
        return HttpResponse.json(own);
      }),
      http.post("/api/rules/categories/preview", () => HttpResponse.json({ ...RULE_CHANGE, changed, examples: [] })),
      http.put("/api/rules/categories", async ({ request }) => {
        written.push(`rule:${((await request.json()) as { only: boolean }).only}`);
        return HttpResponse.json({ ...RULE_CHANGE, saved: true });
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const choose = async (): Promise<void> => {
      await user.click(within(await detail()).getByRole("button", { name: "Değiştir: Örnek Market ne sayılsın?" }));
      const menu = await screen.findByRole("dialog", { name: "Örnek Market ne sayılsın?" });
      await user.click(within(await within(menu).findByRole("group")).getAllByRole("button")[0]!);
    };
    // Its own kind stands above any rule: it goes first, or the rule would seem to change nothing.
    await choose();
    await waitFor(() => expect(written).toEqual(["own:", "rule:true"]));
    written.length = 0;
    changed = 0;
    await choose();
    expect(await screen.findByText(/^Bankanın yazdığında bu yere özgü bir söz bulunamadı/, { selector: ".message span" }));
    expect(written).toEqual(["own:", "own:Kafe"]);
  });

  describe("with a kind of its own", () => {
    const RULE = "Market"; // what the place's rule says
    /** A service that keeps the movement's own kind and answers as its rules do. */
    function serve() {
      const found = transactionDetail();
      const state = { own: "Kafe", isBusy: false, taught: 0 };
      const busy = () => HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 });
      const annotation = () =>
        state.own ? { note: "", tags: [], category: state.own, necessity: null, parts: [], updated_at: "" } : null;
      server.use(
        http.get("/api/rules/categories", () => HttpResponse.json(OWN_RULES)),
        http.get(`/api/transactions/${PURCHASE.fingerprint}`, () =>
          HttpResponse.json({
            ...found,
            row: { ...found.row, category: state.own || RULE },
            annotation: annotation(),
          }),
        ),
        http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
          if (state.isBusy) {
            return busy();
          }
          state.own = ((await request.json()) as { category: string }).category;
          return HttpResponse.json(annotation());
        }),
        http.post("/api/rules/categories/preview", async ({ request }) => {
          const { category } = (await request.json()) as { category: string };
          return state.isBusy
            ? busy()
            : HttpResponse.json({ ...RULE_CHANGE, changed: category === RULE ? 0 : 3, examples: [] });
        }),
        http.put("/api/rules/categories", () => {
          state.taught += 1;
          return HttpResponse.json({ ...RULE_CHANGE, saved: true });
        }),
      );
      return state;
    }
    const choose = async (user: ReturnType<typeof userEvent.setup>, kind: string): Promise<void> => {
      await user.click(within(await detail()).getByRole("button", { name: "Değiştir: Örnek Market ne sayılsın?" }));
      const menu = await screen.findByRole("dialog", { name: "Örnek Market ne sayılsın?" });
      const kinds = await within(menu).findByRole("group");
      const button = within(kinds).queryByRole("button", { name: kind });
      if (button) {
        await user.click(button);
      } else {
        await user.selectOptions(within(kinds).getByRole("combobox"), kind);
      }
    };

    it("counts as its place does once that kind is chosen, without a rule written again", async () => {
      const state = serve();
      open(`/islemler?satir=${PURCHASE.fingerprint}`);
      const user = userEvent.setup();
      await choose(user, RULE);
      const said = await screen.findByText("Bu hareket yeniden kuralın dediği gibi sayılıyor.", { selector: ".message span" });
      expect(state).toMatchObject({ own: "", taught: 0 });
      await user.click(within(said.closest("section")!).getByRole("button", { name: "Geri al" }));
      await waitFor(() => expect(state.own).toBe("Kafe"));
    });

    it("does so however often the page asks for the movement again while the service is slow", async () => {
      const state = serve();
      let isSlow = false;
      let answer = (): void => undefined;
      const answered = new Promise<void>((resolve) => (answer = resolve));
      server.use(
        http.get(`/api/transactions/${PURCHASE.fingerprint}`, async () => {
          if (isSlow) {
            await answered;
          }
          return undefined; // as serve() tells it
        }),
      );
      const { client } = open(`/islemler?satir=${PURCHASE.fingerprint}`);
      await detail();
      isSlow = true;
      await choose(userEvent.setup(), RULE);
      await waitFor(() => expect(state.own).toBe(""));
      for (let again = 0; again < 3; again++) {
        void client.invalidateQueries({ queryKey: keys.allTransactions }); // as after every change, while it settles
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      answer();
      expect(
        await screen.findByText("Bu hareket yeniden kuralın dediği gibi sayılıyor.", { selector: ".message span" }),
      ).toBeVisible();
      expect(state).toMatchObject({ own: "", taught: 0 });
    });

    it("says so when that kind is lost half way: the service went busy between two requests", async () => {
      const state = serve();
      server.events.on("response:mocked", ({ request }) => {
        if (request.method === "PUT" && request.url.endsWith("/annotation")) {
          state.isBusy = true; // from here on a large folder is being read
        }
      });
      open(`/islemler?satir=${PURCHASE.fingerprint}`);
      await choose(userEvent.setup(), "Kira");
      expect(
        await screen.findByText(
          "Değiştirilemedi ve bu hareketin kendi türü (“Kafe”) de geri konamadı. Birazdan yeniden seçin.",
          { selector: ".message span" },
        ),
      ).toBeVisible();
      server.events.removeAllListeners();
    });
  });

  it("changes this movement alone when that is ticked", async () => {
    const sent: unknown[] = [];
    server.use(
      http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(null);
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    await user.click(within(await detail()).getByRole("button", { name: "Değiştir: Örnek Market ne sayılsın?" }));
    const menu = await screen.findByRole("dialog", { name: "Örnek Market ne sayılsın?" });
    await user.click(within(menu).getByRole("checkbox", { name: "Yalnız bu hareket" }));
    const [first] = within(await within(menu).findByRole("group")).getAllByRole("button");
    const category = first!.textContent;
    await user.click(first!);
    await waitFor(() => expect(sent).toEqual([{ category }]));
  });

  it("keeps a note", async () => {
    const sent: unknown[] = [];
    server.use(
      http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
        const change = (await request.json()) as Record<string, unknown>;
        sent.push(change);
        return HttpResponse.json({ ...change, tags: [], category: "", necessity: null, parts: [], updated_at: "" });
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const move = await detail();
    await user.click(within(move).getByRole("button", { name: "Değiştir: Not" }));
    const box = await within(move).findByLabelText("Not");
    await user.clear(box);
    await user.type(box, "kışlıklar");
    await user.click(within(move).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(sent).toEqual([{ note: "kışlıklar" }]));
    await waitFor(() => expect(within(move).getByRole("button", { name: "Değiştir: Not" })).toHaveFocus());
  });

  it("does not lose a note that cannot be kept", async () => {
    server.use(
      http.put("/api/transactions/:fingerprint/annotation", () =>
        HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 }),
      ),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const move = await detail();
    await user.click(within(move).getByRole("button", { name: "Değiştir: Not" }));
    const box = await within(move).findByLabelText("Not");
    await user.clear(box);
    await user.type(box, "uzun uzun yazılmış");
    await user.click(within(move).getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByText("Değiştirilemedi: Servis meşgul.", { selector: ".message span" })).toBeInTheDocument();
    expect(within(move).getByLabelText("Not")).toHaveValue("uzun uzun yazılmış");
  });

  it("keeps the tags being written while something else of the movement is saved", async () => {
    const found = transactionDetail();
    let annotation = { ...found.annotation!, tags: ["ev"] };
    server.use(
      http.get(`/api/transactions/${PURCHASE.fingerprint}`, () => HttpResponse.json({ ...found, annotation })),
      http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
        annotation = { ...annotation, ...((await request.json()) as object) };
        return HttpResponse.json(annotation);
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const move = await detail();
    await user.click(within(move).getByText("Daha fazlası"));
    const box = within(move).getByLabelText("Etiketler, aralarında virgülle");
    await user.type(box, ", tatil");
    await user.selectOptions(within(move).getByLabelText("Ne kadar gerekliydi"), "unnecessary");
    await screen.findByText("Gerekliliği değişti.", { selector: ".message span" });
    expect(box).toHaveValue("ev, tatil");
  });

  it("shows the tags as they are once a change to them is taken back", async () => {
    let tags = ["ev"];
    const found = transactionDetail();
    const annotation = () => ({ ...found.annotation!, tags });
    server.use(
      http.get(`/api/transactions/${PURCHASE.fingerprint}`, () => HttpResponse.json({ ...found, annotation: annotation() })),
      http.put("/api/transactions/:fingerprint/annotation", async ({ request }) => {
        tags = ((await request.json()) as { tags: string[] }).tags;
        return HttpResponse.json(annotation());
      }),
    );
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const move = await detail();
    await user.click(within(move).getByText("Daha fazlası"));
    const box = within(move).getByLabelText("Etiketler, aralarında virgülle");
    await user.type(box, ", tatil{Enter}");
    const said = await screen.findByText("Etiketler kaydedildi.", { selector: ".message span" });
    expect(box).toHaveValue("ev, tatil");
    await user.click(within(said.closest("section")!).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(box).toHaveValue("ev"));
  });

  it("is a page of its own on a phone, with the way back to the list", async () => {
    stubWindow(390, 844);
    const { location } = open(`/islemler?q=market&satir=${PURCHASE.fingerprint}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Örnek Market" })).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("link", { name: "Hareketler" }));
    expect(location()).toBe("/islemler?q=market");
  });

  it("says it when no document has the movement any more", async () => {
    server.use(
      http.get("/api/transactions/99999999999999999999", () =>
        HttpResponse.json({ detail: "yok", code: "not_found" }, { status: 404 }),
      ),
    );
    open("/islemler?satir=99999999999999999999");
    expect(await screen.findByText(/Böyle bir hareket yok/)).toBeInTheDocument();
  });

  it("folds the bank's own words, the tags and the splitting", async () => {
    open(`/islemler?satir=${PURCHASE.fingerprint}`);
    const user = userEvent.setup();
    const move = await detail();
    await user.click(within(move).getByText("Daha fazlası"));
    expect(within(move).getByText("ORNEK MARKET KADIKOY")).toBeVisible();
    expect(within(move).getByLabelText("Etiketler, aralarında virgülle")).toHaveValue("ev");
  });
});

