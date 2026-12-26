// The month in a sentence: what is left of what came, golden; how large a part that is, and what was put aside.

import { Trans, useTranslation } from "react-i18next";

import type { MonthEndDetail } from "../../api/types";
import { daysBetween, inMonth, monthEnd } from "../lib/days";
import { withEnding } from "../lib/endings";
import { abs, sum, whole } from "../lib/money";
import { standingOf } from "./month";

interface SayProps {
  detail: MonthEndDetail;
  today: string;
}

export function Say({ detail, today }: SayProps) {
  const { t } = useTranslation("months");
  const { month, totals } = detail.month;
  const name = inMonth(month, today);
  const isNothing = detail.count === 0 && detail.accounts.length === 0;
  return (
    <div className="say">
      <h1>
        {isNothing ? (
          t("say.nothing", { month: name })
        ) : totals.left === null ? (
          t("say.went", { month: name, amount: whole(sum([totals.expense, totals.people, totals.debt])) })
        ) : (
          <Left detail={detail} name={name} />
        )}
      </h1>
      {isNothing ? null : <Besides detail={detail} today={today} />}
    </div>
  );
}

function Left({ detail, name }: { detail: MonthEndDetail; name: string }) {
  const { t } = useTranslation("months");
  const left = detail.month.totals.left ?? { minor: 0, currency: "TRY" };
  const isWhole = standingOf(detail.month) === "whole";
  const key = left.minor >= 0 ? (isWhole ? "left" : "leftSoFar") : isWhole ? "over" : "overSoFar";
  return (
    <Trans
      t={t}
      i18nKey={`say.${key}`}
      values={{ month: name, amount: whole(abs(left)) }}
      components={{ gold: <em className="gold" />, lack: <em className="lack" /> }}
    />
  );
}

/** What else is to know: the share that stayed, what was put aside, what is still to come. */
function Besides({ detail, today }: SayProps) {
  const { t } = useTranslation("months");
  const { month, totals } = detail.month;
  const { income, left, saving } = totals;
  const standing = standingOf(detail.month);
  const said: string[] = [];
  if (income === null || left === null) {
    said.push(t("say.noIncome"));
  } else if (left.minor > 0 && income.minor > 0) {
    said.push(t("say.share", { share: withEnding(`%${Math.round((left.minor / income.minor) * 100)}`, "i") }));
  }
  if (saving.minor > 0) {
    const isMore = left !== null && saving.minor > left.minor;
    said.push(
      isMore
        ? t("say.asideMore", { amount: whole(saving) })
        : t("say.aside", { amount: withEnding(whole(saving), "si") }),
    );
  } else if (saving.minor < 0) {
    said.push(t("say.drawn", { amount: whole(abs(saving)) }));
  }
  if (standing === "running") {
    const days = daysBetween(today, monthEnd(month));
    said.push(days > 0 ? t("say.daysLeft", { count: days }) : t("say.lastDay"));
  } else if (standing !== "whole") {
    said.push(t("say.toGrow"));
  }
  return <p>{said.join(" ")}</p>;
}
