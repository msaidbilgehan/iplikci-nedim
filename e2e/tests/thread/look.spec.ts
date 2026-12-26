// The two interfaces lead to each other (ADR-0027): Ayarlar goes back to the older one, whose own Settings come back;
// the browser remembers which, and the address stays. A browser that has not chosen is told once that this one is new.

import { expect, test } from "@playwright/test";

import { loaded, overflow, violations } from "./page";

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

test("seçim yapmamış bir tarayıcıya arayüzün yenilendiği bir kez söylenir", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("iplikci.interface"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const strip = page.getByRole("region", { name: "Arayüz yenilendi." });
  await expect(strip).toBeVisible();
  await loaded(page);
  expect(await violations(page)).toEqual([]);
  expect(await overflow(page)).toBe(0);
  await strip.getByRole("link", { name: "Ayarlar’dan" }).click();
  await expect(page.getByRole("button", { name: "Eski arayüze dön" })).toBeInViewport();
  await strip.getByRole("button", { name: "Tamam" }).click();
  await expect(strip).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await loaded(page);
  await expect(strip).toHaveCount(0);
});
