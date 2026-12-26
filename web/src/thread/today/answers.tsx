// The answers to each kind of question (asks.ts), the usual one first. What an answer does is said when it is done
// (useAnswer.ts), so none of them asks "Emin misiniz?".

import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useCorrection, useSetIdentity, useSettings, useTakeBack } from "../../api/queries";
import type { HandMove, IncomeCandidate, Question, Row, RuleChange, RuleEdit, Series, TodoItem } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { possessiveLocative } from "../../lib/turkish";
import { dayName, dayShort, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { exact, whole } from "../lib/money";
import { accountName, shortName } from "../lib/names";
import { NoRule, useLearn, useRuleEdit, useRuleUndo } from "../lib/useRuleEdit";
import { Categories } from "../parts/Categories";
import { Line } from "../parts/Line";
import { type Answering, NO_KEYS, useAnswer } from "./useAnswer";

const MOVES = "/islemler";
/** "3’ünde", of every month. */
const onDate = (day: number): string => `${day}${possessiveLocative(day).replace("'", "’")}`;
const rowAt = (row: Row): string => `${MOVES}?satir=${encodeURIComponent(row.fingerprint)}`;
/** A place's movements: its name searched as it is written, a comma in it included. */
export const movesOf = (name: string): string => `${MOVES}?${new URLSearchParams({ q: `"${name}"` }).toString()}`;

const LONGEST_NAME = 100; // as the service takes it

/** How the banks write the user's name: money between their own accounts is known by it. */
export function NameAnswer({ onGone }: Answering) {
  const { t } = useTranslation("asks");
  const answer = useAnswer({ keys: NO_KEYS, onGone });
  const companies = useSettings().data?.business_names;
  const identity = useSetIdentity();
  const [name, setName] = useState("");
  const id = useId();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const said = name.trim().replace(/\s+/g, " ");
    if (!said || !companies) {
      return;
    }
    const keep = (names: string[]) => () => identity.mutateAsync({ names, business_names: companies });
    answer({ said: t("name.done", { name: said }), first: keep([said]), undo: keep([]), isTyped: true });
  };
  return (
    <form className="form" onSubmit={submit}>
      <p>{t("name.text")}</p>
      <label htmlFor={id}>
        {t("name.label")}
        <input
          id={id}
          type="text"
          autoComplete="name"
          maxLength={LONGEST_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="buttons">
        <button type="submit" className="button main" disabled={!name.trim() || !companies || identity.isPending}>
          {t("name.save")}
        </button>
      </div>
    </form>
  );
}

interface DueProps extends Answering {
  due: HandMove;
  today: string;
}

export function DueAnswer({ due, today, ...answering }: DueProps) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const card = shortName(due.title);
  const to = due.link ? hrefOf(due.link) : null;
  const day = due.late ?? due.day;
  const said = [
    due.minimum
      ? t("due.whole", { amount: exact(due.whole ?? due.amount), least: exact(due.minimum) })
      : t("due.wholeOnly", { amount: exact(due.whole ?? due.amount) }),
    due.whole ? t("due.usual", { amount: exact(due.amount) }) : "",
    due.late
      ? t("due.late", { day: onDay(day, today) })
      : due.minimum
        ? t("due.interest", { day: withEnding(dayName(day, today), "den") })
        : "",
    t("due.settles"),
  ];
  return (
    <>
      <p>{said.filter(Boolean).join(" ")}</p>
      <div className="buttons">
        <button type="button" className="button main" onClick={() => answer({ said: t("due.done", { card }) })}>
          {t("due.paid")}
        </button>
        {to ? (
          <Link className="button" to={to}>
            {due.kind === "card" ? t("due.open") : t("due.openBill")}
          </Link>
        ) : null}
      </div>
    </>
  );
}

type Alert = NonNullable<Question["alert"]>;

/** Where what stopped is started again. */
const MENDED_AT: Partial<Record<Alert["kind"], string>> = {
  mail_stopped: "/ayarlar?acik=eposta",
  bridge_silent: "/kurulum/eklenti",
  backup_failed: "/ayarlar?acik=yedek",
  sync_failed: "/ayarlar?acik=esitleme",
};

export function StoppedAnswer({ alert, ...answering }: Answering & { alert: Alert }) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const to = MENDED_AT[alert.kind] ?? hrefOf(alert.link);
  return (
    <>
      <p>{alert.text}</p>
      <div className="buttons">
        {to ? (
          <Link className="button main" to={to}>
            {t("stopped.open")}
          </Link>
        ) : null}
        <button type="button" className="button" onClick={() => answer({ said: t("stopped.done") })}>
          {t("stopped.later")}
        </button>
      </div>
    </>
  );
}

/** Tag a row as one a refund is awaited for, and take the tag off again (F24: asked about after 15 days). */
function useAwaitRefund(row: Row, tag: string) {
  const correction = useCorrection(row.fingerprint);
  const others = row.tags.filter((one) => one !== tag);
  return {
    first: () => correction.mutateAsync({ tags: [...others, tag] }),
    undo: () => correction.mutateAsync({ tags: others }),
  };
}

/** A rule written as an answer, and that one change taken back. */
function useRuleAnswer(): (rule: RuleEdit) => { first: () => Promise<unknown>; undo: () => Promise<unknown> } {
  const edit = useRuleEdit();
  const takeBack = useRuleUndo();
  return (rule) => {
    let change: RuleChange | null = null;
    return {
      first: async () => {
        change = await edit.mutateAsync(rule);
      },
      undo: async () => {
        if (change) {
          await takeBack.mutateAsync(change);
        }
      },
    };
  };
}

interface AfterCancelProps extends Answering {
  series: Series;
  row: Row;
  today: string;
  tag: string;
}

