import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Subscriptions } from "../../api/types";
import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import { CATEGORY_RULES, MOVES_SUMMARY, series, server, SUBSCRIPTIONS, tl } from "../../test/server";
import { Message } from "../parts/message";
import Regular from "./Regular";

const usual = (minor: number | null) =>
  server.use(
    http.get("/api/transactions/summary", () =>
      HttpResponse.json({
        ...MOVES_SUMMARY,
        main: "came",
        usual: minor === null ? null : { side: "came", amount: tl(minor), months: 6 },
      }),
    ),
  );
const holds = (own: Partial<Subscriptions>) =>
  server.use(http.get("/api/subscriptions", () => HttpResponse.json({ ...SUBSCRIPTIONS, ...own })));
const NONE = { series: [], income: [], installments: [], income_candidates: [] };

beforeEach(() => {
  stubWindow(1440, 900);
  usual(4_000_000);
});
afterEach(() => vi.unstubAllGlobals());

const open = (path = "/abonelikler") => ({
  user: userEvent.setup(),
  ...renderScreen(
    <>
      <Routes>
        <Route path="/abonelikler" element={<Regular />} />
        <Route path="*" element={<p>başka sayfa</p>} />
      </Routes>
      <Message />
    </>,
    { path },
  ),
});
const written = () => {
  const sent: unknown[] = [];
  server.use(
    http.put("/api/rules/categories", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ diff: "", changed: 0, examples: [], applied: true });
    }),
  );
  return sent;
};

describe("Düzenli", () => {
  it("says how much of every month is bound before it begins, and what part of a usual income that is", async () => {
    holds({ ...NONE, series: [series(), series({ id: "b", category: "Aidat", payee: "Örnek Site", amount: tl(100_000) })] });
    open();
    expect(await screen.findByRole("heading", { level: 1, name: /^Her ayın 16\.000\sTL’si baştan belli\.$/ })).toBeVisible();
    expect(await screen.findByText(/^Genelde ayda gelen 40\.000\sTL’nin %40’ı\. Gerisi ne aldığınıza bağlı\.$/)).toBeVisible();
    expect(screen.getByText("Belli olmayan")).toHaveTextContent(/24\.000\sTL$/);
  });

  it("says when more is bound than usually comes, and nothing of a share without an income", async () => {
    holds({ ...NONE, series: [series({ amount: tl(4_500_000) })] });
    const { unmount } = open();
    expect(await screen.findByText(/^Genelde ayda gelenden 5\.000\sTL fazla\.$/)).toBeVisible();
    unmount();
    usual(null);
    open();
    expect(await screen.findByText(/^Ne geldiği belli olunca/)).toBeVisible();
  });

  it("lists what comes back by kind, each on its day", async () => {
    open();
    const list = await screen.findByRole("region", { name: "Düzenli ödemeler" });
    const names = within(list).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(names.map((name) => name?.replace(/[\d.]+\sTL$/, ""))).toEqual([
      "Her ay ödenenler",
      "Taksitler",
      "Arada bir gelenler",
      "Her ay gelen",
    ]);
    const rent = within(list).getByRole("link", { name: /^Ev kirası/ });
    expect(rent.closest("li")).toHaveTextContent(/^ayın 3’ü/);
    expect(rent).toHaveAttribute("href", "/abonelikler?seri=fp-kira");
    expect(within(list).getByRole("link", { name: /^Örnek Sigorta/ })).toHaveTextContent("yılda bir");
  });

  it("puts first what was paid although it was said to have ended", async () => {
    open();
    const warned = (await screen.findByText("Bitti dediniz, yine çekildi")).parentElement!;
    expect(within(warned).getByRole("link", { name: "Örnek Video" })).toHaveAttribute("href", "/abonelikler?seri=fp-video");
    expect(warned).toHaveTextContent(/12 Ekim, 150\sTL/);
  });

  it("folds those that ended", async () => {
    const { user } = open();
    await user.click(await screen.findByText("Biten 2 ödeme"));
    expect(screen.getByRole("link", { name: /^Örnek Dergi son ödemesi 15 Ağustos$/ })).toBeVisible();
  });

  it("tells beside the list what the year's rises add to every month", async () => {
    open();
    expect(await screen.findByRole("heading", { name: /^Son bir yılın zamları her aya 1\.000\sTL ekledi$/ })).toBeVisible();
    expect(screen.getByText(/^14\.000\sTL idi, 15\.000\sTL oldu$/)).toBeVisible();
  });

  it("says what will be here while nothing comes back yet", async () => {
    holds(NONE);
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Henüz düzenli bir ödeme yok." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeVisible();
  });
});

