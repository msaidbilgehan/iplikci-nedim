// How each line of Ayarlar is set, in a few words: what a person wants to know before they open it.

import type { TFunction } from "i18next";

import type {
  AlertRules,
  CategoryRules,
  EvdsState,
  Memories,
  NotifySettings,
  OtherSenders,
  Questions,
  Settings,
  SyncState,
  SystemStatus,
  UpdateState,
} from "../../api/types";
import { formatTime, localDay } from "../../lib/format";
import type { Theme } from "../../lib/preferences";
import { dayName, daysBetween, monthName, monthOf } from "../lib/days";
import { withEnding } from "../lib/endings";

type T = TFunction<"prefs">;

/** "bugün 10.32’de", or "24 Aralık’ta". */
export function whenOf(instant: string, today: string, t: T): string {
  const day = localDay(instant);
  const time = formatTime(instant).slice(-5).replace(":", ".");
  return day === today ? t("when.today", { time: withEnding(time, "de") }) : withEnding(dayName(day, today), "de");
}

export const namesNow = (settings: Settings, t: T): string => settings.names.join(", ") || t("now.noName");

export function mailNow({ mail }: SystemStatus, today: string, t: T): string {
  if (!mail.configured) {
    return t("now.mailOff");
  }
  if (mail.stopped || mail.last_error) {
    return t("now.mailStopped");
  }
  const isBridge = mail.connector === "browser_bridge";
  if (!mail.last_run) {
    return t(isBridge ? "now.mailBridgeNew" : "now.mailImapNew");
  }
  return t(isBridge ? "now.mailBridge" : "now.mailImap", { when: whenOf(mail.last_run, today, t) });
}

export function telegramNow(notify: NotifySettings, t: T): string {
  const bot = notify.channels.find((one) => one.channel === "telegram");
  switch (bot?.stage) {
    case "ready":
      break;
    case "stopped":
    case "token_lost":
      return t("now.telegramStopped");
    case "not_paired":
      return t("now.telegramHalf");
    default:
      return t("now.telegramOff");
  }
  if (!bot.on) {
    return t(notify.telegram_documents ? "now.telegramOnlyDocuments" : "now.telegramSilent");
  }
  return t(notify.telegram_documents ? "now.telegramDocuments" : "now.telegramOn");
}

export const sendersNow = ({ domains }: OtherSenders, t: T): string =>
  domains.length > 0 ? t("now.senders", { count: domains.length }) : t("now.sendersNone");

/** Where the notifications go besides the box in the app, and when it is quiet. */
export function channelsNow(notify: NotifySettings, nameOf: (channel: string) => string, t: T): string {
  const on = notify.channels.filter((one) => one.channel !== "in_app" && one.on && one.ready);
  const channels = on.length > 0 ? on.map((one) => nameOf(one.channel)).join(", ") : t("now.channelsNone");
  const [from, to] = notify.quiet_hours.split("-");
  return from && to
    ? t("now.quiet", { channels, hours: `${from.replace(":", ".")} – ${to.replace(":", ".")}` })
    : t("now.channels", { channels });
}

/** For how many of the things that can happen a notification comes. */
export function alertsNow({ rules }: AlertRules, t: T): string {
  const on = rules.filter((rule) => rule.enabled !== false).length;
  if (on === 0) {
    return t("now.alertsNone");
  }
  return on === rules.length
    ? t("now.alertsAll", { count: on })
    : t("now.alerts", { all: rules.length, on: withEnding(on, "sinde") });
}

export function rulesNow(rules: CategoryRules, t: T): string {
  const own = rules.places.length;
  return own > 0 ? t("now.rules", { count: own }) : t("now.rulesNone");
}

export function evdsNow(evds: EvdsState, today: string, t: T): string {
  if (!evds.has_key) {
    return t("now.evdsOff");
  }
  return evds.newest ? t("now.evdsOn", { month: monthName(monthOf(evds.newest), today) }) : t("now.evdsOnNew");
}

export const backupNow = ({ backup }: SystemStatus, today: string, t: T): string =>
  backup.last ? t("now.backup", { when: whenOf(backup.last, today, t) }) : t("now.backupNone");

export function syncNow(sync: SyncState, t: T): string {
  if (!sync.on) {
    return t("now.syncOff");
  }
  const service = sync.service || t("now.folder");
  return t(sync.problem ? "now.syncProblem" : "now.syncOn", { service });
}

export const claudeNow = ({ memories }: Memories, t: T): string =>
  memories.length > 0 ? t("now.memories", { count: memories.length }) : t("now.memoriesNone");

export const themeNow = (theme: Theme, t: T): string =>
  t(theme === "system" ? "now.themeSystem" : theme === "light" ? "now.themeLight" : "now.themeDark");

export function updateNow(update: UpdateState, t: T): string {
  const { version, installing, available, mode, installation } = update;
  if (installing) {
    return t("now.updateInstalling", { next: installing });
  }
  if (available) {
    return t("now.updateNew", { version, next: available.version });
  }
  if (mode === "off") {
    return t("now.updateOff", { version });
  }
  return t(installation === "manual" ? "now.updateManual" : mode === "auto" ? "now.updateAuto" : "now.updateAsk", {
    version,
  });
}

/** Whether all is well, or the first of the things Bugün asks about that is not. */
export function healthNow({ queue, service }: SystemStatus, { items }: Questions, today: string, t: T): string {
  const stopped = items.find((one) => one.kind === "stopped")?.alert?.kind;
  switch (stopped) {
    case "mail_stopped":
      return t("now.troubleMail");
    case "bridge_silent":
      return t("now.troubleBridge");
    case "backup_failed":
      return t("now.troubleBackup");
    case "sync_failed":
      return t("now.troubleSync");
  }
  if (items.some((one) => one.todo?.kind === "format_alarm")) {
    return t("now.troubleReader");
  }
  if (queue.failures.length > 0) {
    return t("now.troubleJobs");
  }
  const days = daysBetween(localDay(service.started_at), today);
  return days > 0 ? t("now.well", { count: days }) : t("now.wellToday");
}
