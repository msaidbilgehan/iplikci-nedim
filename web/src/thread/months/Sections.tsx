// Under a month's picture: what changed beside the usual month, its largest payments, its regular ones, what could be
// done, the receipts no statement shows, and how its documents stand with the files to take away.

import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useExports, useInsights, useTransactions } from "../../api/queries";
import type { MonthEndAccount, MonthEndDetail, MonthEndRegular } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { monthOut, monthRows, monthSpending } from "../../lib/rows";
import { addDocument } from "../frame/AddSheet";
import { nameOf } from "../moves/names";
import { dayShort, monthEnd, monthName, monthStart, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { sum, tl, whole } from "../lib/money";
import { accountName, clip, shortName } from "../lib/names";
import { Icon } from "../parts/Icon";
import { Line } from "../parts/Line";
import { Menu } from "../parts/Menu";
import { Waiting } from "../parts/Waiting";
import { changesOf, standingOf } from "./month";

const SAME = 0.04; // a month within this share of the usual one is as always
const LONGEST = 32;
const MOVES = "/islemler";
const rowAt = (fingerprint: string): string => `${MOVES}?satir=${encodeURIComponent(fingerprint)}`;

interface SectionProps {
  detail: MonthEndDetail;
  today: string;
}

/** What took more or less than it usually does, and the largest payment behind it. */
export function Changes({ detail }: { detail: MonthEndDetail }) {
  const { t } = useTranslation("months");
  const { month, totals } = detail.month;
  const standing = standingOf(detail.month);
  if (standing !== "whole") {
    const key = standing === "running" ? "running" : "open";
    return (
      <section aria-labelledby="degisen">
        <h2 id="degisen">{t(`changes.${key}`)}</h2>
        <p>
          <Trans t={t} i18nKey={`changes.${key}Text`} components={{ today: <Link to="/" /> }} />
        </p>
      </section>
    );
  }
  if (!detail.typical) {
    return (
      <section aria-labelledby="degisen">
        <h2 id="degisen">{t("changes.tooFew")}</h2>
        <p>{t("changes.tooFewText")}</p>
      </section>
    );
  }
  const over = totals.expense.minor - detail.typical.minor;
  const isSame = Math.abs(over) < detail.typical.minor * SAME;
  const changes = changesOf(detail);
  const title = isSame
    ? t(changes.length > 0 ? "changes.sameButParts" : "changes.same")
    : t(over > 0 ? "changes.more" : "changes.less", { amount: whole(tl(Math.abs(over))) });
  return (
    <section aria-labelledby="degisen">
      <h2 id="degisen">{title}</h2>
      <ul className="plain">
        {changes.map(({ name, by, isNew, largest, largestTitle }) => (
          <li key={name}>
            <Link to={hrefOf(monthSpending(month, { category: name })) ?? MOVES}>{name}</Link>{" "}
            {t(isNew ? "changes.lineNew" : by > 0 ? "changes.lineMore" : "changes.lineLess", {
              amount: whole(tl(Math.abs(by))),
            })}
            {by > 0 && largest ? (
              <span>
                {t("changes.largest", { name: clip(shortName(largestTitle), LONGEST), amount: whole(largest) })}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="small">{t("changes.usual", { count: detail.typical_months })}</p>
    </section>
  );
}

const LARGEST = 5;

/** The month's largest payments, whatever they were for. */
export function Largest({ detail }: { detail: MonthEndDetail }) {
  const { t } = useTranslation("months");
  const { t: tm } = useTranslation("moves");
  const out = monthOut(detail.month.month);
  const query = (hrefOf(out) ?? "").split("?")[1] ?? "";
  const found = useTransactions(`${query}&sort=amount&order=desc&limit=${LARGEST}`);
  const rows = (found.data?.rows ?? []).filter((row) => row.direction === "out");
  if (found.data && rows.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="buyukler">
      <h2 id="buyukler">{t("largest.title")}</h2>
      {found.data ? (
        <ol className="rows tight">
          {rows.map((row) => (
            <Line
              key={row.fingerprint}
              to={rowAt(row.fingerprint)}
              when={dayShort(row.day)}
              name={nameOf(row, tm)}
              amount={row.amount}
            />
          ))}
        </ol>
      ) : (
        <Waiting query={found} />
      )}
      <p className="after">
        <Link to={hrefOf(out) ?? MOVES}>{t("largest.all")}</Link>
      </p>
    </section>
  );
}

/** The month's regular payments: how many came, and those not seen yet by name. */
export function Regular({ detail, today }: SectionProps) {
  const { t } = useTranslation("months");
  const all = detail.regular;
  if (all.length === 0) {
    return null;
  }
  const paid = all.filter((one) => one.paid.length > 0);
  const waited = all.filter((one) => one.paid.length === 0 && one.expected !== null);
  const total = whole(sum(paid.map((one) => one.this_month)));
  const said =
    paid.length === 0
      ? t("regular.nonePaid")
      : waited.length === 0
        ? t("regular.allPaid", { amount: total })
        : t("regular.somePaid", { paid: paid.length, amount: total });
  const isOver = detail.month.status !== "running";
  return (
    <section aria-labelledby="duzenliler">
      <h2 id="duzenliler">{t("regular.title", { count: paid.length + waited.length })}</h2>
      <p>
        {said} {waited.length > 0 && isOver ? t("regular.notSeenText") : ""}
      </p>
      {waited.length > 0 ? (
        <ol className="rows tight">
          {waited.map((one, i) => (
            <Waited key={`${one.payee}${i}`} one={one} today={today} />
          ))}
        </ol>
      ) : null}
      <p className="after">
        <Link to="/abonelikler">{t("regular.all")}</Link>
      </p>
    </section>
  );
}

function Waited({ one, today }: { one: MonthEndRegular; today: string }) {
  const { t } = useTranslation("months");
  const day = one.expected ?? "";
  return (
    <Line
      to={null}
      name={shortName(one.payee)}
      sub={t(day >= today ? "regular.expected" : "regular.notSeen", { day: onDay(day, today) })}
      amount={one.monthly}
      tone="guess"
    />
  );
}

const STEPS = 3;

/** What could be done from now on, with what it leaves in a month: the service's own advice, one open at a time. */
export function Steps() {
  const { t } = useTranslation("months");
  const steps = (useInsights().data?.steps ?? []).slice(0, STEPS);
  const [open, setOpen] = useState("");
  if (steps.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="adimlar">
      <h2 id="adimlar">{t("steps.title")}</h2>
      <ul className="needs">
        {steps.map(({ title, text, monthly }) => {
          const isOpen = open === title;
          return (
            <li key={title} className={isOpen ? "open" : undefined}>
              <h3>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : title)}>
                  <span>{title}</span>
                  {monthly ? <small>{t("steps.monthly", { amount: whole(monthly) })}</small> : null}
                </button>
              </h3>
              {isOpen ? (
                <div className="answer">
                  <p>{text}</p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="after">
        <Link to="/degerlendirme">{t("steps.all")}</Link>
      </p>
    </section>
  );
}

/** Receipts of the month no statement covering their days shows: counted nowhere, worth a look. */
export function Unseen({ detail }: { detail: MonthEndDetail }) {
  const { t } = useTranslation("months");
  const { t: tm } = useTranslation("moves");
  const rows = detail.unmatched;
  if (rows.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="gorunmeyen">
      <h2 id="gorunmeyen">{t("unseen.title", { count: rows.length })}</h2>
      <p>{t("unseen.text")}</p>
      <ol className="rows tight">
        {rows.map((row) => (
          <Line
            key={row.fingerprint}
            to={rowAt(row.fingerprint)}
            when={dayShort(row.day)}
            name={nameOf(row, tm)}
            amount={row.amount}
            incoming={row.direction === "in"}
          />
        ))}
      </ol>
    </section>
  );
}

const FEW = 3;

/** How the month's documents stand, what is still to come of them, and the files to take away. */
export function Papers({ detail, today }: SectionProps) {
  const { t } = useTranslation("months");
  const { month, status } = detail.month;
  const standing = status === "closed" ? "complete" : status;
  const open = detail.accounts.filter((one) => one.blocking && one.status !== "closed" && one.waiting_for);
  const shown = status === "running" ? [] : open.length > FEW ? open.slice(0, FEW - 1) : open;
  const provisional = detail.provisional.length;
  const name = monthName(month, today);
  return (
    <section aria-labelledby="belgeler" className="papers">
      <h2 id="belgeler">
        {t(`papers.${standing}`, { month: status === "running" ? name : withEnding(name, "in") })}
      </h2>
      {standing === "complete" ? <p>{t("papers.completeText")}</p> : null}
      {standing === "running" ? <p>{t("papers.runningText")}</p> : null}
      {shown.map((one) => (
        <Open key={one.account.id} one={one} />
      ))}
      {open.length > shown.length && shown.length > 0 ? (
        <p>{t("papers.more", { count: open.length - shown.length })}</p>
      ) : null}
      {provisional > 0 ? (
        <p>
          <Link to={hrefOf(monthRows(month, { certainty: "provisional" })) ?? MOVES}>
            {t("papers.provisional", { count: provisional })}
          </Link>
        </p>
      ) : null}
      <div className="buttons">
        {open.some((one) => one.to_fetch) ? (
          <button type="button" className="button" onClick={addDocument}>
            {t("papers.send")}
          </button>
        ) : null}
        <Files detail={detail} name={name} />
      </div>
    </section>
  );
}

function Open({ one }: { one: MonthEndAccount }) {
  const { t } = useTranslation("months");
  const to = hrefOf({ screen: "account", id: one.account.id, query: {} });
  return (
    <p>
      <Link to={to ?? "/hesaplar"}>{accountName(one.account.label)}</Link>: {one.waiting_for}.
      {one.note ? <small className="calm"> {one.note}</small> : null}
    </p>
  );
}

/** The month's files: its movements for Excel, its page the program keeps, this page on paper. */
function Files({ detail, name }: { detail: MonthEndDetail; name: string }) {
  const { t } = useTranslation("months");
  const { month } = detail.month;
  const hasPage = useExports().data?.some((one) => one.kind === detail.export) ?? false;
  const csv = `/api/transactions.csv?from=${monthStart(month)}&to=${monthEnd(month)}`;
  return (
    <Menu
      label={t("papers.downloadLabel", { month: name })}
      text={
        <>
          {t("papers.download")}
          <Icon name="down" size={18} />
        </>
      }
      className="button"
    >
      <a href={csv} download data-done>
        {t("papers.csv")}
      </a>
      {hasPage ? (
        <a href={`/api/exports/${detail.export}`} download data-done>
          {t("papers.page")}
        </a>
      ) : null}
      <button type="button" data-done onClick={() => window.print()}>
        {t("papers.print")}
      </button>
    </Menu>
  );
}
