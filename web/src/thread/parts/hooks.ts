// What the thread's parts need of the browser: a media query, a box's width, how wide words are, and where the focus
// goes when a form that stood in its place goes away.

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

/** The wide window: the places stand in the head, the thread lies, and what is chosen opens beside its list. */
export const WIDE = "(min-width: 52.5em)";
/** Room for the larger thread. */
const ROOMY = "(min-height: 48em) and (min-width: 82em)";
/** A sharp screen draws thinner strands. */
const FINE = "(min-resolution: 1.5dppx)";

/** Whether a media query holds, now and later; false where the browser cannot tell. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const media = typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
      media?.addEventListener("change", changed);
      return () => media?.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query)?.matches ?? false);
}

export const useWide = (): boolean => useMedia(WIDE);
/** Nothing can be dropped on the window with a finger. */
export const useTouch = (): boolean => useMedia("(pointer: coarse)");

export interface Room {
  isRoomy: boolean;
  pitch: number; // from one strand to the next, in pixels
}

export function useRoom(): Room {
  const isRoomy = useMedia(ROOMY);
  const isFine = useMedia(FINE);
  return { isRoomy, pitch: isRoomy || !isFine ? 2 : 1.5 };
}

/** An element and its width, measured again as it changes. */
export function useBox<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) {
      return undefined;
    }
    const measure = (): void => setWidth(box.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

/** Whether the typeface has come, so that words can be measured. */
export function useTypeface(): boolean {
  const [isHere, setHere] = useState(false);
  useEffect(() => {
    let isOn = true;
    void document.fonts?.ready.then(() => {
      if (isOn) {
        setHere(true);
      }
    });
    return () => {
      isOn = false;
    };
  }, []);
  return isHere;
}

let pen: CanvasRenderingContext2D | null | undefined;

/** How wide words are, so that labels can keep out of each other's way. */
export function wordWidth(text: string, size = 15, weight = 500): number {
  if (pen === undefined) {
    pen = typeof CanvasRenderingContext2D === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (!pen) {
    return text.length * size * 0.55;
  }
  pen.font = `${weight} ${size}px Rubik, sans-serif`;
  return pen.measureText(text).width;
}

/** What gets the focus back when a form that stood in its place goes. */
export function useGiveBack<T extends HTMLElement>(isOpen: boolean): RefObject<T | null> {
  const place = useRef<T>(null);
  const was = useRef(isOpen);
  useEffect(() => {
    if (was.current && !isOpen) {
      place.current?.focus({ preventScroll: true });
    }
    was.current = isOpen;
  }, [isOpen]);
  return place;
}

const HEAD = 64; // the head's height, which stands over the page

/** What was chosen on another page comes into view once its list is there; a press in the list itself moves nothing. */
export function useShown(chosen: string, isThere: boolean): void {
  const wanted = useRef(chosen);
  useEffect(() => {
    if (!wanted.current || !isThere) {
      return;
    }
    wanted.current = "";
    const line = document.querySelector(".list a[aria-current]");
    const place = line?.getBoundingClientRect();
    if (line && place && (place.top < HEAD || place.bottom > window.innerHeight)) {
      line.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }, [isThere]);
}
