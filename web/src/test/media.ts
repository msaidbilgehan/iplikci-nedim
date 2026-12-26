// The computer's colour scheme and the window's size as a test sets them: jsdom has no matchMedia, so a test that cares
// installs one of these and calls vi.unstubAllGlobals() afterwards.

import { vi } from "vitest";

type Listener = (event: MediaQueryListEvent) => void;

export interface SystemScheme {
  /** The computer turns dark or light, as when the user changes it in the system's settings. */
  set: (dark: boolean) => void;
}

export function stubSystemScheme(dark: boolean): SystemScheme {
  let matches = dark;
  const listeners = new Set<Listener>();
  const query = {
    media: "(prefers-color-scheme: dark)",
    get matches() {
      return matches;
    },
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  };
  vi.stubGlobal("matchMedia", () => query);
  return {
    set: (next) => {
      matches = next;
      for (const listener of listeners) {
        listener({ matches } as MediaQueryListEvent);
      }
    },
  };
}

const EM = 16;

/** A window of a size in pixels: matchMedia answers the width, height and pointer queries the interface asks. */
export function stubWindow(width: number, height = 900, pointer: "fine" | "coarse" = "fine"): void {
  const holds = (query: string): boolean =>
    [...query.matchAll(/\(([a-z-]+):\s*([^)]+)\)/g)].every(([, name = "", value = ""]) => {
      const pixels = Number.parseFloat(value) * (value.endsWith("em") ? EM : 1);
      switch (name) {
        case "min-width":
          return width >= pixels;
        case "max-width":
          return width <= pixels;
        case "min-height":
          return height >= pixels;
        case "max-height":
          return height <= pixels;
        case "pointer":
          return value === pointer;
        default:
          return false;
      }
    });
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: holds(media),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
