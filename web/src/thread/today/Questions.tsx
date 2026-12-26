// What waits for the person (F24), the most pressing first: one question open at a time, and answering it opens the
// next. The rest settles by itself.

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useQuestions } from "../../api/queries";
import type { HandMove } from "../../api/types";
import { dayName, monthName, near } from "../lib/days";
import { exact, sum, whole } from "../lib/money";
import { accountName, shortName } from "../lib/names";
import { Waiting } from "../parts/Waiting";
import {
  AfterCancelAnswer,
  DueAnswer,
  IncomeAnswer,
  NameAnswer,
  RefundAnswer,
  StoppedAnswer,
  TwiceAnswer,
  WhatAnswer,
} from "./answers";
import { type Ask, asksOf, type PaperKind } from "./asks";
import { PapersAnswer } from "./PapersAnswer";
import type { Answering } from "./useAnswer";

const FEW = 6;
const HEADING = "bekleyen"; // the phone's headline leads here (Headline.tsx)
const LIST = "/yapilacaklar";

/** The questions as asked, without those answered a moment ago. */
export function useAsks(): { asks: Ask[]; tag: string; query: ReturnType<typeof useQuestions>; gone: Gone } {
  const query = useQuestions();
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const asks = useMemo(() => asksOf(query.data?.items ?? []).filter((ask) => !ids.has(ask.id)), [query.data, ids]);
  const gone: Gone = (id, isGone) =>
    setIds((was) => new Set(isGone ? [...was, id] : [...was].filter((one) => one !== id)));
  return { asks, tag: query.data?.refund_tag ?? "", query, gone };
}

type Gone = (id: string, isGone: boolean) => void;

interface QuestionsProps {
  found: ReturnType<typeof useAsks>;
  today: string;
}

