import { describe, expect, it } from "vitest";

import { firstDue, monthsLater, wishSteps } from "./wish";

const TERMS = { label: "Örnek Kart •1234", cut: "2026-12-12", grace: 10 };

describe("a wish", () => {
  it("from the account goes on its day", () => {
    expect(wishSteps({ amount: 650_000, day: "2026-12-26", parts: 0 }, TERMS)).toEqual([
      { day: "2026-12-26", amount: 650_000 },
    ]);
  });

  it("with a card is asked for after the next cut, split into its payments", () => {
    expect(firstDue(TERMS, "2026-12-12")).toBe("2026-12-22");
    expect(firstDue(TERMS, "2026-12-13")).toBe("2027-01-22");
    expect(wishSteps({ amount: 900_000, day: "2026-12-13", parts: 3 }, TERMS)).toEqual([
      { day: "2027-01-22", amount: 300_000 },
      { day: "2027-02-22", amount: 300_000 },
      { day: "2027-03-22", amount: 300_000 },
    ]);
  });

  it("is nothing without an amount", () => {
    expect(wishSteps(null, TERMS)).toEqual([]);
    expect(wishSteps({ amount: 0, day: "2026-12-26", parts: 0 }, TERMS)).toEqual([]);
  });

  it("falls on a shorter month's last day", () => {
    expect(monthsLater("2026-12-31", 2)).toBe("2027-02-28");
  });
});
