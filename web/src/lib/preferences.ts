// The user's display preferences (architecture §18): which interface the browser opens — the thread, or the one before
// it (ADR-0027) — the theme — light, dark, or the system's, followed live — the view — simple (each card's one-sentence
// comment and next step) or detailed (tables and raw data), which only the older interface has — and what the forecast's
// line counts — the TL accounts alone, or foreign currency and investments too. All are kept in the browser's
// localStorage: preferences only, never a secret. The interface and the theme go on <html> before React renders, from
// the module script; the CSP allows no inline one (ADR-0008).

export type Look = "thread" | "classic";
export type Theme = "light" | "dark" | "system";
export type View = "simple" | "detailed";
// The forecast is for the TL accounts the payments leave from; what moves with a rate or a market is added on demand.
export type Holdings = "tl" | "all";

export const LOOKS: readonly Look[] = ["thread", "classic"];
export const THEMES: readonly Theme[] = ["light", "dark", "system"];
export const VIEWS: readonly View[] = ["simple", "detailed"];
export const HOLDINGS: readonly Holdings[] = ["tl", "all"];
// The thread is the interface; whoever prefers the one before it goes back in Settings, and the browser remembers it.
export const DEFAULT_LOOK: Look = "thread";
// Until the user chooses, the theme is the system's: the end-to-end tests' light and dark projects rest on it.
export const DEFAULT_THEME: Theme = "system";
// The simple view suits someone new to their finances; whoever wants the tables switches once, and it is remembered.
export const DEFAULT_VIEW: View = "simple";
// The foreign currency and investments with the TL accounts until the user asks for those alone: savings and foreign
// currency are money in hand too (the user's words, 2026-11-30), as the warnings count it. It was the TL accounts alone
// until v1.1.6.
export const DEFAULT_HOLDINGS: Holdings = "all";

const LOOK_KEY = "iplikci.interface";
const THEME_KEY = "iplikci.theme";
const VIEW_KEY = "iplikci.view";
const HOLDINGS_KEY = "iplikci.forecast";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const stored = window.localStorage.getItem(key);
    return allowed.find((value) => value === stored) ?? fallback;
  } catch {
    return fallback; // storage blocked: the defaults, for this visit
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice lasts this visit
  }
}

export const readLook = (): Look => read(LOOK_KEY, LOOKS, DEFAULT_LOOK);
export const saveLook = (look: Look): void => write(LOOK_KEY, look);
/** Whether this browser has an interface of its choice, or has been told that there are two (thread/frame/Strips). */
export const hasChosenLook = (): boolean => read<Look | "">(LOOK_KEY, LOOKS, "") !== "";
export const readTheme = (): Theme => read(THEME_KEY, THEMES, DEFAULT_THEME);
export const readView = (): View => read(VIEW_KEY, VIEWS, DEFAULT_VIEW);
export const saveTheme = (theme: Theme): void => write(THEME_KEY, theme);
export const saveView = (view: View): void => write(VIEW_KEY, view);
export const readHoldings = (): Holdings => read(HOLDINGS_KEY, HOLDINGS, DEFAULT_HOLDINGS);
export const saveHoldings = (holdings: Holdings): void => write(HOLDINGS_KEY, holdings);

/** The system's colour scheme, where the browser can tell it. */
export function darkQuery(): MediaQueryList | null {
  return typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
}

export function systemIsDark(): boolean {
  return darkQuery()?.matches ?? false;
}

export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === "dark" || (theme === "system" && systemDark);
}

/** The resolved theme on <html>: `dark` turns Tailwind's dark variant on; `light` holds the light one (index.css). */
export function applyTheme(dark: boolean, root: HTMLElement = document.documentElement): void {
  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
}

/** The interface on <html>, where the thread's stylesheet finds it (thread/styles/tokens.css). */
export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  root.dataset.look = look;
}

/**
 * Open the other interface at the same address: both know every address. The page loads afresh, as each interface is a
 * build of its own parts and stylesheet (main.tsx).
 */
export function openLook(look: Look, reload: () => void = () => window.location.reload()): void {
  saveLook(look);
  reload();
}