export function AfterCancelAnswer({ series, row, today, tag, ...answering }: AfterCancelProps) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const refund = useAwaitRefund(row, tag);
  const rule = useRuleAnswer();
  const payee = shortName(series.payee);
  const goesOn = (): void =>
    answer({
      said: t("afterCancel.doneAgain", { payee }),
      ...rule({ action: "not_ended", merchant: series.payee }),
    });
  return (
    <>
      <p>
        {t("afterCancel.text", {
          day: dayName(row.day, today),
          account: accountName(row.account.label),
          amount: exact(row.amount),
        })}
      </p>
      <div className="buttons">
        <button type="button" className="button main" onClick={() => answer({ said: t("refund.asked"), ...refund })}>
          {t("afterCancel.refund")}
        </button>
        <button type="button" className="button" onClick={goesOn}>
          {t("afterCancel.again")}
        </button>
      </div>
    </>
  );
}

interface RowsProps extends Answering {
  rows: readonly Row[];
  today: string;
  tag: string;
}

function Rows({ rows, today }: { rows: readonly Row[]; today: string }) {
  return (
    <ol className="rows tight">
      {rows.map((row) => (
        <Line
          key={row.fingerprint}
          to={rowAt(row)}
          when={dayShort(row.day, today)}
          name={row.description || row.title}
          amount={row.amount}
          incoming={row.direction === "in"}
          hasTally={false}
        />
      ))}
    </ol>
  );
}

export function TwiceAnswer({ rows, today, tag, ...answering }: RowsProps & { rows: readonly [Row, ...Row[]] }) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const refund = useAwaitRefund(rows.at(-1) ?? rows[0], tag);
  return (
    <>
      <Rows rows={rows} today={today} />
      <div className="buttons">
        <button type="button" className="button main" onClick={() => answer({ said: t("twice.done") })}>
          {rows.length === 2 ? t("twice.rightTwo") : t("twice.right")}
        </button>
        <button type="button" className="button" onClick={() => answer({ said: t("refund.asked"), ...refund })}>
          {t("twice.wrong")}
        </button>
      </div>
    </>
  );
}

interface RefundProps extends RowsProps {
  rows: readonly [Row, ...Row[]];
  notedAt: string; // when the wait began
}

/** The refund asked for: it came, or is still awaited. The first row is the payment, the second its refund. */
export function RefundAnswer({ rows, today, tag, notedAt, ...answering }: RefundProps) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const [paid, back] = rows;
  const awaited = useAwaitRefund(paid, tag);
  const takeBack = useTakeBack();
  // The wait goes on from the day it began, not from now: the question is there again.
  const again = { fingerprint: paid.fingerprint, category: null, tags: paid.tags, updated_at: notedAt };
  const over = (said: string): void =>
    answer({ said, first: awaited.undo, undo: () => takeBack.mutateAsync([again]) });
  return (
    <>
      <p>{back ? t("refund.textBack", { day: onDay(back.day, today) }) : t("refund.text")}</p>
      <Rows rows={rows} today={today} />
      <div className="buttons">
        {back ? (
          <button type="button" className="button main" onClick={() => over(t("refund.doneBack"))}>
            {t("refund.ok")}
          </button>
        ) : (
          <>
            <button type="button" className="button main" onClick={() => over(t("refund.doneBack"))}>
              {t("refund.came")}
            </button>
            <button type="button" className="button" onClick={() => answer({ said: t("refund.waitDone") })}>
              {t("refund.wait")}
            </button>
            <button type="button" className="button" onClick={() => over(t("refund.done"))}>
              {t("refund.drop")}
            </button>
          </>
        )}
      </div>
    </>
  );
}

export function IncomeAnswer({ candidate, ...answering }: Answering & { candidate: IncomeCandidate }) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const rule = useRuleAnswer();
  const { payee, amount, day } = candidate;
  const declare = (): void =>
    answer({
      said: t("income.done", { payee: shortName(payee), day: onDate(day), amount: whole(amount) }),
      ...rule({
        action: "income",
        merchant: payee,
        amount: (amount.minor / 100).toFixed(2),
        currency: amount.currency,
        day,
      }),
    });
  return (
    <>
      <p>{t("income.text")}</p>
      <div className="buttons">
        <button type="button" className="button main" onClick={declare}>
          {t("income.yes")}
        </button>
        <button type="button" className="button" onClick={() => answer({ said: t("income.doneNo") })}>
          {t("income.no")}
        </button>
      </div>
    </>
  );
}

/** A place no rule knows: what it counts as, from now on. */
export function WhatAnswer({ todo, ...answering }: Answering & { todo: TodoItem }) {
  const { t } = useTranslation("asks");
  const answer = useAnswer(answering);
  const learn = useLearn();
  const takeBack = useRuleUndo();
  const place = todo.target || todo.title;
  const teach = (category: string): void => {
    let change: RuleChange | null = null;
    answer({
      said: t("what.done", { place, category }),
      first: async () => {
        try {
          change = await learn.mutateAsync({ merchant: place, category });
        } catch (error) {
          throw error instanceof NoRule ? new Error(t("what.noRule")) : error;
        }
      },
      undo: async () => {
        if (change) {
          await takeBack.mutateAsync(change);
        }
      },
    });
  };
  const to = todo.link ? hrefOf(todo.link) : null;
  return (
    <>
      <p>{t("what.text")}</p>
      <Categories label={t("what.title", { place })} onPick={teach} />
      <div className="buttons">
        {to ? (
          <Link className="link" to={to}>
            {t("what.show")}
          </Link>
        ) : null}
        <button
          type="button"
          className="link"
          onClick={() => answer({ said: t("papers.left", { count: 1 }) })}
        >
          {t("what.leave")}
        </button>
      </div>
    </>
  );
}
