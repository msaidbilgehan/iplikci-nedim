// The first day on the service itself (F17): with nothing set up yet the interface opens on one thing to do, adding a
// document. A list of a bank account is added, and Bugün tells the money in hand from it and asks for the name, which
// is what the program knows the user's own accounts by. The file starts a service of its own on a new, empty data
// folder (../../ownService.ts), each theme's project its own; the document is the demo's, taken from its service.

import { rmSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { loginLink, type OwnService, startOwnService } from "../../ownService";
import { BASE_URL, STATE, STATE_DIR } from "../../service";
import { loaded, violations } from "./page";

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

test("ilk gün tek bir iş ister; belge eklenince ip gerilir ve ad sorulur", async ({ page, playwright }) => {
  const demo = await playwright.request.newContext({ baseURL: BASE_URL, storageState: STATE });
  const found = (await (await demo.get("/api/documents?kind=account_statement&q=TEB")).json()) as {
    items: { sha256: string; file: string }[];
  };
  const [list] = found.items;
  expect(list).toBeDefined();
  const buffer = await (await demo.get(`/api/documents/${list?.sha256}/download`)).body();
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
  await sheet.getByLabel("Dosya seç…").setInputFiles({ name: "Hesap Hareketleri.xls", mimeType: "", buffer });
  await expect(sheet.getByRole("heading", { name: "Bunlar eklenecek" })).toBeVisible(READ);
  await expect(sheet).toContainText("TEB");
  await sheet.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(sheet).toBeHidden(READ);

  await expect(page.getByRole("heading", { level: 1, name: /TL/ })).toBeVisible(READ);
  await loaded(page);
  await page.getByRole("button", { name: /^Adınızı bankalar nasıl yazıyor\?/ }).click();
  await page.getByLabel("Adınız ve soyadınız").fill("ÖRNEK KULLANICI");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByRole("region", { name: "Yapılan" })).toContainText("ÖRNEK KULLANICI kaydedildi.");
  await expect(page.getByRole("button", { name: /^Adınızı bankalar/ })).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
});
