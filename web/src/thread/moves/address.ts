// The list's address: what is searched and filtered stands in it in the API's names, as in the older interface
// (components/transactions/query.ts), so a link narrows both and the back button undoes a step. What the thread adds:
// a month or a year pressed in the picture, and the search that opens with the keyboard in its box.

import { filtered, MANY, ONE, withPeriod } from "../../components/transactions/query";
import { monthDays } from "../../lib/rows";
import type { Asked } from "../../api/types";

/** The parameter that opens the list with the keyboard in its search box. */
export const WRITE = "ara";

/** The address with the search's text; the page starts again at the newest. */
export function searching(params: URLSearchParams, text: string): URLSearchParams {
  return filtered(params, (next) => {
    if (text.trim()) {
      next.set("q", text.trim());
    } else {
      next.delete("q");
    }
  });
}

interface Days {
  from: string;
  to: string;
}

export const yearDays = (year: string): Days => ({ from: `${year}-01-01`, to: `${year}-12-31` });

/** Whether the address asks for exactly these days. */
export const asksFor = (params: URLSearchParams, { from, to }: Days): boolean =>
  params.get("from") === from && params.get("to") === to;

/**
 * The address for other days, or for every day with null. The days the search named go with them: "kasım market" and
 * a press on October are October's market.
 */
export function withDays(params: URLSearchParams, asked: Asked | null, days: Days | null): URLSearchParams {
  const next = searching(withPeriod(params, ""), asked ? asked.undated : (params.get("q") ?? ""));
  if (days) {
    next.set("from", days.from);
    next.set("to", days.to);
  }
  return next;
}

export const monthPressed = (params: URLSearchParams, asked: Asked | null, month: string): URLSearchParams => {
  const days = monthDays(month);
  return withDays(params, asked, asksFor(params, days) ? null : days);
};

/** The address narrowed to one category of what was found. */
export const withCategory = (params: URLSearchParams, category: string): URLSearchParams =>
  filtered(params, (next) => {
    next.delete("category");
    next.set("category", category);
  });

/** Every movement: the address without its search and filters. */
export const everything = (params: URLSearchParams): URLSearchParams =>
  filtered(params, (next) => {
    for (const name of [...MANY, ...ONE]) {
      next.delete(name);
    }
  });
