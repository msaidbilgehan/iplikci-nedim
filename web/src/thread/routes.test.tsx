// Every address of the older interface opens its subject here (ADR-0027): the links of notifications, Telegram, the
// browser extension and Claude, and people's bookmarks.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, type RouteObject, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppProviders } from "../components/AppProviders";
import { routes as classic } from "../routes";
import { stubWindow } from "../test/media";
import { ACCOUNT_LIST } from "../test/server";
import { routes } from "./routes";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

function open(address: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [address] });
  render(
    <QueryClientProvider client={client}>
      <AppProviders view="simple">
        <RouterProvider router={router} />
      </AppProviders>
    </QueryClientProvider>,
  );
  return () => `${router.state.location.pathname}${router.state.location.search}`;
}

const pathsOf = (tree: RouteObject[]): string[] =>
  tree.flatMap((route) => [...(route.path ? [route.path] : []), ...pathsOf(route.children ?? [])]);

describe("the addresses of the thread", () => {
  it("answer every address of the older interface", () => {
    expect(pathsOf(classic).filter((path) => !pathsOf(routes).includes(path))).toEqual([]);
  });

  it.each<[address: string, heading: string | RegExp]>([
    ["/", /kalıyor|yetmiyor|İpin ucunu/],
    ["/akis", "Programın gördüğü her şey"],
    ["/hesaplar", /./],
    ["/hesaplar/teb-try-1", /./],
    ["/islemler?kind=purchase&satir=a1a1a1a1a1a1a1a1a1a1", /./],
    ["/abonelikler?seri=fp-maas", /./],
    ["/takvim?gun=2026-11-20", "Takvim"],
    ["/degerlendirme?bolum=harcama", "Değerlendirme"],
    ["/doviz?bolum=kurlar", "Döviz"],
    ["/faturalar", "Faturalar"],
    ["/belgeler", /./],
    [`/belgeler/${ACCOUNT_LIST}?satir=3`, /./],
    ["/ay-sonu", /./],
    ["/ay-sonu/2026-10", /./],
    ["/kurallar?isyeri=Örnek%20Market", "Kurallar"],
    ["/yapilacaklar?tur=uncategorized", "Yapılacaklar"],
    ["/bildirimler", "2 yeni haber"],
    ["/bildirimler?bolum=kutu", "2 yeni haber"],
    ["/sistem", "Sistem"],
    ["/ayarlar", "Ayarlar"],
    ["/kurulum", "Kurulum sihirbazı"],
    ["/kurulum?adim=ozet", "Kurulum sihirbazı"],
    ["/kurulum/eklenti", "Tarayıcı eklentisi"],
    ["/kurulum/claude", "Claude bağlantısı"],
  ])("%s opens its page", async (address, heading) => {
    const where = open(address);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.queryByText("Böyle bir sayfa yok")).not.toBeInTheDocument();
    expect(decodeURI(where())).toBe(decodeURI(address));
  });

  it.each([
    ["/akis?bolum=su-an", "/hesaplar"],
    ["/akis?bolum=yaklasanlar", "/takvim"],
    ["/bildirimler?bolum=kanallar", "/ayarlar?acik=bildirim"],
    ["/bildirimler?bolum=kurallar", "/ayarlar?acik=uyari"],
    ["/bildirimler?bolum=gecmis", "/ayarlar?acik=gonderilen"],
    ["/sistem?acik=gonderen", "/ayarlar?acik=gonderen"],
  ])("%s is %s now", async (address, now) => {
    const where = open(address);
    await waitFor(() => expect(where()).toBe(now));
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("/belge-ekle opens the documents with the sheet that takes new ones", async () => {
    const where = open("/belge-ekle");
    expect(await screen.findByRole("dialog", { name: "Belge ekle" })).toBeInTheDocument();
    expect(where()).toBe("/belgeler");
    screen.getByRole("button", { name: "Kapat" }).click();
  });

  it("says so where there is no page", async () => {
    open("/yok");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/yok/i);
  });
});
