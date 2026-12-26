// The first day on the service itself (F17): with nothing set up yet the interface opens on one thing to do, adding a
// document. A card's statement alone does not tell what is in hand, and Bugün says so; once a list of a bank account is
// added, it tells the money in hand from it and asks for the name, which is what the program knows the user's own
// accounts by. The file starts a service of its own on a new, empty data folder (../../ownService.ts), each theme's
// project its own; the documents are the demo's, taken from its service.

import { rmSync } from "node:fs";
import { join } from "node:path";

import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

import { loginLink, type OwnService, startOwnService } from "../../ownService";
import { BASE_URL, STATE, STATE_DIR } from "../../service";
import { loaded, overflow, violations } from "./page";

const STARTUP_MS = 90_000; // the first start makes the data folder, on a machine busy with the other tests
const READ = { timeout: 60_000 }; // a document is read in a process of its own, started for it

test.use({ storageState: { cookies: [], origins: [] } }); // not the demo's session: this service gives its own

let service: OwnService | undefined;
let base = "";
let home = "";

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(STARTUP_MS + 30_000);
  home = join(STATE_DIR, `ilk-gun-${testInfo.project.name}`);
  service = await startOwnService(home, join(STATE_DIR, `ilk-gun-${testInfo.project.name}.log`), STARTUP_MS);
  base = service.base;
});

test.afterAll(async () => {
  await service?.stop();
  rmSync(home, { recursive: true, force: true });
});

/** The newest of the demo's documents of a kind that the words find. */
async function taken(demo: APIRequestContext, query: string): Promise<Buffer> {
  const { items } = (await (await demo.get(`/api/documents?${query}`)).json()) as { items: { sha256: string }[] };
  expect(items.length).toBeGreaterThan(0);
  return (await demo.get(`/api/documents/${items[0]?.sha256}/download`)).body();
}

/** Choose a file in the sheet that is open, and add what it turns out to be. */
async function add(page: Page, name: string, buffer: Buffer, bank: string): Promise<void> {
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Dosya seç…").setInputFiles({ name, mimeType: "", buffer });
  await expect(sheet.getByRole("heading", { name: "Bunlar eklenecek" })).toBeVisible(READ);
  await expect(sheet).toContainText(bank);
  await sheet.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(sheet).toBeHidden(READ);
}

test("ilk gün tek bir iş ister; belge eklenince ip gerilir ve ad sorulur", async ({ page, playwright }) => {
  const demo = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STATE });
  const statement = await taken(demo, "kind=card_statement&q=Garanti");
  const list = await taken(demo, "kind=account_statement&q=TEB");
  await demo.dispose();

  await page.goto(await loginLink(base));
  await expect(page).toHaveURL(`${base}/`);
  await expect(page.getByRole("heading", { level: 1, name: "İpin ucunu verin, gerisini Nedim çeksin." })).toBeVisible();
  await loaded(page);
  expect(await violations(page)).toEqual([]);

  await page.getByRole("main").getByRole("button", { name: "Belge ekle" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Belge ekle" })).toBeFocused();
  expect(await violations(page)).toEqual([]);
  await add(page, "Ekstre.pdf", statement, "Garanti");
  await expect(page.getByRole("heading", { level: 1, name: "Elinizde ne kadar olduğu belgelerde yok." })).toBeVisible(READ);
  await loaded(page);
  expect(await violations(page)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("main").getByRole("button", { name: "Belge ekle" }).first().click();
  await add(page, "Hesap Hareketleri.xls", list, "TEB");
  await expect(page.getByRole("heading", { level: 1, name: /TL/ })).toBeVisible(READ);
  await loaded(page);
  await page.getByRole("button", { name: /^Adınızı bankalar nasıl yazıyor\?/ }).click();
  await page.getByLabel("Adınız ve soyadınız").fill("ÖRNEK KULLANICI");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByRole("region", { name: "Yapılan" })).toContainText("ÖRNEK KULLANICI kaydedildi.");
  await expect(page.getByRole("button", { name: /^Adınızı bankalar/ })).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
});
