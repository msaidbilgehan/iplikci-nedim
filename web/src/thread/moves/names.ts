// What a movement is called: whom it went to or came from as the rules name them; between the user's own accounts and
// cards, the other one.

import type { useTranslation } from "react-i18next";

import type { Row } from "../../api/types";
import { accountName, shortName } from "../lib/names";

type Translate = ReturnType<typeof useTranslation<"moves">>["t"];

/** Money between the user's own accounts and cards. */
export const isOwn = (row: Row): boolean =>
  row.kind === "own_transfer" || row.kind === "card_payment" || row.kind === "card_payment_no_statement";

/** Its name; `other` is the account on the other side, where the row itself does not carry it. */
export function nameOf(row: Row, t: Translate, other: string = row.other_account?.label ?? ""): string {
  if (!isOwn(row)) {
    return accountName(shortName(row.title));
  }
  if (other) {
    return accountName(other);
  }
  // Its other side is in no document: the ledger could only name it by the account it is printed in.
  if (row.title !== row.account.label) {
    return accountName(shortName(row.title));
  }
  return row.kind === "own_transfer" ? t(row.direction === "out" ? "own.out" : "own.in") : t("own.card");
}
