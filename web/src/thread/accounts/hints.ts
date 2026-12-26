// One more word on each account's line: until when a card is to be paid, how much currency is on an account, which day
// its balance is of, or that a document is late.

import type { useTranslation } from "react-i18next";

import type { AccountItem, NowCard } from "../../api/types";
import { dayName, near } from "../lib/days";
import { withEnding } from "../lib/endings";
import { exact } from "../lib/money";

export type Translate = ReturnType<typeof useTranslation<"balances">>["t"];

const LIRA = "TRY";
const NEARLY_FULL = 0.75; // of a card's limit

export const shareOf = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);
export const percent = (share: number): string => `%${Math.round(share * 100)}`;

function cardHint(item: AccountItem, card: NowCard | undefined, today: string, t: Translate): string {
  if (item.type === "debit_card") {
    return t("hint.debit");
  }
  if (item.balance === null || card?.debt === null) {
    return t("hint.unknown");
  }
  if (!card) {
    return ""; // the cards are on their way
  }
  if ((card.credit?.minor ?? 0) > 0) {
    return t("hint.credit");
  }
  if (card.debt.minor === 0) {
    return t((card.total?.minor ?? 0) > 0 ? "hint.paid" : "hint.clear");
  }
  const full = shareOf(card.debt.minor, card.limit?.minor ?? 0);
  return [
    card.due ? t(card.due >= today ? "hint.due" : "hint.past", { day: near(card.due, today) }) : "",
    full > NEARLY_FULL ? t("hint.full", { share: withEnding(percent(full), "si") }) : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** What stands under an account's name. */
export function hintOf(item: AccountItem, card: NowCard | undefined, today: string, t: Translate): string {
  if (item.group === "cards") {
    return cardHint(item, card, today, t);
  }
  if (item.group === "loan") {
    return t("hint.loan");
  }
  if (item.balance === null) {
    return t("hint.unknown");
  }
  const isForeign = item.balance.currency !== LIRA;
  return [
    isForeign ? exact(item.balance) : "",
    !isForeign && item.balance.minor < 0 ? t("hint.overdrawn") : "",
    isForeign && item.value === null ? t("hint.noRate") : "",
    item.freshness?.late ? t("hint.late") : item.day ? t("hint.at", { day: dayName(item.day, today) }) : "",
  ]
    .filter(Boolean)
    .join(", ");
}
