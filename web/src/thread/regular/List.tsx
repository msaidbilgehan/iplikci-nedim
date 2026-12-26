// What comes back, by kind: paid every month in the order of their days, put aside, instalments, once or twice a year,
// what comes in; those that ended are folded. A payment that came although it was said to have ended stands first.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Installment, Series, Subscriptions } from "../../api/types";
import { dayName, daysBetween, dayShort, inMonth, monthOf, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { tl, whole } from "../lib/money";
import { accountName, shortName } from "../lib/names";
import { Fold } from "../parts/Fold";
import { Line } from "../parts/Line";
import { IncomeSheet } from "./IncomeSheet";
import { type Bound, dayOf, type Reach, seriesAt, standingOf, sumOf } from "./series";

interface ListProps {
  bound: Bound;
  found: Subscriptions;
  reach: Reach;
  chosen: string;
  today: string;
}

export function List({ bound, found, reach, chosen, today }: ListProps) {
  const { t } = useTranslation("regular");
  const [isAdding, setAdding] = useState(false);
  const shared = { chosen, today, reach };
  const isOver = bound.over.some((series) => series.id === chosen);
  return (
    <div className="list" role="region" aria-label={t("list.label")}>
      {bound.again.length > 0 ? <Again series={bound.again} today={today} /> : null}
      <Group name={t("list.monthly")} series={bound.monthly} {...shared} />
      <Installments list={bound.installments} today={today} />
      <Group name={t("list.aside")} series={bound.aside} {...shared} />
      <Group name={t("list.rare")} series={bound.rare} isRare {...shared} />
      {bound.income.length > 0 || found.income_candidates.length > 0 ? (
        <section aria-labelledby="gelen">
          <h2 id="gelen" className="sum">
            <span>{t("list.income")}</span>
            {bound.income.length > 0 ? <b>{whole(tl(sumOf(bound.income)))}</b> : null}
          </h2>
          {bound.income.length > 0 ? (
            <ol className="rows monthly">
              {bound.income.map((series) => (
                <SeriesLine key={series.id} series={series} isIncome {...shared} />
              ))}
            </ol>
          ) : (
            <p className="small">{t("list.addIncomeText")}</p>
          )}
          {found.income_candidates.length > 0 ? (
            <p className="after">
              <button type="button" className="link" onClick={() => setAdding(true)}>
                {t("list.addIncome")}
              </button>
            </p>
          ) : null}
        </section>
      ) : null}
      {bound.over.length > 0 ? (
        <Fold said={t("list.over", { count: bound.over.length })} isOpen={isOver}>
          <ol className="rows">
            {bound.over.map((series) => (
              <Line
                key={series.id}
                to={seriesAt(series.id)}
                name={shortName(series.payee)}
                sub={t(found.income.includes(series) ? "list.lastIncome" : "list.last", {
                  day: dayName(series.last_day, today),
                })}
                amount={series.last_amount}
                incoming={found.income.includes(series)}
                hasTally={false}
                isCurrent={series.id === chosen}
              />
            ))}
          </ol>
        </Fold>
      ) : null}
      {isAdding ? <IncomeSheet candidates={found.income_candidates} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

interface Shared {
  chosen: string;
  today: string;
  reach: Reach;
}

interface GroupProps extends Shared {
  name: string;
  series: readonly Series[];
  isRare?: boolean;
}

function Group({ name, series, isRare = false, ...shared }: GroupProps) {
  const [first] = series;
  if (!first) {
    return null;
  }
  const id = `grup-${first.id}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="sum">
        <span>{name}</span>
        {isRare ? null : <b>{whole(tl(sumOf(series)))}</b>}
      </h2>
      <ol className="rows monthly">
        {series.map((one) => (
          <SeriesLine key={one.id} series={one} isRare={isRare} {...shared} />
        ))}
      </ol>
    </section>
  );
}

const FRESH = 45; // days a rise stays news on its line, as in the notifications (feed.news.REPRICED_DAYS)

interface SeriesLineProps extends Shared {
  series: Series;
  isRare?: boolean;
  isIncome?: boolean;
}

function SeriesLine({ series, isRare = false, isIncome = false, chosen, today, reach }: SeriesLineProps) {
  const { t } = useTranslation("regular");
  const { price_change: change, next_day: next } = series;
  const isFresh = change !== null && daysBetween(change.since, today) <= FRESH && !isIncome;
  const extra = [
    isRare && series.period !== "month" ? t(`list.${series.period}`) : "",
    next && standingOf(series, reach, today) === "late" ? t("list.late", { day: onDay(next, today) }) : "",
    isFresh ? t("list.was", { amount: whole(change.before) }) : "",
  ].filter(Boolean);
  const account = accountName(series.account.label);
  return (
    <Line
      to={seriesAt(series.id)}
      when={isRare && next ? dayShort(next, today) : t("falls.day", { day: withEnding(dayOf(series), "si") })}
      name={shortName(series.payee)}
      extra={extra.join(", ")}
      sub={[account, ...extra].join(", ")}
      cols={[series.category, account]}
      amount={series.amount}
      incoming={isIncome}
      tone={series.kind === "investment" ? "gold" : ""}
      isCurrent={series.id === chosen}
    />
  );
}

function Installments({ list, today }: { list: readonly Installment[]; today: string }) {
  const { t } = useTranslation("regular");
  if (list.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="taksitler">
      <h2 id="taksitler" className="sum">
        <span>{t("list.installments")}</span>
        <b>{whole(tl(sumOf(list)))}</b>
      </h2>
      <ol className="rows monthly">
        {list.map((one) => (
          <Line
            key={one.fingerprint}
            to={`/islemler?satir=${encodeURIComponent(one.fingerprint)}`}
            when={t("falls.day", { day: withEnding(Number(one.last_day.slice(8)), "si") })}
            name={shortName(one.title)}
            sub={t("list.left", { count: one.left, month: inMonth(monthOf(one.last_day), today) })}
            amount={one.amount}
          />
        ))}
      </ol>
    </section>
  );
}

/** Said to have ended, and paid all the same: the payments after the month the user gave as the last. */
function Again({ series, today }: { series: readonly Series[]; today: string }) {
  const { t } = useTranslation("regular");
  return (
    <div className="gap">
      <b>{t("again.title")}</b>
      {series.map((one) => {
        const last = [...one.payments].sort((a, b) => b.day.localeCompare(a.day))[0];
        return (
          <p key={one.id}>
            <Link to={seriesAt(one.id)}>{shortName(one.payee)}</Link>{" "}
            {last ? t("again.line", { day: dayName(last.day, today), amount: whole(last.amount) }) : null}
          </p>
        );
      })}
    </div>
  );
}
