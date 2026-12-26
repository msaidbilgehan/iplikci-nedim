// The movements found, by month; the day stands once for all of its movements, down the left. Under a month's name
// stands what its documents have yet to add, and a document that is missing. Sorted by amount they are one list.

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { MovesSummary, OpenMonth, Row, Sums } from "../../api/types";
import { withRow } from "../../components/transactions/query";
import { hrefOf } from "../../lib/links";
import { daysBetween, dayShort, edge, monthName, monthOf } from "../lib/days";
import { abs, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { Line } from "../parts/Line";
import { nameOf } from "./names";
import { Pick, type Picking } from "./Several";

const FEW = 2; // the open accounts named under a month; more are counted

interface RowsProps {
  rows: readonly Row[];
  found: MovesSummary | undefined;
  open: readonly OpenMonth[];
  params: URLSearchParams;
  chosen: string; // the fingerprint of the row whose detail is open
  isByDay: boolean;
  picking: Picking | null;
}

export function Rows({ rows, found, open, params, chosen, isByDay, picking }: RowsProps) {
  const today = found?.today ?? "";
  const line = (row: Row, before: Row | undefined) => (
    <RowLine
      key={row.fingerprint}
      row={row}
      today={today}
      isByDay={isByDay}
      isWhenSaid={isByDay && before?.day === row.day}
      to={`?${withRow(params, row.fingerprint).toString()}`}
      isCurrent={row.fingerprint === chosen || (row.split_of !== "" && row.split_of === chosen)}
      picking={picking}
    />
  );
  if (!isByDay) {
    return <ol className="rows dense">{rows.map((row) => line(row, undefined))}</ol>;
  }
  const months = [...new Set(rows.map((row) => monthOf(row.day)))];
  return (
    <div className="month-list">
      {months.map((month) => (
        <section key={month} aria-labelledby={`ay-${month}`}>
          <h2 className="sum" id={`ay-${month}`}>
            <span>{`${monthName(month)} ${month.slice(0, 4)}`}</span>
            <MonthSum
              sums={found?.months.find((one) => one.month === month)?.sums}
              isAside={found?.main === "aside"}
            />
          </h2>
          <StillToCome month={open.find((one) => one.month === month)} />
          <ol className="rows dense">
            {rows.filter((row) => monthOf(row.day) === month).map((row, i, all) => line(row, all[i - 1]))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function MonthSum({ sums, isAside }: { sums: Sums | undefined; isAside: boolean }) {
  const { t } = useTranslation("moves");
  if (isAside && sums && sums.aside.minor !== 0) {
    return (
      <small>{t(sums.aside.minor > 0 ? "list.aside" : "list.drawn", { amount: whole(abs(sums.aside)) })}</small>
    );
  }
  if (!sums || isAside || (sums.went.minor === 0 && sums.came.minor === 0)) {
    return null;
  }
  const { went, came } = sums;
  const said =
    went.minor > 0
      ? t("list.went", { amount: whole(went) })
      : came.minor > 0
        ? t("list.came", { amount: whole(came) })
        : t("list.back", { amount: whole(abs(went)) });
  return <small>{said}</small>;
}

interface RowLineProps {
  row: Row;
  today: string;
  isByDay: boolean; // under its month's name, which has the year
  isWhenSaid: boolean;
  to: string;
  isCurrent: boolean;
  picking: Picking | null;
}

function RowLine({ row, today, isByDay, isWhenSaid, to, isCurrent, picking }: RowLineProps) {
  const { t } = useTranslation("moves");
  const extra = [
    row.installment ? t("list.installment", { part: row.installment }) : "",
    row.split_of ? t("list.part", { number: Number(row.fingerprint.split("-")[1] ?? "1") }) : "",
    row.note,
    row.certainty === "excluded" ? t("list.excluded") : row.certainty === "provisional" ? t("list.provisional") : "",
  ].filter(Boolean);
  const near = today !== "" && daysBetween(row.day, today) >= 0 && daysBetween(row.day, today) <= 1;
  const account = accountName(row.account.label);
  return (
    <Line
      to={to}
      before={picking ? <Pick row={row} picking={picking} /> : undefined}
      when={near ? edge(row.day, today) : dayShort(row.day, isByDay ? undefined : today)}
      isWhenSaid={isWhenSaid}
      name={nameOf(row, t)}
      extra={extra.join(", ")}
      sub={[row.category, account, ...extra].join(", ")}
      cols={[row.category, account]}
      amount={row.amount}
      incoming={row.direction === "in"}
      tone={row.saving ? "gold" : ""}
      isCurrent={isCurrent}
    />
  );
}

/** What a month's documents have yet to add: a small line; a document missing stands out. */
function StillToCome({ month }: { month: OpenMonth | undefined }) {
  const { t } = useTranslation("moves");
  if (!month || month.accounts.length === 0) {
    return null;
  }
  const page = hrefOf(month.link) ?? "/ay-sonu";
  const isMissing = month.status !== "waiting";
  const named = month.accounts.length > FEW && !isMissing ? [] : month.accounts;
  return (
    <div className={isMissing ? "gap" : "small still"}>
      {isMissing ? <b>{t(month.status === "check" ? "open.check" : "open.missing")}</b> : null}
      <p>
        {named.length > 0
          ? named.map(({ account, waiting_for }) => (
              <span key={account.id}>
                {t("open.one", { account: accountName(account.label), what: waiting_for })}{" "}
              </span>
            ))
          : `${t("open.more", { count: month.accounts.length })} `}
        <Link to={page}>{t("open.month")}</Link>
      </p>
    </div>
  );
}