export function Questions({ found, today }: QuestionsProps) {
  const { t } = useTranslation("asks");
  const { asks, tag, query, gone } = found;
  const [open, setOpen] = useState<string | null>(null);
  const [isAll, setAll] = useState(false);
  const goTo = useRef<string | null>(null); // the answered one goes, and the focus must not go with it
  useEffect(() => {
    if (goTo.current) {
      document.getElementById(goTo.current)?.focus({ preventScroll: true });
      goTo.current = null;
    }
  });
  if (!query.data) {
    return (
      <section>
        <Waiting query={query} />
      </section>
    );
  }
  const shown = isAll ? asks : asks.slice(0, FEW);
  const next = (id: string, isGone: boolean): void => {
    if (isGone) {
      const at = asks.findIndex((ask) => ask.id === id);
      const then = asks[at + 1]?.id ?? asks[at - 1]?.id ?? null;
      setOpen(then);
      goTo.current = then ?? HEADING;
    }
    gone(id, isGone);
  };
  return (
    <section aria-labelledby={HEADING} className="needs">
      <h2 id={HEADING} tabIndex={-1}>
        {t("title", { count: asks.length })}
      </h2>
      {asks.length === 0 ? <p className="calm">{t("none")}</p> : null}
      <ul>
        {shown.map((ask) => (
          <li key={ask.id} className={open === ask.id ? "open" : undefined}>
            <h3>
              <button
                type="button"
                id={ask.id}
                aria-expanded={open === ask.id}
                onClick={() => setOpen(open === ask.id ? null : ask.id)}
              >
                <Title ask={ask} today={today} />
              </button>
            </h3>
            {open === ask.id ? (
              <div className="answer">
                <Answer ask={ask} today={today} tag={tag} keys={ask.keys} onGone={(isGone) => next(ask.id, isGone)} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {asks.length > shown.length ? (
        <button
          type="button"
          className="button"
          onClick={() => {
            setAll(true);
            goTo.current = asks[shown.length]?.id ?? null;
          }}
        >
          {t("more", { count: asks.length - shown.length })}
        </button>
      ) : null}
      {asks.some((ask) => ask.todos.length > 0) ? (
        <p className="after small">
          <Link to={LIST}>{t("all")}</Link>
        </p>
      ) : null}
    </section>
  );
}

interface AskProps {
  ask: Ask;
  today: string;
}

/** The question in a few words, and what it is about beside it. */
function Title({ ask, today }: AskProps) {
  const [title, hint] = useTitle(ask, today);
  return (
    <>
      <span>{title}</span>
      {hint ? <small>{hint}</small> : null}
    </>
  );
}

function useTitle({ kind, question, todos }: Ask, today: string): [title: string, hint: string] {
  const { t } = useTranslation("asks");
  const { due, alert, series, rows, income } = question;
  const [row, back] = rows;
  switch (kind) {
    case "name":
      return [t("name.title"), t("name.hint")];
    case "due":
      return due ? titleOfDue(due, today, t) : ["", ""];
    case "stopped":
      return [alert?.title ?? "", t("stopped.hint")];
    case "after_cancel":
      return series && row
        ? [
            t("afterCancel.title", { payee: shortName(series.payee) }),
            t("afterCancel.hint", { day: dayName(row.day, today), amount: exact(row.amount) }),
          ]
        : ["", ""];
    case "twice":
      return row
        ? [
            rows.length === 2
              ? t("twice.title", { place: shortName(row.title) })
              : t("twice.titleMany", { place: shortName(row.title), count: rows.length }),
            t("twice.hint", { day: dayName(row.day, today), count: rows.length, amount: whole(row.amount) }),
          ]
        : ["", ""];
    case "refund":
      return row
        ? [
            t(back ? "refund.titleBack" : "refund.title", { place: shortName(row.title) }),
            t("refund.hint", { day: dayName(row.day, today), amount: whole(row.amount) }),
          ]
        : ["", ""];
    case "income":
      return income
        ? [
            t("income.title", { payee: shortName(income.payee) }),
            t("income.hint", { month: monthName(income.month, today), amount: whole(income.amount) }),
          ]
        : ["", ""];
    case "what": {
      const [todo] = todos;
      const amount = todo?.amount;
      return [t("what.title", { place: todo?.target || todo?.title }), amount ? t("what.hint", { amount: whole(amount) }) : ""];
    }
    case "papers": {
      const [todo] = todos;
      const amounts = todos.flatMap((one) => (one.amount ? [one.amount] : []));
      return [
        todo ? t(`papers.${todo.kind as PaperKind}`, { count: todos.length, title: accountName(todo.title) }) : "",
        amounts.length === todos.length ? whole(sum(amounts)) : "",
      ];
    }
  }
}

type Translate = ReturnType<typeof useTranslation<"asks">>["t"];

/** When a payment is due, or was; with what is asked in all, and the least of it. */
function titleOfDue(due: HandMove, today: string, t: Translate): [title: string, hint: string] {
  const card = shortName(due.title);
  const asked = {
    amount: whole(due.whole ?? due.amount),
    least: due.minimum ? whole(due.minimum) : "",
  };
  return [
    due.late ? t("due.titleLate", { card, day: dayName(due.late, today) }) : t("due.title", { card, day: near(due.day, today) }),
    due.minimum ? t("due.hintLeast", asked) : t("due.hint", asked),
  ];
}

function Answer({ ask, today, tag, ...answering }: AskProps & Answering & { tag: string }) {
  const { due, alert, series, rows, income } = ask.question;
  const [row, ...others] = rows;
  switch (ask.kind) {
    case "name":
      return <NameAnswer {...answering} />;
    case "due":
      return due ? <DueAnswer due={due} today={today} {...answering} /> : null;
    case "stopped":
      return alert ? <StoppedAnswer alert={alert} {...answering} /> : null;
    case "after_cancel":
      return series && row ? (
        <AfterCancelAnswer series={series} row={row} today={today} tag={tag} {...answering} />
      ) : null;
    case "twice":
      return row ? <TwiceAnswer rows={[row, ...others]} today={today} tag={tag} {...answering} /> : null;
    case "refund":
      return row ? (
        <RefundAnswer
          rows={[row, ...others]}
          today={today}
          tag={tag}
          notedAt={ask.question.noted_at}
          {...answering}
        />
      ) : null;
    case "income":
      return income ? <IncomeAnswer candidate={income} {...answering} /> : null;
    case "what":
      return ask.todos[0] ? <WhatAnswer todo={ask.todos[0]} {...answering} /> : null;
    case "papers":
      return <PapersAnswer todos={ask.todos} {...answering} />;
  }
}
