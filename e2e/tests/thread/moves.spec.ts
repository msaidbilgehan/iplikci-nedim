// Hareketler on the service itself (F04, F25): several things searched at once, a movement opened beside the list, what
// it counts as changed for it alone and taken back. Each theme's project changes a place of its own, so the two run side
// by side on the one demo data folder.

import { expect, test } from "@playwright/test";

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
