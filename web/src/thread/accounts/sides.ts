// On which side of the user's money an account stands — for every day, put aside, or a card or a loan — what each side
// adds up to, and which accounts are as good as empty. It only reckons; the words are the page's.

import type { AccountGroup, AccountItem, Accounts } from "../../api/types";

export type Side = "daily" | "aside" | "credit";
export const SIDES: readonly Side[] = ["daily", "aside", "credit"];

const ASIDE: ReadonlySet<AccountGroup> = new Set(["deposit", "fx", "gold", "brokerage"]);
const CREDIT: ReadonlySet<AccountGroup> = new Set(["cards", "loan"]);

const valueOf = (item: AccountItem): number => item.value?.minor ?? 0;

/** A card or a loan stands with what is owed even when it owes nothing; an overdraft only while it is below zero. */
export function sideOf(item: AccountItem): Side {
  if (ASIDE.has(item.group)) {
    return "aside";
  }
  return CREDIT.has(item.group) || valueOf(item) < 0 ? "credit" : "daily";
}

export interface SideSum {
  has: number; // in kuruş
  owes: number; // above zero
  told: number; // how many of them a document tells the value of: without one there is no sum to give
}

export const sumOf = (items: readonly AccountItem[]): SideSum => ({
  has: items.reduce((sum, item) => sum + Math.max(0, valueOf(item)), 0),
  owes: items.reduce((sum, item) => sum + Math.max(0, -valueOf(item)), 0),
  told: items.filter((item) => item.value !== null).length,
});

/** Whether a document tells what is on an account; a card's statement or a loan's receipt tells only what is owed. */
export const isMoneyTold = (found: Accounts): boolean =>
  found.groups.some((group) => group.accounts.some((item) => !CREDIT.has(item.group) && item.balance !== null));

const CHANGE = 10_000; // 100 TL
const SHARE = 0.01;

/**
 * The accounts with next to nothing on them: under 100 TL and under a hundredth of their side. They are told in one
 * line, so that the list is of the accounts that matter; a card is always listed, a late document too.
 */
export function idleOf(items: readonly AccountItem[]): AccountItem[] {
  const most = sumOf(items).has * SHARE;
  const idle = items.filter(
    (item) =>
      sideOf(item) !== "credit" &&
      item.value !== null &&
      valueOf(item) < CHANGE &&
      valueOf(item) < most &&
      !item.freshness?.late,
  );
  return idle.length > 1 ? idle : []; // one alone takes no more room as itself
}

export interface SideOf {
  side: Side;
  items: AccountItem[]; // the largest first, those without a balance last
  idle: AccountItem[];
  sum: SideSum;
}

const bySize = (a: AccountItem, b: AccountItem): number =>
  Number(a.value === null) - Number(b.value === null) || Math.abs(valueOf(b)) - Math.abs(valueOf(a));

/** The open accounts by side; a side without an account is left out. */
export function sidesOf(found: Accounts): SideOf[] {
  const every = found.groups.flatMap((group) => group.accounts);
  return SIDES.map((side) => {
    const items = every.filter((item) => sideOf(item) === side).sort(bySize);
    const idle = idleOf(items);
    return { side, items: items.filter((item) => !idle.includes(item)), idle, sum: sumOf(items) };
  }).filter(({ items, idle }) => items.length + idle.length > 0);
}
