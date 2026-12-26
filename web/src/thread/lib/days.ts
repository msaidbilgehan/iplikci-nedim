// How the thread names days and months: as one says them, the year only when it is another one and not close by ("4 Ocak"
// next week, "4 Ocak 2025"). Days are the API's calendar days ("2026-12-26"), months "2026-12"; nothing here depends on
// the hour or the computer's time zone.

import { addDays, daysBetween } from "../../lib/format";
import { withEnding } from "./endings";

const named = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat("tr-TR", { ...options, timeZone: "UTC" });
const LONG = named({ month: "long" });
const SHORT = named({ month: "short" });
const WEEKDAY = named({ weekday: "long" });

const CLOSE = 180; // days within which a day needs no year

const at = (iso: string): Date => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
const yearOf = (iso: string): string => iso.slice(0, 4);
const isOther = (iso: string, today: string | undefined): boolean =>
  today !== undefined && yearOf(iso) !== yearOf(today) && Math.abs(daysBetween(today, iso)) > CLOSE;

/** The day of the month: 26. */
export const dateOf = (iso: string): number => Number(iso.slice(8, 10));
export const monthOf = (iso: string): string => iso.slice(0, 7);
/** Sunday is 0. */
export const weekday = (iso: string): number => at(iso).getUTCDay();

/** "26 Aralık"; with its year when today is given and is in another one. */
export function dayName(iso: string, today?: string): string {
  return `${dateOf(iso)} ${LONG.format(at(iso))}${isOther(iso, today) ? ` ${yearOf(iso)}` : ""}`;
}

/** "26 Ara", for a list's edge; "26 Ara 25" in another year. */
export function dayShort(iso: string, today?: string): string {
  return `${dateOf(iso)} ${SHORT.format(at(iso))}${isOther(iso, today) ? ` ${iso.slice(2, 4)}` : ""}`;
}

export const weekName = (iso: string): string => WEEKDAY.format(at(iso));

/** "26 Aralık Cumartesi". */
export const dayFull = (iso: string, today?: string): string => `${dayName(iso, today)} ${weekName(iso)}`;

/** "26 Aralık’ta": the ending follows the month's name, or the year's number. */
export const onDay = (iso: string, today?: string): string => withEnding(dayName(iso, today), "de");

/** How far a day is, as one says it: "bugün", "yarın", "dün", "pazartesi" within the coming week, else its date. */
export function near(iso: string, today: string): string {
  const off = daysBetween(today, iso);
  if (off === 0) {
    return "bugün";
  }
  if (off === 1) {
    return "yarın";
  }
  if (off === -1) {
    return "dün";
  }
  return off > 1 && off < 7 ? weekName(iso).toLocaleLowerCase("tr") : dayName(iso, today);
}

/** The same beside a day already written: "" where it would only write the date again. */
export function nearBeside(iso: string, today: string): string {
  const word = near(iso, today);
  return word === dayName(iso, today) ? "" : word;
}

/** The same as a list's edge has it: "Bugün", "Yarın", "Dün", else "26 Ara". */
export function edge(iso: string, today: string): string {
  const word = near(iso, today);
  return Math.abs(daysBetween(today, iso)) <= 1 ? word.charAt(0).toLocaleUpperCase("tr") + word.slice(1) : dayShort(iso, today);
}

/** "Aralık"; with its year when today is given and is in another one. */
export function monthName(month: string, today?: string): string {
  return `${LONG.format(at(`${month}-01`))}${isOther(`${month}-15`, today) ? ` ${yearOf(month)}` : ""}`;
}

/** "Ara". */
export const monthShort = (month: string): string => SHORT.format(at(`${month}-01`));
export const inMonth = (month: string, today?: string): string => withEnding(monthName(month, today), "de");

/** A month some months away: ("2026-12", 1) is "2027-01". */
export function addMonths(month: string, by: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  const index = year * 12 + number - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const monthStart = (month: string): string => `${month}-01`;
export const monthEnd = (month: string): string => addDays(monthStart(addMonths(month, 1)), -1);

/** Two days of a stretch: "12–19 Temmuz", or "28 Haziran – 4 Temmuz" across months. */
export function stretch(from: string, to: string, today?: string): string {
  if (from === to) {
    return dayName(from, today);
  }
  return monthOf(from) === monthOf(to)
    ? `${dateOf(from)}–${dayName(to, today)}`
    : `${dayName(from, today)} – ${dayName(to, today)}`;
}

export { addDays, daysBetween };
