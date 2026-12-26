// A question answered: it goes from the list at once, what was done is said, and the message takes it back. The answer
// is kept by the service under the question's key (F24), so another browser finds it answered too.

import { useTranslation } from "react-i18next";

import { useIgnoreTodo } from "../../api/queries";
import { reasonOf, say } from "../parts/message";

export interface Answering {
  keys: readonly string[]; // the question's keys
  onGone: (isGone: boolean) => void; // it leaves the list, or comes back to it
}

/** What a question settled by what was done, not by its key, passes as its keys. */
export const NO_KEYS: readonly string[] = [];

interface Done {
  said: string;
  first?: () => Promise<unknown>; // what is done besides, before it is settled
  undo?: () => Promise<unknown>;
  isTyped?: boolean; // the answer was written: it stays before the user's eyes until the service has it
}

export function useAnswer({ keys, onGone }: Answering): (done: Done) => void {
  const { t } = useTranslation("asks");
  const settle = useIgnoreTodo();
  const settled = async (ignored: boolean): Promise<void> => {
    if (keys.length > 0) {
      await settle.mutateAsync({ keys: [...keys], ignored });
    }
  };
  // Promises, not the mutations' own callbacks: the question has left the page by the time the service answers.
  const run = async ({ said, first, undo, isTyped = false }: Done): Promise<void> => {
    if (!isTyped) {
      onGone(true);
    }
    try {
      await first?.();
      await settled(true);
    } catch (error) {
      onGone(false);
      say(t("failed", { error: reasonOf(error) }));
      return;
    }
    if (isTyped) {
      onGone(true); // once: leaving opens the next question, which another may have taken the place of by now
    }
    say(said, async () => {
      onGone(false); // the service lists it again only once both are taken back
      await settled(false); // first: were this to fail after the other, what was done would be undone and not asked again
      await undo?.();
    });
  };
  return (done) => void run(done);
}
