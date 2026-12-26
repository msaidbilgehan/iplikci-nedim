// Which days of which account are in a document: the lines of the picture, where they break, and until when they go.
// It only reckons; receipts and the bank's messages cover no day (the service: app/reach.py).

import type { AccountItem, Accounts, Coverage } from "../../api/types";
import { sideOf } from "../accounts/sides";
import { addDays, addMonths, daysBetween, monthEnd, monthName, monthOf, monthStart, stretch } from "../lib/days";

export interface Days {
  from: string;
  to: string;
}

export interface CoverLine {
  id: string;
  name: string; // as the screens show the account
  parts: Days[]; // the days in a document, inside the window
  gaps: Days[]; // the days between them
  until: string; // the last day in a document
  isLate: boolean; // the next document was due and did not come
}

export interface Cover {
  window: Days;
  months: string[];
  lines: CoverLine[]; // those with something missing first, then cards, the accounts for every day, what is put aside
}

const MONTHS = 12;
const FEWEST = 3; // months the picture shows at least
const ORDER = { credit: 0, daily: 1, aside: 2 } as const;

const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string, b: string): string => (a < b ? a : b);

/** The picture of the last twelve months, or of fewer when no document goes that far back. */
export function coverOf(found: Coverage, accounts: Accounts): Cover {
  const now = monthOf(accounts.today);
  const items = new Map<string, AccountItem>(
    accounts.groups.flatMap((group) => group.accounts).map((item) => [item.account.id, item]),
  );
  const open = found.accounts.filter((one) => items.has(one.account.id) && one.stretches.length > 0);
  const first = open.map((one) => one.stretches[0]?.start ?? accounts.today).reduce(earlier, accounts.today);
  const month = later(addMonths(now, 1 - MONTHS), earlier(monthOf(first), addMonths(now, 1 - FEWEST)));
  const window = { from: monthStart(month), to: monthEnd(now) };
  const months: string[] = [];
  for (let one = month; one <= now; one = addMonths(one, 1)) {
    months.push(one);
  }
  const lines = open.map(({ account, stretches }): CoverLine => {
    const parts = stretches
      .filter((stretch) => stretch.end >= window.from)
      .map((stretch) => ({ from: later(stretch.start, window.from), to: stretch.end }));
    const gaps = stretches
      .slice(1)
      .map((stretch, i) => ({
        from: later(addDays(stretches[i]?.end ?? stretch.start, 1), window.from),
        to: addDays(stretch.start, -1),
      }))
      .filter((gap) => gap.to >= window.from);
    return {
      id: account.id,
      name: account.label,
      parts,
      gaps,
      until: stretches.at(-1)?.end ?? "",
      isLate: items.get(account.id)?.freshness?.late ?? false,
    };
  });
  const place = (line: CoverLine): number => {
    const item = items.get(line.id);
    return line.gaps.length > 0 || line.isLate ? -1 : item ? ORDER[sideOf(item)] : ORDER.aside;
  };
  const size = (line: CoverLine): number => Math.abs(items.get(line.id)?.value?.minor ?? 0);
  return { window, months, lines: lines.sort((a, b) => place(a) - place(b) || size(b) - size(a)) };
}

export const isBroken = (line: CoverLine): boolean => line.gaps.length > 0 || line.isLate;

/** Whether the days are one whole calendar month. */
export const isMonth = ({ from, to }: Days): boolean =>
  from === monthStart(monthOf(from)) && to === monthEnd(monthOf(from));

/** The days as one says them: "Ocak" for a whole month, else "1–4 Temmuz". */
export const daysSaid = (days: Days, today: string): string =>
  isMonth(days) ? monthName(monthOf(days.from), today) : stretch(days.from, days.to, today);

/** Where a day stands in the picture, from 0 at its beginning to 1 at its end. */
export const placeOf = (day: string, { from, to }: Days): number =>
  daysBetween(from, day) / (daysBetween(from, to) + 1);

/** The documents that come next, the soonest first: a card's cut, an investment account's month end. */
export interface Coming {
  id: string;
  name: string;
  day: string;
  isLate: boolean;
  by: "bank" | "hand" | null; // who brings a card's statement: its bank by e-mail, or the user; null for another's
}

const AHEAD = 45; // days

export function comingOf(accounts: Accounts): Coming[] {
  return accounts.groups
    .flatMap((group) => group.accounts)
    .flatMap(({ account, group, freshness }): Coming[] =>
      freshness?.expected && daysBetween(accounts.today, freshness.expected) <= AHEAD
        ? [
            {
              id: account.id,
              name: account.label,
              day: freshness.expected,
              isLate: freshness.late,
              by: group === "cards" ? (freshness.unmailed ? "hand" : "bank") : null,
            },
          ]
        : [],
    )
    .sort((a, b) => a.day.localeCompare(b.day));
}
