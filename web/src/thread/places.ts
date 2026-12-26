// The places of the thread (docs/tasarim.md) and their addresses. The addresses are the older interface's own, so a
// link from a notification, the browser extension, Claude or a bookmark opens the same thing in both (ADR-0027). What
// is no place of its own stands under one, and the head marks that one.

import type { IconName } from "./parts/Icon";

export type PlaceKey = "today" | "moves" | "months" | "accounts" | "regular" | "papers" | "settings";

export interface Place {
  key: PlaceKey; // its name: frame.json, places
  to: string;
  icon: IconName;
  under: readonly string[]; // the addresses that belong to it besides its own
}

export const PLACES: readonly Place[] = [
  { key: "today", to: "/", icon: "today", under: ["/yapilacaklar", "/bildirimler"] },
  { key: "moves", to: "/islemler", icon: "list", under: ["/takvim", "/akis"] },
  { key: "months", to: "/ay-sonu", icon: "months", under: ["/degerlendirme"] },
  { key: "accounts", to: "/hesaplar", icon: "accounts", under: ["/doviz"] },
  { key: "regular", to: "/abonelikler", icon: "repeat", under: [] },
  { key: "papers", to: "/belgeler", icon: "file", under: ["/belge-ekle", "/faturalar"] },
];
export const SETTINGS: Place = {
  key: "settings",
  to: "/ayarlar",
  icon: "settings",
  under: ["/kurallar", "/sistem", "/kurulum"],
};
/** How many stand at the bottom of a phone; the rest are behind the head's last button there. */
export const ON_PHONE = 5;

const isAt = (address: string, pathname: string): boolean =>
  address === "/" ? pathname === "/" : pathname === address || pathname.startsWith(`${address}/`);

/** The place an address belongs to; none for an address that is no page. */
export function placeAt(pathname: string): Place | null {
  return [...PLACES, SETTINGS].find((place) => [place.to, ...place.under].some((at) => isAt(at, pathname))) ?? null;
}

/** The parameters that name what is chosen in a list: a row, a payment, a bill. */
const CHOSEN = ["satir", "seri", "fatura"] as const;
/** The places whose chosen thing has an address under theirs. */
const LISTS = ["/hesaplar", "/ay-sonu"] as const;

/**
 * What makes a page a new one, which opens at its top. On a wide window what is chosen opens beside its list, so the
 * page stays; on a narrow one it is a page of its own.
 */
export function pageOf(pathname: string, params: URLSearchParams, isWide: boolean): string {
  if (isWide) {
    return LISTS.find((list) => isAt(list, pathname)) ?? pathname;
  }
  return [pathname, ...CHOSEN.map((name) => params.get(name) ?? "")].join("|");
}
