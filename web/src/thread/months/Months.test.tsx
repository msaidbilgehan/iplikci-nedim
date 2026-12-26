import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import { monthEndDetail, MOVES_SUMMARY, row, server, sums, tl, TRANSACTIONS } from "../../test/server";
import Months from "./Months";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

const open = (path = "/ay-sonu") =>
  renderScreen(
    <Routes>
      <Route path="/ay-sonu" element={<Months />} />
      <Route path="/ay-sonu/:ay" element={<Months />} />
      <Route path="*" element={<p>başka sayfa</p>} />
    </Routes>,
    { path },
  );
const headline = (name: RegExp) => screen.findByRole("heading", { level: 1, name });
const month = (key: string, totals: Partial<ReturnType<typeof monthEndDetail>["month"]["totals"]>, own = {}) => {
  const found = monthEndDetail(key, own);
  return { ...found, month: { ...found.month, totals: { ...found.month.totals, ...totals } } };
};

describe("Aylar", () => {
  it("opens the newest month that has ended, with what is left of what came", async () => {
    open();
    expect(await headline(/^Ekim’de size 19\.672\sTL kaldı\.$/)).toBeVisible();
    expect(screen.getByText(/Gelenin %49’u\./)).toBeInTheDocument();
    expect(document.title).toMatch(/^Ekim/);
  });

  it("says how much more went than came", async () => {
    server.use(
      http.get("/api/month-end/:month", () =>
        HttpResponse.json(month("2026-09", { income: tl(1000000), left: tl(-1032799) })),
      ),
    );
    open("/ay-sonu/2026-09");
    expect(await headline(/^Eylül’de 10\.328\sTL fazla gitti\.$/)).toBeVisible();
    expect(screen.getByText("gerisi önceki aylardan", { exact: false })).toBeInTheDocument();
  });

  it("tells what went alone while no list says what came, and that the month still runs", async () => {
    open("/ay-sonu/2026-11");
    expect(await headline(/^Kasım’da 841\sTL gitti\.$/)).toBeVisible();
    expect(screen.getByText(/Ne geldiği, hesap dökümü gelince belli olur\. Ayın bitmesine 15 gün var\./)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ay bitmeden karşılaştırılmaz" })).toBeInTheDocument();
  });

  it("names each month in the strip with what was left, the chosen one marked", async () => {
    open("/ay-sonu/2026-09");
    const strip = await screen.findByRole("navigation", { name: "Aylar" });
    expect(await within(strip).findByRole("link", { name: /^Eyl: Eylül, kalan 19\.672\sTL$/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(strip).getAllByRole("link")).toHaveLength(12);
    expect(within(strip).getByRole("link", { name: /^Kas: Kasım, giden 841\sTL$/ })).toBeInTheDocument();
  });

  it("goes to another month from the strip and keeps the picture until it is read", async () => {
    const { location } = open("/ay-sonu/2026-09");
    await headline(/^Eylül’de/);
    let release = (): void => undefined;
    server.use(
      http.get("/api/month-end/2026-08", async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(monthEndDetail("2026-08"));
      }),
    );
    await userEvent.setup().click(screen.getByRole("link", { name: /^Ağu: Ağustos/ }));
    expect(location()).toBe("/ay-sonu/2026-08");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Eylül’de/);
    expect(screen.getByRole("link", { name: /^Ağu: Ağustos/ })).toHaveAttribute("aria-current", "page");
    release();
    expect(await headline(/^Ağustos’ta/)).toBeVisible();
  });

  it("reaches the years before, told by the movements", async () => {
    server.use(
      http.get("/api/transactions/summary", ({ request }) => {
        const isOld = new URL(request.url).searchParams.get("from") === "2025-01-01";
        return HttpResponse.json({
          ...MOVES_SUMMARY,
          first: "2025-03-02",
          ...(isOld
            ? {
                shown_from: "2025-01",
                shown_to: "2025-12",
                months: [{ month: "2025-11", sums: sums({ came: tl(900000), went: tl(400000) }) }],
              }
            : {}),
        });
      }),
    );
    const { location } = open();
    await userEvent.setup().click(await screen.findByRole("link", { name: "2025 yılının ayları" }));
    expect(location()).toBe("/ay-sonu/2025-11");
    expect(await screen.findByRole("link", { name: /^Kas: Kasım.*, kalan 5\.000\sTL$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Son on iki ay" })).toHaveAttribute("href", "/ay-sonu");
  });

  it("names what changed beside the usual month", async () => {
    open("/ay-sonu/2026-09");
    const changes = await screen.findByRole("region", { name: /Her zamankinden|her zamanki kadar/ });
    expect(changes).toHaveTextContent("“Her zamanki”, önceki 6 tam ayın ortasıdır.");
    expect(within(changes).getAllByRole("link")[0]).toHaveAttribute(
      "href",
      expect.stringContaining("/islemler?from=2026-09-01&to=2026-09-30&kind=purchase"),
    );
  });

  it("lists the largest payments, asked for by amount", async () => {
    const asked: URLSearchParams[] = [];
    server.use(
      http.get("/api/transactions", ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json({ ...TRANSACTIONS, rows: [row({ title: "Örnek Mobilya", amount: tl(650000) })] });
      }),
    );
    open("/ay-sonu/2026-09");
    const largest = await screen.findByRole("region", { name: "En büyükleri" });
    expect(await within(largest).findByRole("link", { name: /Örnek Mobilya/ })).toBeInTheDocument();
    expect(asked[0]?.get("sort")).toBe("amount");
    expect(asked[0]?.getAll("kind")).toContain("loan_principal");
  });

  it("offers what could be done beside the newest ended month alone", async () => {
    open();
    const steps = await screen.findByRole("region", { name: "Ne yapabilirsiniz" });
    const [first] = within(steps).getAllByRole("button");
    await userEvent.setup().click(first!);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(within(steps).getByRole("link", { name: "Uzun dönem" })).toHaveAttribute("href", "/degerlendirme");
  });

  it("says what a month's documents have yet to add, and offers to add one that is there", async () => {
    server.use(
      http.get("/api/month-end/:month", () => {
        const found = monthEndDetail("2026-10");
        return HttpResponse.json({ ...found, month: { ...found.month, nearly_complete: false } });
      }),
    );
    open();
    expect(await headline(/^Ekim’de şimdilik/)).toBeVisible();
    const papers = screen.getByRole("region", { name: "Ekim’in belgelerine eklenecekler var" });
    expect(papers).toHaveTextContent(/19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek/);
    expect(within(papers).getByRole("button", { name: "Belge ekle" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ekstrede görünmeyen 1 dekont" })).toHaveTextContent("Örnek Kitapçı");
  });

  it("opens a row the older page had open among the movements", async () => {
    const { location } = open("/ay-sonu/2026-10?satir=c4c4c4c4c4c4c4c4c4c4");
    await waitFor(() => expect(location()).toBe("/islemler?satir=c4c4c4c4c4c4c4c4c4c4"));
  });

  it("opens the newest ended month for an address that names no month, or one to come", async () => {
    open("/ay-sonu/2027-03");
    expect(await headline(/^Ekim’de/)).toBeVisible();
  });

  it("says so when a month has no document", async () => {
    server.use(
      http.get("/api/month-end/:month", ({ params }) =>
        HttpResponse.json({
          ...month(String(params.month), { expense: tl(0), income: null, left: null }),
          accounts: [],
          lines: [],
          count: 0,
        }),
      ),
    );
    open("/ay-sonu/2026-03");
    expect(await headline(/^Mart’ta belge yok\.$/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeInTheDocument();
  });

  it("hangs on a phone with each place on its row", async () => {
    stubWindow(390, 844);
    open("/ay-sonu/2026-09");
    await headline(/^Eylül’de/);
    expect(screen.getByRole("link", { name: /^(?:.* )?Kira/ })).toHaveAttribute("href", expect.stringContaining("Kira"));
    expect(screen.getByText(/Size kalan/)).toBeInTheDocument();
  });
});

