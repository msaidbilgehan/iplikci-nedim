// Bugün on the demo data folder: a purchase is tried on the thread before it is made, nothing of it is kept, and the
// places are reached with the keyboard alone.

import { expect, test } from "@playwright/test";

import { loaded, violations } from "./page";

test("bir şey almadan önce yetip yetmediğine bakılır", async ({ page }) => {
  await page.goto("/");
  await loaded(page);
  const headline = page.getByRole("heading", { level: 1 });
  const before = await headline.innerText();
  await page.getByRole("button", { name: "Bir şey alsam yeter mi?" }).click();
  const wish = page.getByRole("form", { name: "Bir şey alsam yeter mi?" });
  await wish.getByLabel("Kaç lira").fill("5.000");
  await expect(headline).toHaveText(/Bunu alırsanız/);
  expect(await violations(page)).toEqual([]);
  await wish.getByRole("button", { name: "Vazgeç" }).click();
  await expect(headline).toHaveText(before);
});

test("içeriğe klavyeyle geçilir ve yerler sırayla gelir", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await loaded(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "İçeriğe geç" })).toBeFocused();
  const names: string[] = [];
  await page.keyboard.press("Tab"); // Nedim, home
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    names.push(await page.evaluate(() => document.activeElement?.textContent ?? ""));
  }
  expect(names).toEqual(["Bugün", "Hareketler", "Aylar", "Hesaplar", "Düzenli", "Belgeler"]);
});
