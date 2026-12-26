// One movement: what it was, what it counts as and why, its line in the bank's own document, the earlier ones of the
// same place, a note. What is asked for now and then is folded at its end (Extras.tsx).

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useCorrection, useMovesSummary, useTransaction, useTransactions } from "../../api/queries";
import type { Row, TransactionDetail } from "../../api/types";
import { RowPreview } from "../../components/documents/RowPreview";
import { withRow } from "../../components/transactions/query";
import { hrefOf } from "../../lib/links";
import { dayFull, dayName, dayShort } from "../lib/days";
import { exact, tl, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { Name, Sub } from "../parts/Heading";
import { useGiveBack } from "../parts/hooks";
import { Line } from "../parts/Line";
import { say } from "../parts/message";
import { Waiting } from "../parts/Waiting";
import { Counted } from "./Counted";
import { Extras } from "./Extras";
import { isOwn, nameOf } from "./names";

const BARS = 12;

interface DetailProps {
  fingerprint: string;
  params: URLSearchParams; // the list's address, to which another row's is added
  today: string;
}

export function Detail({ fingerprint, params, today }: DetailProps) {
  const { t } = useTranslation("moves");
  const detail = useTransaction(fingerprint);
  const found = detail.data;
  if (!found) {
    return detail.isError ? <p className="calm">{t("row.gone")}</p> : <Waiting query={detail} />;
  }
  const { row, why, parts, printed, told } = found;
  const to = (other: Row): string => `?${withRow(params, other.fingerprint).toString()}`;
  return (
    <article className="move" key={row.fingerprint}>
      <header>
        <Name>{nameOf(row, t, why.pair?.account.label)}</Name>
        <p className="big">
          {row.direction === "in" ? "+" : ""}
          {exact(row.amount)}
        </p>
        <p>
          {dayFull(row.day, today)}. {accountName(row.account.label)}.
          {row.installment ? ` ${t("row.installment", { part: row.installment })}` : ""}
          {row.original ? ` ${t("row.original", { amount: row.original })}` : ""}
        </p>
      </header>
      <Counted found={found} />
      {parts.length > 0 ? (
        <section>
          <Sub>{t("row.parts")}</Sub>
          <ol className="rows tight">
            {parts.map((part) => (
              <Line key={part.fingerprint} to={null} name={part.category} amount={part.amount} />
            ))}
          </ol>
        </section>
      ) : null}
      {why.pair ? (
        <section>
          <Sub>{t(isOwn(row) ? "row.pair" : "row.like")}</Sub>
          <ol className="rows tight">
            <Line
              to={to(why.pair)}
              name={accountName(why.pair.account.label)}
              when={dayShort(why.pair.day, today)}
              amount={why.pair.amount}
              incoming={why.pair.direction === "in"}
              hasTally={false}
            />
          </ol>
        </section>
      ) : null}
      <section className="proof">
        <Sub>{t("row.proof")}</Sub>
        {printed ? (
          <RowPreview printed={printed} fingerprint={row.split_of || row.fingerprint} />
        ) : (
          <p className="calm">{t("row.noProof")}</p>
        )}
        {told
          .filter((one) => one.printed && one.printed.document !== printed?.document)
          .map((one) => (
            <p key={one.fingerprint} className="small">
              {t("row.told")}:{" "}
              <Link to={hrefOf({ screen: "document", id: one.printed?.document ?? "", query: {} }) ?? "/belgeler"}>
                {one.printed?.name}
              </Link>
            </p>
          ))}
      </section>
      <Earlier row={row} params={params} today={today} />
      {found.correctable ? <Note key={found.annotation?.note} found={found} fingerprint={fingerprint} /> : null}
      <Extras found={found} fingerprint={fingerprint} />
    </article>
  );
}

/** The movements of the same place: by its name where the rules know it, else by the words it was printed with. */
function alikeQuery(row: Row): URLSearchParams {
  return new URLSearchParams(row.merchant ? { merchant: row.merchant } : { q: `"${row.title.replaceAll('"', "")}"` });
}

/** How often before, and the last amounts side by side, this one dark. */
function Earlier({ row, params, today }: { row: Row; params: URLSearchParams; today: string }) {
  const { t } = useTranslation("moves");
  const query = alikeQuery(row);
  const { data } = useTransactions(`${query.toString()}&limit=${BARS}`);
  const all = useMovesSummary(query.toString()).data?.all;
  if (!data || !all || data.totals.count < 2) {
    return null;
  }
  const sum = Math.abs(data.totals.money_out.minor - data.totals.money_in.minor);
  const bars = [...data.rows].reverse();
  return (
    <section>
      <Sub>{t("row.earlier")}</Sub>
      <p>
        {t("row.earlierText", { count: data.totals.count, amount: whole(tl(sum)) })}{" "}
        <Link to={`?${withRow(query, params.get("satir")).toString()}`}>{t("row.earlierAll")}</Link>
      </p>
      <Bars rows={bars} now={row.fingerprint} today={today} />
    </section>
  );
}

const BAR = 22; // the width a bar and the room beside it take
const TALL = 44;
const LINES = [2, 5, 8, 11, 14];

function Bars({ rows, now, today }: { rows: readonly Row[]; now: string; today: string }) {
  const { t } = useTranslation("moves");
  const most = Math.max(1, ...rows.map((row) => row.amount.minor));
  const width = rows.length * BAR;
  const list = rows.map((row) => `${dayName(row.day, today)} ${whole(row.amount)}`).join(", ");
  return (
    <svg
      className="past"
      viewBox={`0 0 ${width} ${TALL + 4}`}
      width={width}
      height={TALL + 4}
      role="img"
      aria-label={t("row.earlierBars", { count: rows.length, list })}
    >
      {rows.map((row, i) => {
        const height = Math.max(3, (row.amount.minor / most) * TALL);
        return (
          <path
            key={row.fingerprint}
            className={row.fingerprint === now || row.split_of === now ? "now" : ""}
            d={LINES.map((x) => `M${i * BAR + x} ${TALL + 3}V${TALL + 3 - height}`).join("")}
          />
        );
      })}
    </svg>
  );
}

function Note({ found, fingerprint }: { found: TransactionDetail; fingerprint: string }) {
  const { t } = useTranslation("moves");
  const kept = found.annotation?.note ?? "";
  const correction = useCorrection(fingerprint);
  const [draft, setDraft] = useState<string | null>(null);
  const back = useGiveBack<HTMLButtonElement>(draft !== null);
  if (draft === null) {
    return (
      <p className="note">
        {kept ? <span>{t("row.note", { note: kept })}</span> : null}
        <button
          ref={back}
          type="button"
          className="link"
          aria-label={kept ? `${t("row.noteChange")}: ${t("row.noteLabel")}` : undefined}
          onClick={() => setDraft(kept)}
        >
          {t(kept ? "row.noteChange" : "row.noteAdd")}
        </button>
      </p>
    );
  }
  const save = (event: FormEvent): void => {
    event.preventDefault();
    const note = draft.trim();
    setDraft(null);
    if (note !== kept) {
      void correction
        .mutateAsync({ note })
        .then(() => say(t(note ? "row.noteSaved" : "row.noteGone"), () => correction.mutate({ note: kept })))
        .catch((error: unknown) =>
          say(t("row.failed", { error: error instanceof Error ? error.message : String(error) })),
        );
    }
  };
  return (
    <form className="form" onSubmit={save}>
      <label>
        {t("row.noteLabel")}
        <textarea
          autoFocus
          rows={2}
          value={draft}
          maxLength={500}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => (event.key === "Escape" ? setDraft(null) : undefined)}
        />
      </label>
      <div className="buttons">
        <button type="submit" className="button main">
          {t("row.save")}
        </button>
        <button type="button" className="button" onClick={() => setDraft(null)}>
          {t("row.cancel")}
        </button>
      </div>
    </form>
  );
}
