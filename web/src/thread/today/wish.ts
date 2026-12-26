// "Bir şey alsam yeter mi?": what a purchase would take, and on which days. From the account it goes at once; with a
// card it is asked for on the card's due days, the first after the cut that comes next, as many times as it is split.

import type { NowCard } from "../../api/types";
import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../lib/days";

export interface Wish {
  amount: number; // in kuruş
  day: string;
  parts: number; // 0 from the account; with a card, how many payments
}

/** How a card is paid: its next cut and how many days after a cut its payment is due. */
export interface CardTerms {
  label: string;
  cut: string;
  grace: number;
}

export interface WishStep {
  day: string;
  amount: number;
}

const GRACE = 10; // a card that prints no due date yet

/** The card used the most lately: the one a purchase would go on. */
export function termsOf(cards: readonly NowCard[]): CardTerms | null {
  const used = [...cards]
    .filter((card) => card.type === "credit_card")
    .sort((a, b) => b.last.spent.minor + b.current.spent.minor - (a.last.spent.minor + a.current.spent.minor))[0];
  return used
    ? { label: used.account.label, cut: used.current.end, grace: used.due ? daysBetween(used.cut, used.due) : GRACE }
    : null;
}

/** The same day some months later, or the month's last one where it has no such day. */
export function monthsLater(day: string, by: number): string {
  const month = addMonths(monthOf(day), by);
  const last = monthEnd(month);
  const same = `${month}-${day.slice(8, 10)}`;
  return same > last ? last : same;
}

/** The first due day of something bought with the card on a day. */
export function firstDue(terms: CardTerms, day: string): string {
  let cut = terms.cut;
  for (let i = 1; cut < day; i += 1) {
    cut = monthsLater(terms.cut, i);
  }
  return addDays(cut, terms.grace);
}

/** What the wish takes and when: at once from the account, or part by part on the card's due days. */
export function wishSteps(wish: Wish | null, terms: CardTerms | null): WishStep[] {
  if (!wish || wish.amount <= 0) {
    return [];
  }
  if (wish.parts === 0 || !terms) {
    return [{ day: wish.day, amount: wish.amount }];
  }
  const first = firstDue(terms, wish.day);
  const each = Math.round(wish.amount / wish.parts);
  return Array.from({ length: wish.parts }, (_, i) => ({ day: monthsLater(first, i), amount: each }));
}
