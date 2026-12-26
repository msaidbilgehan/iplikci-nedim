// Hareketler on the service itself (F04, F25): several things searched at once, a movement opened beside the list, what
// it counts as changed for it alone, for its place or with others, and taken back. Each theme's project changes places
// of its own, so the two run side by side on the one demo data folder.

import { expect, type Page, test } from "@playwright/test";

import { loaded, violations } from "./page";

const PLACE: Record<string, string> = { "ip-acik": "Netflix", "ip-koyu": "Turkcell" };
const SETTLES = { timeout: 20_000 }; // the service analyses again after a change; the page asks again meanwhile

test("virgülle birkaç şey birden aranır, bulunamayan parça söylenir", async ({ page }) => {
  await page.goto("/islemler");
  await loaded(page);
  await page.getByRole("searchbox", { name: /Hareketlerde ara/ }).fill("spotify, turkcell, spotfy");
  await expect(page).toHaveURL(/q=spotify%2C\+turkcell%2C\+spotfy$/);
  const list = page.getByRole("region", { name: "Bulunan hareketler" });
  await expect(list).toContainText("“spotfy” bulunamadı.");
  await expect(list).toContainText("20 hareket");
  expect(await violations(page)).toEqual([]);
});

test("bir hareket listenin yanında açılır, yalnız o değişir ve geri alınır", async ({ page }, testInfo) => {
  const place = PLACE[testInfo.project.name] ?? "Netflix";
  await page.goto(`/islemler?q=${place}`);
  await loaded(page);
  const lines = page.getByRole("region", { name: "Bulunan hareketler" }).getByRole("link", { name: new RegExp(`^${place}`) });
  await lines.first().click();
  await expect(page).toHaveURL(/satir=/);
  const move = page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name: place }) });
  await loaded(page);
  expect(await violations(page)).toEqual([]);

  const was = await move.getByText("Ne sayılıyor").locator("..").innerText();
  await move.getByRole("button", { name: `Değiştir: ${place} ne sayılsın?` }).click();
  const menu = page.getByRole("dialog", { name: `${place} ne sayılsın?` });
  expect(await violations(page)).toEqual([]);
  await menu.getByRole("checkbox", { name: "Yalnız bu hareket" }).check();
  await menu.getByRole("button", { name: "Kitap & Kırtasiye" }).or(menu.getByRole("button").first()).first().click();
  const said = page.getByRole("region", { name: "Yapılan" });
  await expect(said).toContainText(/Yalnız bu hareket “.+” oldu\./);
  await expect(move.getByText("Ne sayılıyor").locator("..")).not.toHaveText(was, SETTLES);
  await said.getByRole("button", { name: "Geri al" }).click();
  await expect.poll(() => move.getByText("Ne sayılıyor").locator("..").innerText(), SETTLES).toBe(was);
});

const TAUGHT: Record<string, string> = { "ip-acik": "Yemeksepeti", "ip-koyu": "Shell" };
const CHOSEN: Record<string, string> = { "ip-acik": "A101", "ip-koyu": "BİM" };

/** Say what the movement open beside the list counts as, for its place or for it alone. */
async function count(page: Page, place: string, kind: string, isOnce = false): Promise<void> {
  await page.getByRole("button", { name: `Değiştir: ${place} ne sayılsın?` }).click();
  const menu = page.getByRole("dialog", { name: `${place} ne sayılsın?` });
  await menu.getByRole("checkbox", { name: "Yalnız bu hareket" }).setChecked(isOnce);
  await menu.getByRole("button", { name: kind, exact: true }).click();
}

const rules = async (page: Page): Promise<string> =>
  ((await (await page.request.get("/api/rules/categories")).json()) as { content: string }).content;

test("bir yer öğretilir; geri alınınca kuralı gider, hareketin kendi türü yerine gelir", async ({ page }, testInfo) => {
  test.slow(); // four changes, each with the analysis made again, and the other theme's beside them
  const place = TAUGHT[testInfo.project.name] ?? "Yemeksepeti";
  await page.goto(`/islemler?q=${place}`);
  await loaded(page);
  const lines = page.getByRole("region", { name: "Bulunan hareketler" }).getByRole("link", { name: new RegExp(`^${place}`) });
  const said = page.getByRole("region", { name: "Yapılan" });
  await lines.first().click();
  await count(page, place, "Eczane", true);
  await expect(lines.first()).toContainText("Eczane", SETTLES);
  const before = await lines.allInnerTexts();
  expect(await rules(page)).not.toContain(place.toLocaleUpperCase("tr"));

  await count(page, place, "Ev & Yaşam");
  await expect(said).toContainText(`${place} artık hep “Ev & Yaşam”.`, SETTLES);
  for (const line of await lines.all()) {
    await expect(line).toContainText("Ev & Yaşam", SETTLES);
  }
  expect(await rules(page)).toContain(place.toLocaleUpperCase("tr"));
  await said.getByRole("button", { name: "Geri al" }).click();
  await expect.poll(() => lines.allInnerTexts(), SETTLES).toEqual(before);
  expect(await rules(page)).not.toContain(place.toLocaleUpperCase("tr"));

  await page.getByRole("button", { name: `Değiştir: ${place} ne sayılsın?` }).click();
  await page.getByRole("button", { name: "Kurala geri dön" }).click();
  await expect(lines.first()).not.toContainText("Eczane", SETTLES);
});

test("birkaç hareket birden değişir, geri alınınca her biri kendi türüne döner", async ({ page }, testInfo) => {
  test.slow();
  const place = CHOSEN[testInfo.project.name] ?? "A101";
  await page.goto(`/islemler?q=${encodeURIComponent(place)}`);
  await loaded(page);
  const list = page.getByRole("region", { name: "Bulunan hareketler" });
  const lines = list.getByRole("link", { name: new RegExp(`^${place}`) });
  const said = page.getByRole("region", { name: "Yapılan" });
  await lines.first().click();
  await count(page, place, "Eczane", true);
  await expect(lines.first()).toContainText("Eczane", SETTLES);
  const before = await lines.allInnerTexts();

  await page.getByRole("button", { name: "Bu liste için daha fazlası" }).click();
  await page.getByRole("button", { name: "Birkaçını birden değiştir" }).click();
  await list.getByRole("checkbox").nth(0).check();
  await list.getByRole("checkbox").nth(1).check();
  const bar = page.getByRole("region", { name: "Seçilen hareketler" });
  await expect(bar).toContainText("2 hareket seçildi");
  expect(await violations(page)).toEqual([]);
  await bar.getByRole("button", { name: "Ne sayılsın?" }).click();
  await page.getByRole("dialog", { name: "Ne sayılsın?" }).getByRole("button", { name: "Ev & Yaşam", exact: true }).click();
  await expect(said).toContainText("2 hareket “Ev & Yaşam” oldu.", SETTLES);
  await expect(lines.nth(1)).toContainText("Ev & Yaşam", SETTLES);
  await said.getByRole("button", { name: "Geri al" }).click();
  await expect.poll(() => lines.allInnerTexts(), SETTLES).toEqual(before);

  await lines.first().click();
  await page.getByRole("button", { name: `Değiştir: ${place} ne sayılsın?` }).click();
  await page.getByRole("button", { name: "Kurala geri dön" }).click();
  await expect(lines.first()).not.toContainText("Eczane", SETTLES);
});
