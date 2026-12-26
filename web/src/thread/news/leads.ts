// Where a piece of news leads: to the document, the movement, the month or the payment it is about, or to the setting
// that puts right what it tells (architecture §13 has the events and their targets).

import type { EventKind, NotificationItem } from "../../api/types";

type Lead = string | ((target: string) => string);

const paper: Lead = (target) => `/belgeler/${encodeURIComponent(target)}`;
const move: Lead = (target) => `/islemler?${new URLSearchParams({ satir: target }).toString()}`;
const month: Lead = (target) => `/ay-sonu/${encodeURIComponent(target)}`;
const BILLS = "/faturalar";
const REGULAR = "/abonelikler";
const EXTENSION = "/kurulum/eklenti";

const LEADS: Readonly<Record<EventKind, Lead>> = {
  "document.received": paper,
  "document.processed": paper,
  "document.unprocessed": paper,
  "document.unreadable": paper,
  "parser.format_alarm": paper,
  "transaction.created": move,
  "transaction.confirmed": move,
  "transaction.large": move,
  "evidence.unmatched": move,
  "income.received": move,
  "invoice.matched": BILLS,
  "invoice.pending": BILLS,
  "invoice.unmatched": BILLS,
  "payment.due_soon": "/takvim",
  "balance.forecast_negative": "/",
  "expected_payment.missing": REGULAR,
  "subscription.price_changed": REGULAR,
  "subscription.paid_after_cancel": REGULAR,
  "income.late": REGULAR,
  "month.ended": month,
  "month.closed": month,
  "month.needs_check": month,
  "mail.auth_failed": "/ayarlar?acik=eposta",
  "mail.bridge_alarm": EXTENSION,
  "mail.bridge_silent": EXTENSION,
  "bridge.paired": EXTENSION,
  "bridge.revoked": EXTENSION,
  "backup.failed": "/ayarlar?acik=yedek",
  "sync.failed": "/ayarlar?acik=esitleme",
};

const isEvent = (kind: string): kind is EventKind => Object.hasOwn(LEADS, kind);

/** Null for a trial, or an event this version does not know. */
export function leadOf({ kind, target }: Pick<NotificationItem, "kind" | "target">): string | null {
  const lead = isEvent(kind) ? LEADS[kind] : null;
  if (typeof lead !== "function") {
    return lead;
  }
  return target ? lead(target) : null;
}