describe("Düzenli: one payment", () => {
  it("opens beside the list with its rise, its payments and when the next one is", async () => {
    const next = series({ next_day: "2026-12-03" });
    holds({ ...NONE, series: [next] });
    const { user, location } = open();
    const list = await screen.findByRole("region", { name: "Düzenli ödemeler" });
    await user.click(within(list).getByRole("link", { name: /^Ev kirası/ }));
    expect(location()).toBe("/abonelikler?seri=fp-kira");
    const beside = screen.getByRole("complementary");
    expect(within(beside).getByRole("heading", { level: 2, name: "Ev kirası" })).toBeVisible();
    expect(within(beside).getByText(/^Sıradaki 3 Aralık Perşembe\./)).toHaveTextContent("Örnek Vadesiz TL hesabından ödeniyor.");
    expect(within(beside).getByRole("heading", { name: /^Temmuz’da %7 zamlandı, önce 14\.000\sTL idi$/ })).toBeVisible();
    expect(within(beside).getByRole("img", { name: /^Son 2 ödeme: 3 Ekim 15\.000\sTL, 3 Kasım 15\.000\sTL\.$/ })).toBeVisible();
    expect(within(beside).getByText(/^Son bir yılda 2 kez, toplam 30\.000\sTL\./)).toBeVisible();
  });

  it("is a page of its own on a phone", async () => {
    stubWindow(390, 800);
    open("/abonelikler?seri=fp-muzik");
    expect(await screen.findByRole("heading", { level: 1, name: "Örnek Müzik" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Düzenli" })).toHaveAttribute("href", "/abonelikler");
    expect(screen.getByRole("heading", { level: 2, name: "Tutarı hiç değişmedi" })).toBeVisible();
  });

  it("ends with the month of its last payment, and the word is taken back", async () => {
    const sent = written();
    const { user } = open("/abonelikler?seri=fp-muzik");
    expect(await screen.findByLabelText("Son ödemesi")).toHaveValue("2026-10");
    await user.click(screen.getByRole("button", { name: "Bunu bitirdim" }));
    expect(
      await screen.findByText(/^Örnek Müzik bitti sayıldı\. Ayda 100\sTL boşa çıktı\.$/, { selector: "section span" }),
    ).toBeVisible();
    expect(sent).toEqual([{ action: "ended", merchant: "Örnek Müzik", month: "2026-10" }]);
    await user.click(screen.getByRole("button", { name: "Geri al" }));
    // That one change alone, whatever was written since.
    await waitFor(() => expect(sent[1]).toMatchObject({ action: "take_back" }));
  });

  it("warns that a payee's every payment ends with it", async () => {
    holds({ ...NONE, series: [series(), series({ id: "iki", amount: tl(100_000) })] });
    open("/abonelikler?seri=iki");
    expect(await screen.findByText("Ev kirası için 2 düzenli ödeme var; hepsi bitmiş sayılır.")).toBeVisible();
  });

  it("is awaited again once the user says so", async () => {
    const sent = written();
    const { user } = open("/abonelikler?seri=fp-dergi");
    expect(await screen.findByText(/^Bitti dediniz\. Son ödemesi 15 Ağustos\.$/)).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Yeniden bekle" }));
    await waitFor(() => expect(sent).toEqual([{ action: "not_ended", merchant: "Örnek Dergi" }]));
  });

  it("says that it is no longer listed", async () => {
    open("/abonelikler?seri=yok");
    expect(await screen.findByText("Bu ödeme artık listede yok.")).toBeVisible();
  });
});

describe("Düzenli: an income that comes every month", () => {
  const candidate = {
    payee: "Yeni İşveren A.Ş.",
    account: series().account,
    month: "2026-10",
    parts: [tl(3_000_000), tl(1_000_000)],
    amount: tl(4_000_000),
    day: 5,
  };

  it("is added from its newest month, with its amount and day", async () => {
    holds({ ...NONE, series: [series()], income_candidates: [candidate] });
    const sent = written();
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Her ay gelen bir gelir ekle" }));
    const sheet = screen.getByRole("dialog", { name: "Her ay gelen bir gelir" });
    expect(within(sheet).getByText(/^Ekim’de gelenler: 30\.000,00\sTL \+ 10\.000,00\sTL\.$/)).toBeVisible();
    const amount = within(sheet).getByLabelText("Ayda ne kadar? (TL)");
    expect(amount).toHaveValue("40.000");
    await user.clear(amount);
    await user.click(within(sheet).getByRole("button", { name: "Kaydet" }));
    expect(within(sheet).getByText("Tutarı rakamla yazın, örneğin 40.000 ya da 1.250,50.")).toBeVisible();
    await user.type(amount, "42.000");
    await user.click(within(sheet).getByRole("button", { name: "Kaydet" }));
    await waitFor(() =>
      expect(sent).toEqual([
        { action: "income", merchant: "Yeni İşveren A.Ş.", amount: "42000.00", currency: "TRY", day: 5 },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("no longer counts as monthly once the user says so", async () => {
    const declared = series({ id: "maas", payee: "Yeni İşveren A.Ş.", kind: "income", declared: { amount: tl(4_000_000), day: 5 } });
    holds({ ...NONE, income: [declared] });
    const sent = written();
    const { user } = open("/abonelikler?seri=maas");
    expect(await screen.findByText(/^Her ay geldiğini siz söylediniz: 40\.000,00\sTL, ayın 5’i\.$/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Her ay gelmiyor" }));
    await waitFor(() => expect(sent).toEqual([{ action: "not_income", merchant: "Yeni İşveren A.Ş." }]));
  });
});
