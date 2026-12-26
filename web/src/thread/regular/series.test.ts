import { describe, expect, it } from "vitest";

import type { Accounts, Subscriptions } from "../../api/types";
import { accountItem, ACCOUNTS, series, SUBSCRIPTIONS, tl } from "../../test/server";
import { boundOf, fallsOf, monthOfBound, reachOf, risenOf, standingOf } from "./series";

const WORDS = {
  day: (date: number) => `ayın ${date}`,
  count: (payments: number) => `${payments} ödeme`,
  installments: "Taksitler",
};
const found = (own: Partial<Subscriptions>): Subscriptions => ({
  ...SUBSCRIPTIONS,
  series: [],
  income: [],
  installments: [],
  income_candidates: [],
  ...own,
});
const pension = series({ id: "bes", payee: "Örnek Emeklilik", kind: "investment", category: "BES", amount: tl(500000) });

describe("what a month is bound to", () => {
  it("sets apart what is paid every month, put aside, rare, coming in, paid though ended, and over", () => {
    const bound = boundOf({ ...SUBSCRIPTIONS, series: [...SUBSCRIPTIONS.series, pension] });
    expect(bound.monthly.map((one) => one.id)).toEqual(["fp-kira", "fp-muzik", "fp-video", "fp-elektrik"]); // by their days
    expect(bound.aside.map((one) => one.id)).toEqual(["bes"]);
    expect(bound.rare.map((one) => one.id)).toEqual(["fp-sigorta"]);
    expect(bound.income.map((one) => one.id)).toEqual(["fp-maas"]);
    expect(bound.again.map((one) => one.id)).toEqual(["fp-video"]);
    expect(bound.over.map((one) => one.id)).toEqual(["fp-dergi", "fp-su"]); // the newest first; an unlisted one never
  });

  it("adds up the payments, what is put aside and a month of the instalments, not what comes once a year", () => {
    const [first] = SUBSCRIPTIONS.installments;
    const bound = boundOf(found({ series: [series(), pension, series({ id: "y", period: "year" })], installments: first ? [first] : [] }));
    expect(monthOfBound(bound)).toBe(1_500_000 + 500_000 + (first?.amount.minor ?? 0));
  });

  it("falls by category, a payment alone in its category under its own name", () => {
    const films = ["Örnek Video", "Örnek Müzik"].map((payee, i) =>
      series({ id: `d${i}`, payee, category: "Dijital Abonelikler", amount: tl(10_000) }),
    );
    const falls = fallsOf(boundOf(found({ series: [series(), ...films, pension] })), WORDS);
    expect(falls.map(({ title, amount, note, aside }) => [title, amount, note, aside])).toEqual([
      ["Ev kirası", 1_500_000, "ayın 3", false],
      ["Dijital Abonelikler", 20_000, "2 ödeme", false],
      ["Örnek Emeklilik", 500_000, "ayın 3", true],
    ]);
    expect(falls[0]?.to).toBe("/abonelikler?seri=fp-kira");
  });
});

describe("an expected payment", () => {
  const accounts = (last: string): Accounts => {
    const item = accountItem();
    return {
      ...ACCOUNTS,
      groups: [
        {
          group: "current",
          assets: tl(0),
          debts: tl(0),
          total: tl(0),
          unvalued: 0,
          accounts: [{ ...item, freshness: item.freshness && { ...item.freshness, last } }],
        },
      ],
    };
  };

  it("is late only once its own account's documents reach its day", () => {
    const rent = series({ next_day: "2026-11-03" });
    expect(standingOf(rent, reachOf(accounts("2026-11-05")), "2026-11-15")).toBe("late");
    expect(standingOf(rent, reachOf(accounts("2026-10-31")), "2026-11-15")).toBe("unseen");
    expect(standingOf(rent, reachOf(undefined), "2026-11-15")).toBe("unseen");
  });

  it("is still to come on its day, and for one that ended there is none", () => {
    const reach = reachOf(accounts("2026-11-30"));
    expect(standingOf(series({ next_day: "2026-11-15" }), reach, "2026-11-15")).toBe("coming");
    expect(standingOf(series({ status: "ended", next_day: null }), reach, "2026-11-15")).toBe("coming");
  });
});

describe("what rose", () => {
  it("is what costs more than a year ago, the newest rise first", () => {
    const changed = (id: string, before: number, after: number, since: string) =>
      series({ id, price_change: { before: tl(before), after: tl(after), since } });
    const bound = boundOf(
      found({
        series: [
          changed("eski", 100, 200, "2025-10-01"),
          changed("yaz", 100, 150, "2026-06-01"),
          changed("güz", 100, 120, "2026-10-01"),
          changed("ucuz", 200, 100, "2026-09-01"),
        ],
      }),
    );
    expect(risenOf(bound, "2026-11-15").map(({ series: one }) => one.id)).toEqual(["güz", "yaz"]);
  });
});
