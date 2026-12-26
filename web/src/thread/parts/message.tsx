// What was done, said once at the bottom of the window, with a way to take it back; and news for those who do not see
// the screen. It stays until it is closed, the next one comes or the person goes on to another page.

import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { Icon } from "./Icon";

interface Said {
  id: number;
  text: string;
  since: number;
  undo?: (() => Promise<unknown>) | undefined;
}

const NEWS = "haberler"; // the polite live region's id
const FRESH_MS = 3_000; // what was said a moment ago belongs to the page that opens now

let said: Said | null = null;
let count = 0;
const listeners = new Set<() => void>();

function set(next: Said | null): void {
  said = next;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tell people who do not see the screen what changed by itself. */
export function announce(text: string): void {
  const news = document.getElementById(NEWS);
  if (!news) {
    return;
  }
  news.textContent = "";
  window.setTimeout(() => {
    news.textContent = text;
  }, 60); // a region emptied and filled at once is not read again
}

/** What went wrong, in the service's words. */
export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Say what was done and offer to take it back; a way back that fails is told in the same place. */
export function say(text: string, undo?: () => Promise<unknown>): void {
  count += 1;
  set({ id: count, text, since: Date.now(), undo });
  announce(text);
}

/** Another page opened: what was said for the last one goes, what was said a moment ago stays. */
export function leaveSaid(): void {
  if (said && Date.now() - said.since > FRESH_MS) {
    set(null);
  }
}

/** The one message at the bottom, and the live region the news are read from. */
export function Message() {
  const { t } = useTranslation("frame");
  const message = useSyncExternalStore(subscribe, () => said);
  const leave = (): void => {
    set(null);
    document.getElementById("main")?.focus({ preventScroll: true });
  };
  const takeBack = async (undo: () => Promise<unknown>): Promise<void> => {
    leave();
    try {
      await undo();
    } catch (error) {
      say(t("message.undoFailed", { error: reasonOf(error) }));
    }
  };
  return (
    <>
      <p id={NEWS} className="sr" aria-live="polite" />
      {message ? (
        <section className="message" aria-label={t("message.label")} key={message.id}>
          <span>{message.text}</span>
          {message.undo ? (
            <button type="button" onClick={() => message.undo && void takeBack(message.undo)}>
              {t("message.undo")}
            </button>
          ) : null}
          <button type="button" aria-label={t("message.close")} onClick={leave}>
            <Icon name="close" size={18} />
          </button>
        </section>
      ) : null}
    </>
  );
}
