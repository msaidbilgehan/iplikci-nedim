// A new page opens at its top with the focus on it, as a page does; going back finds the old place and the link that
// was pressed there. A filter, or another thing chosen beside its list, is no new page (places.ts: pageOf).

import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";

import { leaveSaid } from "../parts/message";

interface Kept {
  top: number;
  link: string | null; // the address of the link pressed there
}

const kept = new Map<string, Kept>(); // by the history entry's own key, for as long as the app is open

export function usePageStart(page: string): void {
  const { key } = useLocation();
  const type = useNavigationType();
  const was = useRef(page);
  useLayoutEffect(() => {
    if (was.current !== page) {
      was.current = page;
      const place = type === "POP" ? kept.get(key) : undefined;
      window.scrollTo(0, place?.top ?? 0);
      const pressed = place?.link
        ? document.querySelector<HTMLElement>(`#main a[href="${CSS.escape(place.link)}"]`)
        : null;
      (pressed ?? document.getElementById("main"))?.focus({ preventScroll: true });
      leaveSaid();
    }
    const press = (event: MouseEvent): void => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      kept.set(key, { top: window.scrollY, link: link?.getAttribute("href") ?? null });
    };
    const scroll = (): void => {
      kept.set(key, { top: window.scrollY, link: kept.get(key)?.link ?? null });
    };
    document.addEventListener("click", press, true);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      document.removeEventListener("click", press, true);
      window.removeEventListener("scroll", scroll);
    };
  }, [key, page, type]);
}
