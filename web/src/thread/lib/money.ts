// How the thread writes amounts: whole lira where one reads how things stand ("5.310 TL"), to the kuruş where one
// compares with the bank ("8.912,40"). The service sends integers in the currency's smallest unit (ADR-0006).

import type { Money } from "../../api/types";

const WHOLE = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0, useGrouping: "always" });
const CENTS = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});
const UNITS: Readonly<Record<string, string>> = { TRY: "TL", EUR: "€", USD: "$", GBP: "£", GR: "gram altın" };
const GOLD = "GR";
const NO_BREAK = "\u00a0"; // the unit never stands alone on a line

/** "TL", "€", "gram altın", or the currency's own code. */
export const unitOf = (currency: string): string => UNITS[currency] ?? currency;

export const tl = (minor: number): Money => ({ minor, currency: "TRY" });

const sign = (minor: number): string => (minor < 0 ? "−" : "");

/** To the kuruş without its unit: "8.912,40". */
export function digits(money: Money): string {
  return `${sign(money.minor)}${CENTS.format(Math.abs(money.minor) / 100)}`;
}

/** To the kuruş: "8.912,40 TL". */
export function exact(money: Money): string {
  return `${digits(money)}${NO_BREAK}${unitOf(money.currency)}`;
}

/** In whole units: "12.500 TL". What would round to nothing is told to the kuruş, and gold by its hundredths. */
export function whole(money: Money): string {
  const units = Math.round(Math.abs(money.minor) / 100);
  if (money.currency === GOLD || (units === 0 && money.minor !== 0)) {
    return exact(money);
  }
  return `${sign(money.minor)}${WHOLE.format(units)}${NO_BREAK}${unitOf(money.currency)}`;
}

/** The amounts of one currency added up; nothing is nothing in lira. */
export function sum(amounts: readonly Money[]): Money {
  return { minor: amounts.reduce((total, one) => total + one.minor, 0), currency: amounts[0]?.currency ?? "TRY" };
}

export const abs = (money: Money): Money => ({ ...money, minor: Math.abs(money.minor) });
