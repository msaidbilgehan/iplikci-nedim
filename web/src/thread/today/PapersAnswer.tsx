// The to-dos about papers, one kind together (asks.ts): what each is about in the service's words, where it is shown,
// and what can be done with it here: add the missing document, read one again, or give Claude the question.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useReparse } from "../../api/queries";
import type { TodoItem } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { addDocument } from "../frame/AddSheet";
import { unreadOf } from "../papers/names";
import { reasonOf, say } from "../parts/message";
import { type Answering, useAnswer } from "./useAnswer";

const SHOWN = 4;
const LIST = "/yapilacaklar";

export function PapersAnswer({ todos, ...answering }: Answering & { todos: readonly TodoItem[] }) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const kind = todos[0]?.kind ?? "missing_documents";
  const isMissing = kind === "missing_documents";
  return (
    <>
      <ul className="plain">
        {todos.slice(0, SHOWN).map((todo) => (
          <Paper key={todo.key} todo={todo} isAlone={todos.length === 1} />
        ))}
      </ul>
      {todos.length > SHOWN ? (
        <p>
          <Link to={`${LIST}?tur=${kind}`}>{t("papers.rest", { count: todos.length - SHOWN })}</Link>
        </p>
      ) : null}
      <div className="buttons">
        {isMissing ? (
          <button type="button" className="button main" onClick={addDocument}>
            {t("papers.add")}
          </button>
        ) : null}
        <button
          type="button"
          className="button"
          onClick={() => answer({ said: t("papers.left", { count: todos.length }) })}
        >
          {t("papers.leave", { count: todos.length })}
        </button>
      </div>
    </>
  );
}

function Paper({ todo, isAlone }: { todo: TodoItem; isAlone: boolean }) {
  const { t } = useTranslation("asks");
  const reparse = useReparse();
  const to = todo.link && todo.actions.includes("open") ? hrefOf(todo.link) : null;
  const read = (): void =>
    void reparse
      .mutateAsync(todo.target)
      .then(({ status }) =>
        say(t(status === "processed" || status === "removed" ? `papers.${status}` : `papers.${unreadOf(status)}`)),
      )
      .catch((error: unknown) => say(t("failed", { error: reasonOf(error) })));
  return (
    <li>
      {to ? <Link to={to}>{todo.title}</Link> : <b>{todo.title}</b>} <span>{todo.detail}</span>
      {todo.actions.includes("reparse") || (isAlone && todo.prompt) ? (
        <p className="buttons">
          {todo.actions.includes("reparse") ? (
            <button type="button" className="link" disabled={reparse.isPending} onClick={read}>
              {reparse.isPending ? t("papers.reparsing") : t("papers.reparse")}
            </button>
          ) : null}
          {isAlone && todo.prompt ? <AskClaude prompt={todo.prompt} /> : null}
        </p>
      ) : null}
    </li>
  );
}

/** The question for Claude on the clipboard; where the browser refuses it, the question itself to copy by hand. */
function AskClaude({ prompt }: { prompt: string }) {
  const { t } = useTranslation("asks");
  const [isShown, setShown] = useState(false);
  const copy = (): void => {
    const show = (): void => setShown(true);
    if (!navigator.clipboard) {
      show();
      return;
    }
    navigator.clipboard.writeText(prompt).then(() => say(t("papers.copied")), show);
  };
  return isShown ? (
    <span>{prompt}</span>
  ) : (
    <button type="button" className="link" onClick={copy}>
      {t("papers.claude")}
    </button>
  );
}
