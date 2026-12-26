// The two interfaces lead to each other (ADR-0027): Ayarlar goes back to the older one, whose own Settings come back;
// the browser remembers which, and the address stays.

import { expect, test } from "@playwright/test";

import { loaded } from "./page";

test("Ayarlar'dan eski arayüze dönülür, tarayıcı bunu hatırlar, oradan yenisine geri gelinir", async ({ page }) => {
  await page.goto("/ayarlar");
  await page.getByRole("button", { name: "Eski arayüze dön" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "classic");
  await expect(page.getByRole("heading", { level: 1, name: "Ayarlar" })).toBeVisible();
  await expect(page).toHaveURL(/\/ayarlar$/);
  await page.goto("/islemler");
  await expect(page.getByRole("heading", { level: 1, name: "İşlemler" })).toBeVisible();
  await page.goto("/ayarlar");
  await page.getByRole("button", { name: "Yeni arayüze geç" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "thread");
  await expect(page.getByRole("button", { name: "Eski arayüze dön" })).toBeVisible();
  await loaded(page);
});
