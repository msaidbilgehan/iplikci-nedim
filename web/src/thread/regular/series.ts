// Düzenli: which payments and incomes come back, how much of a month is bound before it begins, and what rose. It only
// reckons; whether a series runs, is late or was ended comes from the service (components/subscriptions/series.ts).

import type { Accounts, Installment, Series, Subscriptions } from "../../api/types";
import { isRunning } from "../../components/subscriptions/series";
import { addDays, dateOf } from "../lib/days";
import type { Fall } from "../lib/falls";
import { shortName } from "../lib/names";

export interface Bound {
  monthly: Series[]; // paid every month, in the order of their days
  aside: Series[]; // put aside every month
  installments: readonly Installment[];
  rare: Series[]; // once a year or twice, the next one first
  income: Series[]; // what comes every month
  again: Series[]; // paid although the user said it ended
  over: Series[]; // ended, the newest first
}

/** The day of the month it is expected on: the next payment's, or the last one's when no next one is known. */
export const dayOf = (series: Series): number => dateOf(series.next_day ?? series.last_day);

const byDay = (a: Series, b: Series): number => dayOf(a) - dayOf(b) || b.amount.minor - a.amount.minor;
const newest = (a: Series, b: Series): number => b.last_day.localeCompare(a.last_day);
const isAside = (series: Series): boolean => series.kind === "investment";

export function boundOf(found: Subscriptions): Bound {
  const listed = found.series.filter((series) => series.listed);
  const running = listed.filter(isRunning);
  const monthly = running.filter((series) => series.period === "month").sort(byDay);
  const income = found.income.filter((series) => series.listed);
  return {
    monthly: monthly.filter((series) => !isAside(series)),
    aside: monthly.filter(isAside),
    installments: found.installments,
    rare: running
      .filter((series) => series.period !== "month")
      .sort((a, b) => (a.next_day ?? "9").localeCompare(b.next_day ?? "9")),
    income: income.filter(isRunning).sort(byDay),
    again: running.filter((series) => series.status === "paid_after_cancel"),
    over: [...listed, ...income].filter((series) => !isRunning(series)).sort(newest),
  };
}

export const sumOf = (series: readonly { amount: { minor: number } }[]): number =>
  series.reduce((sum, one) => sum + one.amount.minor, 0);

/** What every month is bound to: the payments, what is put aside, and the instalments of a month. */
export const monthOfBound = (bound: Bound): number =>
  sumOf(bound.monthly) + sumOf(bound.aside) + sumOf(bound.installments);

export interface FallWords {
  day: (date: number) => string; // "ayın 3’ü"
  count: (payments: number) => string; // "3 ödeme"
  installments: string;
}

export const seriesAt = (id: string): string => `/abonelikler?seri=${encodeURIComponent(id)}`;

/** Where they fall in the picture: by category, a payment alone in its category under its own name. */
export function fallsOf(bound: Bound, words: FallWords): Fall[] {
  const byCategory = new Map<string, Series[]>();
  for (const series of [...bound.monthly, ...bound.aside]) {
    byCategory.set(series.category, [...(byCategory.get(series.category) ?? []), series]);
  }
  const falls = [...byCategory].map(([category, list]): Fall => {
    const [first] = list;
    return first && list.length === 1
      ? {
          key: first.id,
          title: shortName(first.payee),
          amount: first.amount.minor,
          note: words.day(dayOf(first)),
          to: seriesAt(first.id),
          aside: isAside(first),
        }
      : {
          key: category,
          title: category,
          amount: sumOf(list),
          note: words.count(list.length),
          aside: list.every(isAside),
        };
  });
  if (bound.installments.length > 0) {
    falls.push({
      key: "taksit",
      title: words.installments,
      amount: sumOf(bound.installments),
      note: words.count(bound.installments.length),
    });
  }
  return falls;
}

/** Until which day each account's documents tell: a payment expected after it has nowhere to be seen yet. */
export type Reach = ReadonlyMap<string, string>;

export const reachOf = (accounts: Accounts | undefined): Reach =>
  new Map(
    (accounts?.groups ?? [])
      .flatMap((group) => group.accounts)
      .flatMap((item): [string, string][] => (item.freshness ? [[item.account.id, item.freshness.last]] : [])),
  );

/** How an expected payment stands: still to come, its day past while its document is not in yet, or not seen in it. */
export function standingOf(series: Series, reach: Reach, today: string): "coming" | "unseen" | "late" {
  const next = series.next_day;
  if (!isRunning(series) || next === null || next >= today) {
    return "coming";
  }
  return next <= (reach.get(series.account.id) ?? "") ? "late" : "unseen";
}

const YEAR = 365;

export interface Risen {
  series: Series;
  before: number;
  after: number;
  since: string;
}

/** What costs more every month than it did a year ago, the newest rise first. */
export function risenOf(bound: Bound, today: string): Risen[] {
  const from = addDays(today, -YEAR);
  return [...bound.monthly, ...bound.aside]
    .flatMap((series) => {
      const change = series.price_change;
      return change && change.after.minor > change.before.minor && change.since >= from
        ? [{ series, before: change.before.minor, after: change.after.minor, since: change.since }]
        : [];
    })
    .sort((a, b) => b.since.localeCompare(a.since));
}
