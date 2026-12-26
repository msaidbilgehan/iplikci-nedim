import { describe, expect, it } from "vitest";

import type { AccountItem, Accounts } from "../../api/types";
import { accountItem, ACCOUNTS, tl } from "../../test/server";
import { idleOf, sideOf, sidesOf } from "./sides";

const account = (id: string, minor: number, own: Partial<AccountItem> = {}): AccountItem =>
  accountItem({ account: { id, label: id }, balance: tl(minor), value: tl(minor), ...own });
const found = (...accounts: AccountItem[]): Accounts => ({
  ...ACCOUNTS,
  groups: [{ group: "current", assets: tl(0), debts: tl(0), total: tl(0), unvalued: 0, accounts }],
});

describe("an account's side", () => {
  it("is every day's for a current account, and put aside for a deposit, currency, gold and investments", () => {
    expect(sideOf(account("a", 100))).toBe("daily");
    for (const group of ["deposit", "fx", "gold", "brokerage"] as const) {
      expect(sideOf(account("b", 100, { group }))).toBe("aside");
    }
  });

  it("is a card's and a loan's own, and an overdraft's while it is below zero", () => {
    expect(sideOf(account("kart", 0, { group: "cards" }))).toBe("credit");
    expect(sideOf(account("kredi", -500, { group: "loan" }))).toBe("credit");
    expect(sideOf(account("ek", 500, { group: "overdraft" }))).toBe("daily");
    expect(sideOf(account("ek", -500, { group: "overdraft" }))).toBe("credit");
  });
});

describe("the sides", () => {
  it("have what they add up to, what is owed and what a card owes the user apart", () => {
    const sides = sidesOf(
      found(
        account("a", 50_000),
        account("b", 70_000),
        account("k", -30_000, { group: "cards" }),
        account("l", 20_000, { group: "cards" }),
      ),
    );
    expect(sides.map(({ side, sum }) => [side, sum.has, sum.owes])).toEqual([
      ["daily", 120_000, 0],
      ["credit", 20_000, 30_000],
    ]);
    expect(sides[0]?.items.map((item) => item.account.id)).toEqual(["b", "a"]); // the largest first
  });

  it("list an account without a known balance last", () => {
    const [daily] = sidesOf(found(account("bilinmez", 0, { balance: null, value: null }), account("a", 50_000)));
    expect(daily?.items.map((item) => item.account.id)).toEqual(["a", "bilinmez"]);
  });
});

describe("accounts with next to nothing on them", () => {
  const large = account("dolu", 5_000_000);

  it("are gathered beside one that matters", () => {
    expect(idleOf([large, account("a", 96), account("b", 0)]).map((item) => item.account.id)).toEqual(["a", "b"]);
  });

  it("are not when only one is so, or when little is all there is", () => {
    expect(idleOf([large, account("a", 96)])).toEqual([]);
    expect(idleOf([account("a", 4_000), account("b", 3_000), account("c", 2_000)])).toEqual([]);
  });

  it("are not cards, nor accounts whose document is late", () => {
    const late = account("gec", 0);
    const items = [
      large,
      account("a", 0),
      account("kart", 0, { group: "cards" }),
      { ...late, freshness: late.freshness && { ...late.freshness, late: true } },
      account("b", 10),
    ];
    expect(idleOf(items).map((item) => item.account.id)).toEqual(["a", "b"]);
  });
});
