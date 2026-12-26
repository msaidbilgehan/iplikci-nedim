// Every page of the thread opens on the demo data folder, finishes loading without an error, and passes axe, on a wide
// window and on a phone, where none scrolls sideways; in the light and the dark theme, a project each.

import { expect, test } from "@playwright/test";

import { loaded, overflow, violations } from "./page";

const PAGES: ReadonlyArray<readonly [name: string, path: string, heading: string | RegExp]> = [
  ["Bugün", "/", /TL/],
  ["Sizden beklenenler", "/yapilacaklar", "Sizden beklenenler"],
  ["Haberler", "/bildirimler", /haber/],
  ["olay kaydı", "/akis", "Programın gördüğü her şey"],
  ["Hareketler", "/islemler", /TL/],
  ["Hareketler, bir arama", "/islemler?q=spotify%2C+turkcell", /./],
  ["Takvim", "/takvim", "Takvim"],
  ["Aylar", "/ay-sonu", /./],
  ["Aylar, Ekim", "/ay-sonu/2026-10", /Ekim/],
  ["Uzun dönem", "/degerlendirme", "Uzun dönem"],
  ["Uzun dönem, gelir", "/degerlendirme?bolum=gelir-gider", "Uzun dönem"],
  ["Uzun dönem, gelecek", "/degerlendirme?bolum=gelecek", "Uzun dönem"],
  ["Hesaplar", "/hesaplar", /TL/],
  ["Hesaplar, biri", "/hesaplar/teb-123456789", /./],
  ["Hesaplar arası akış", "/hesaplar?bolum=akis", /./],
  ["Döviz", "/doviz", "Döviz"],
  ["Döviz, kurlar", "/doviz?bolum=kurlar", "Döviz"],
  ["Düzenli", "/abonelikler", /./],
  ["Belgeler", "/belgeler", /Belgeler/],
  ["Faturalar", "/faturalar", "Faturalar"],
  ["Ayarlar", "/ayarlar", "Ayarlar"],
  ["Ayarlar, bildirimler", "/ayarlar?acik=bildirim", "Ayarlar"],
  ["Ayarlar, uyarılar", "/ayarlar?acik=uyari", "Ayarlar"],
  ["Ayarlar, güncelleme", "/ayarlar?acik=surum", "Ayarlar"],
  ["Kurallar", "/kurallar", "Kurallar"],
  ["Programın durumu", "/sistem", "Programın durumu"],
  ["İlk kurulum", "/kurulum", "İlk kurulum"],
  ["Tarayıcı eklentisi", "/kurulum/eklenti", "Tarayıcı eklentisi"],
  ["Claude", "/kurulum/claude", "Claude bağlantısı"],
];
const WINDOWS = { bilgisayarda: { width: 1440, height: 900 }, telefonda: { width: 390, height: 844 } };

for (const [where, viewport] of Object.entries(WINDOWS)) {
  test.describe(where, () => {
    test.use({ viewport });
    for (const [name, path, heading] of PAGES) {
      test(`${name} açılır, yana taşmaz, erişilebilirlik denetiminden geçer`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
        await loaded(page);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        expect(await violations(page)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test("bilinmeyen bir adres sayfanın olmadığını söyler", async ({ page }) => {
  await page.goto("/boyle-bir-yer-yok");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/yok/);
});
