// One payment or income that comes back: when the next one is, how its amount went, and saying that it ended or goes on.

import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAccounts, useCategoryRules } from "../../api/queries";
import type { Accounts, RuleEdit, Series, Subscriptions } from "../../api/types";
import { endedOf, isRunning, monthChoices, offerOf, seriesOf } from "../../components/subscriptions/series";
import { addDays, dayFull, dayName, dayShort, inMonth, monthName, monthOf, monthShort, near, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { exact, tl, whole } from "../lib/money";
import { accountName, shortName } from "../lib/names";
import { useRuleEdit, useRuleUndo } from "../lib/useRuleEdit";
import { Name, Sub } from "../parts/Heading";
import { say } from "../parts/message";
import { Past } from "../parts/Past";
import { Title } from "../parts/Title";
import { IncomeSheet } from "./IncomeSheet";
import { type Reach, reachOf, standingOf, sumOf } from "./series";

const BARS = 12;
const YEAR = 365;
const FEW = 3; // fewer payments than this say nothing of how the amount goes

interface OneProps {
  id: string;
  found: Subscriptions;
  today: string;
}

export function One({ id, found, today }: OneProps) {
  const { t } = useTranslation("regular");
  const accounts = useAccounts().data;
  const isIncome = found.income.some((series) => series.id === id);
  const series = [...found.series, ...found.income].find((one) => one.id === id);
  if (!series) {
    return <p className="calm">{t("one.gone")}</p>;
  }
  const { declared } = series;
  return (
    <article className="move">
      <Title>{shortName(series.payee)}</Title>
      <header>
        <Name>{shortName(series.payee)}</Name>
        <p className="big">{exact(isRunning(series) ? series.amount : series.last_amount)}</p>
        <p>
          {[
            whenOf(series, isIncome, reachOf(accounts), today, t),
            series.period === "month" ? "" : t(`one.period.${series.period}`),
            isRunning(series) ? whereOf(series, isIncome, accounts, t) : "",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
        {declared ? (
          <p className="small">
            {t("one.declared", { amount: exact(declared.amount), day: withEnding(declared.day, "si") })}
          </p>
        ) : null}
      </header>
      <Payments series={series} today={today} />
      {declared ? <Declared series={series} /> : null}
      <Ending series={series} found={found} isIncome={isIncome} today={today} />
    </article>
  );
}

type Translate = ReturnType<typeof useTranslation<"regular">>["t"];

function whenOf(series: Series, isIncome: boolean, reach: Reach, today: string, t: Translate): string {
  const { next_day: next, last_day: last } = series;
  if (!isRunning(series)) {
    const key = series.status === "cancelled" ? "cancelled" : "ended";
    return t(isIncome ? `one.${key}Income` : `one.${key}`, { day: dayName(last, today) });
  }
  if (!next) {
    return "";
  }
  const standing = standingOf(series, reach, today);
  if (standing !== "coming") {
    return t(standing === "late" ? "one.late" : "one.unseen", { day: onDay(next, today) });
  }
  const day = dayFull(next, today);
  const close = near(next, today);
  return close === dayName(next, today) ? t("one.next", { day }) : t("one.nextNear", { near: close, day });
}

function whereOf(series: Series, isIncome: boolean, accounts: Accounts | undefined, t: Translate): string {
  const account = accountName(series.account.label);
  const isCard = accounts?.groups.some(
    (group) => group.group === "cards" && group.accounts.some((item) => item.account.id === series.account.id),
  );
  return t(isIncome ? "one.into" : isCard ? "one.card" : "one.account", { account });
}

/** How the amount went: a rise or a fall, the last payments as bars, what the year took. */
function Payments({ series, today }: { series: Series; today: string }) {
  const { t } = useTranslation("regular");
  const payments = [...series.payments].sort((a, b) => a.day.localeCompare(b.day));
  const shown = payments.slice(-BARS);
  const last = payments.at(-1);
  if (!last) {
    return null;
  }
  const yearly = payments.filter((payment) => payment.day > addDays(today, -YEAR));
  const change = series.price_change;
  const isSame = payments.every((payment) => payment.amount.minor === last.amount.minor);
  const by = change ? change.after.minor / change.before.minor - 1 : 0;
  const title = change
    ? t(by > 0 ? "one.rose" : "one.fell", {
        month: inMonth(monthOf(change.since), today),
        share: `%${Math.round(Math.abs(by) * 100)}`,
        before: whole(change.before),
      })
    : payments.length < FEW
      ? t("one.past")
      : t(isSame ? "one.same" : "one.varies");
  const isMonthly = series.period === "month";
  const list = shown.map((payment) => `${dayName(payment.day, today)} ${whole(payment.amount)}`).join(", ");
  return (
    <section>
      <Sub>{title}</Sub>
      <Past
        said={t("one.bars", { count: shown.length, list })}
        payments={shown.map((payment, i) => ({
          key: `${payment.fingerprint}${payment.day}`,
          amount: payment.amount.minor,
          label: isMonthly ? monthShort(monthOf(payment.day)) : dayShort(payment.day, today),
          isNow: i === shown.length - 1,
        }))}
      />
      <p className="small">
        {yearly.length > 0
          ? t("one.sum", {
              count: yearly.length,
              amount: whole(tl(yearly.reduce((sum, payment) => sum + payment.amount.minor, 0))),
            })
          : null}{" "}
        <Link to={`/islemler?${new URLSearchParams({ q: `"${series.payee.replaceAll('"', "")}"` }).toString()}`}>
          {t("one.moves")}
        </Link>
      </p>
    </section>
  );
}

interface EndingProps {
  series: Series;
  found: Subscriptions;
  isIncome: boolean;
  today: string;
}

/** "Bunu bitirdim" with the month of its last payment, or "Yeniden bekle"; either is written at once and taken back. */
function Ending({ series, found, isIncome, today }: EndingProps) {
  const { t } = useTranslation("regular");
  const rules = useCategoryRules().data;
  const edit = useRuleEdit();
  const undo = useRuleUndo();
  const [month, setMonth] = useState(monthOf(series.last_day));
  if (!rules) {
    return null;
  }
  const payee = shortName(series.payee);
  const offer = offerOf(series, rules);
  const entry = endedOf(rules, series.payee);
  const write = (rule: RuleEdit, said: string): void => {
    void edit
      .mutateAsync(rule)
      .then(({ before }) => say(said, () => undo.mutate(before)))
      .catch((error: unknown) =>
        say(t("end.failed", { error: error instanceof Error ? error.message : String(error) })),
      );
  };
  const running = (isIncome ? found.income : found.series).filter(isRunning);
  const others = seriesOf(running, series.payee); // the rule names the payee, so it ends every one of them
  const parts: ReactNode[] = [];
  if (entry && (offer === "again" || offer === "both")) {
    parts.push(
      <section key="again">
        <p>{t("end.againText")}</p>
        <button
          type="button"
          className="button"
          disabled={edit.isPending}
          onClick={() => write({ action: "not_ended", merchant: entry.merchant }, t("end.againDone", { payee }))}
        >
          {t("end.again")}
        </button>
      </section>,
    );
  }
  if (offer === "end" || offer === "both") {
    const freed = whole(tl(sumOf(running.filter((one) => one.payee === series.payee && one.period === "month"))));
    const said = isIncome
      ? t("end.doneIncome", { payee })
      : series.period === "month" && isRunning(series)
        ? t("end.done", { payee, amount: freed })
        : t("end.doneIncome", { payee });
    parts.push(
      <section key="end">
        <p>{t(isIncome ? "end.textIncome" : "end.text")}</p>
        {others > 1 ? <p className="small">{t("end.others", { payee, count: others })}</p> : null}
        <form
          className="form inline end-form"
          onSubmit={(event) => {
            event.preventDefault();
            write({ action: "ended", merchant: series.payee, month }, said);
          }}
        >
          <label>
            {t(isIncome ? "end.lastIncome" : "end.last")}
            <select value={month} onChange={(event) => setMonth(event.target.value)}>
              {monthChoices(series, found.as_of, isIncome ? "income" : "payment").map((choice) => (
                <option key={choice} value={choice}>
                  {monthName(choice, today)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button" disabled={edit.isPending}>
            {t(isIncome ? "end.doIncome" : "end.do")}
          </button>
        </form>
      </section>,
    );
  }
  if (offer === "shipped") {
    parts.push(<p key="shipped">{t("end.shipped")}</p>);
  }
  return parts.length > 0 ? <>{parts}</> : null;
}

/** An income the user said comes every month: its amount and day changed, or the word taken back. */
function Declared({ series }: { series: Series }) {
  const { t } = useTranslation("regular");
  const edit = useRuleEdit();
  const undo = useRuleUndo();
  const [isChanging, setChanging] = useState(false);
  const { declared } = series;
  if (!declared) {
    return null;
  }
  const drop = (): void => {
    void edit
      .mutateAsync({ action: "not_income", merchant: series.payee })
      .then(({ before }) => say(t("income.dropped", { payee: shortName(series.payee) }), () => undo.mutate(before)))
      .catch((error: unknown) =>
        say(t("end.failed", { error: error instanceof Error ? error.message : String(error) })),
      );
  };
  return (
    <div className="buttons">
      <button type="button" className="button" onClick={() => setChanging(true)}>
        {t("income.change")}
      </button>
      <button type="button" className="button" disabled={edit.isPending} onClick={drop}>
        {t("income.drop")}
      </button>
      {isChanging ? (
        <IncomeSheet
          candidates={[
            {
              payee: series.payee,
              account: series.account,
              month: monthOf(series.last_day),
              parts: [],
              amount: declared.amount,
              day: declared.day,
            },
          ]}
          onClose={() => setChanging(false)}
        />
      ) : null}
    </div>
  );
}
