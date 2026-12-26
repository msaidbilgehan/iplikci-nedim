// A question answered: it goes from the list at once, what was done is said, and the message takes it back. The answer
// is kept by the service under the question's key (F24), so another browser finds it answered too.

import { useTranslation } from "react-i18next";

import { useIgnoreTodo } from "../../api/queries";
import { say } from "../parts/message";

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
}

export function useAnswer({ keys, onGone }: Answering): (done: Done) => void {
  const { t } = useTranslation("asks");
  const settle = useIgnoreTodo();
  const settled = async (ignored: boolean): Promise<void> => {
    if (keys.length > 0) {
      await settle.mutateAsync({ keys: [...keys], ignored });
    }
  };
  const fail = (error: unknown): void => {
    onGone(false);
    say(t("failed", { error: error instanceof Error ? error.message : String(error) }));
  };
  // Promises, not the mutations' own callbacks: the question has left the page by the time the service answers.
  return ({ said, first, undo }) => {
    onGone(true);
    const takeBack = (): void => {
      onGone(false);
      void Promise.all([undo?.(), settled(false)]).catch(fail);
    };
    void (first?.() ?? Promise.resolve())
      .then(() => settled(true))
      .then(() => say(said, takeBack))
      .catch(fail);
  };
}
