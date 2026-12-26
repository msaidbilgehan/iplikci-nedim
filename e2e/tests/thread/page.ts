// What every test of the thread waits for and checks.

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Everything asked for has come, or did not come at all. The event stream stays open, so "network idle" never comes. */
export async function loaded(page: Page): Promise<void> {
  await expect(page.getByRole("status").filter({ hasText: "Yükleniyor…" })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText("Yüklenemedi")).toHaveCount(0);
  await expect(page.getByText("Oturum kapandı")).toHaveCount(0);
}

/** What axe finds, each rule with its first places and why, so that a failure in CI says what to put right. */
export async function violations(page: Page): Promise<string[]> {
  const { violations: found } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return found.flatMap((rule) =>
    rule.nodes.slice(0, 4).map((node) => `${rule.id}: ${node.target.join(" ")}: ${(node.failureSummary ?? "").slice(0, 300)}`),
  );
}

/** How many pixels the page is wider than its window. */
export const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
