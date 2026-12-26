// A month as the thread draws it: what came, where it went and what is left, from the month-end's answer. What went is
// the spending, the money sent to people and the loan principal repaid; what was put aside is part of what is left.

import type { MonthEnd, MonthEndDetail } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { monthOut, monthRows, monthSpending } from "../../lib/rows";
import type { Fall } from "../lib/falls";

/** How a month's figures stand: whole, still growing, or missing a document. */
export type Standing = "whole" | "growing" | "missing" | "running";

export function standingOf({ status, nearly_complete: isNearly }: MonthEnd): Standing {
  switch (status) {
    case "closed":
      return "whole";
    case "running":
      return "running";
    case "waiting":
      return isNearly ? "whole" : "growing";
    default:
      return isNearly ? "whole" : "missing";
  }
}

const NEWS = 50_000; // 500 TL: a category that moved by less is no news
const NEWS_SHARE = 0.12; // nor one that moved by less than this share of itself

interface Words {
  people: string;
  debt: string;
  note: (by: number) => string; // "1.200 TL fazla"
}

/** Where a month's money went, each with the address of its movements. */
export function fallsOf(detail: MonthEndDetail, words: Words): Fall[] {
  const { month, totals } = detail.month;
  const isComparable = standingOf(detail.month) === "whole";
  const spent: Fall[] = detail.lines.map(({ name, amount, usual }) => {
    // One that usually takes nothing is new as a whole: its amount says it.
    const by = usual && usual.minor > 0 ? amount.minor - usual.minor : 0;
    const isNews = isComparable && Math.abs(by) >= NEWS && Math.abs(by) >= amount.minor * NEWS_SHARE;
    return {
      key: name,
      title: name,
      amount: amount.minor,
      note: isNews ? words.note(by) : undefined,
      to: hrefOf(monthSpending(month, { category: name })) ?? undefined,
    };
  });
  const sent: Fall[] = [
    {
      key: "people",
      title: words.people,
      amount: totals.people.minor,
      to: hrefOf(monthRows(month, { kind: "p2p_transfer" })) ?? undefined,
    },
    {
      key: "debt",
      title: words.debt,
      amount: totals.debt.minor,
      to: hrefOf(monthRows(month, { kind: "loan_principal" })) ?? undefined,
    },
  ];
  return [...spent, ...sent].filter(({ amount }) => amount > 0);
}

/** The places there is no room to name, as one: their movements are the categories' together. */
export function restOf(month: string, title: (count: number) => string): (others: readonly Fall[]) => Fall {
  return (others) => {
    const isSpending = others.every(({ key }) => key !== "people" && key !== "debt");
    const link = isSpending ? monthSpending(month, { category: others.map(({ key }) => key) }) : monthOut(month);
    return {
      key: "rest",
      title: title(others.length),
      amount: others.reduce((sum, { amount }) => sum + amount, 0),
      note: others
        .slice(0, 2)
        .map((one) => one.title.toLocaleLowerCase("tr"))
        .join(", "),
      to: hrefOf(link) ?? undefined,
    };
  };
}

export interface Change {
  name: string;
  by: number; // in kuruş, above zero more than usual
  isNew: boolean; // it usually takes nothing
  largest: MonthEndDetail["lines"][number]["largest"];
  largestTitle: string;
}

const CHANGES = 5;

/** What moved most beside the usual month, more or less. */
export function changesOf({ lines, typical }: MonthEndDetail): Change[] {
  const least = Math.max(NEWS, (typical?.minor ?? 0) * 0.01);
  return lines
    .map(({ name, amount, usual, largest, largest_title: largestTitle }) => ({
      name,
      by: usual ? amount.minor - usual.minor : 0,
      isNew: usual?.minor === 0,
      largest,
      largestTitle,
    }))
    .filter(({ by }) => Math.abs(by) >= least)
    .sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
    .slice(0, CHANGES);
}
