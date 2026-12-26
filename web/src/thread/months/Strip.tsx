// The months side by side: what stayed stands golden at the foot, what went above it. Choosing one changes the picture.
// The last twelve come from the month-end; the years before from the movements, by the same rule.

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useMonthEnds, useMovesSummary } from "../../api/queries";
import { monthOf, monthShort, monthName, addMonths } from "../lib/days";
import { tl, whole } from "../lib/money";
import { unitFor } from "../lib/strands";
import { Icon } from "../parts/Icon";
import { yearDays } from "../moves/address";
import { standingOf } from "./month";

const MONTHS = 12;
const LAYERS = 24; // the most strands a month stands on
const PITCH = 2;

interface Bar {
  month: string;
  went: number; // in kuruş
  left: number | null; // null when what came is not known
  isGuess: boolean; // its documents are not all in: it will grow
  isThere: boolean;
}

/** The twelve months a month stands among, the oldest first; none until they are read. */
function useBars(chosen: string): { bars: Bar[]; today: string; first: string | null } | null {
  const list = useMonthEnds().data;
  const today = list?.today ?? "";
  const now = monthOf(today);
  const oldest = today ? addMonths(now, 1 - MONTHS) : "";
  const isOld = today !== "" && chosen < oldest;
  const year = chosen.slice(0, 4);
  const { from, to } = yearDays(year);
  const summary = useMovesSummary(isOld ? `from=${from}&to=${to}` : "").data; // the whole list's also knows the first day
  if (!list || (isOld && summary?.shown_from !== `${year}-01`)) {
    return null;
  }
  const first = summary?.first ?? null;
  const months = Array.from({ length: MONTHS }, (_, i) => addMonths(isOld ? `${year}-01` : oldest, i));
  const bars = months.map((month): Bar => {
    if (isOld) {
      const found = summary?.months.find((one) => one.month === month)?.sums;
      const came = found?.came.minor ?? 0;
      const went = found?.went.minor ?? 0;
      return { month, went, left: came > 0 ? came - went : null, isGuess: false, isThere: found !== undefined };
    }
    const found = list.months.find((one) => one.month === month);
    const totals = found?.totals;
    return {
      month,
      went: totals ? totals.expense.minor + totals.people.minor + totals.debt.minor : 0,
      left: totals?.left?.minor ?? null,
      isGuess: found !== undefined && standingOf(found) !== "whole",
      isThere: found !== undefined,
    };
  });
  return { bars, today, first };
}

export function Strip({ chosen }: { chosen: string }) {
  const { t } = useTranslation("months");
  const found = useBars(chosen);
  if (!found) {
    return <nav className="strip" aria-label={t("strip.label")} />;
  }
  const { bars, today, first } = found;
  const heights = bars.map(({ went, left }) => Math.max(0, went) + Math.max(0, left ?? 0));
  const unit = unitFor(Math.max(100_000, ...heights), LAYERS);
  const count = (minor: number): number => Math.max(0, Math.round(minor / unit));
  const tall = Math.max(1, ...bars.map(({ went, left }) => count(went) + count(left ?? 0)));
  const line = (i: number): string => `M0 ${(tall - i) * PITCH - 0.5}H100`;
  const begin = bars[0]?.month ?? "";
  const isNow = bars.some(({ month }) => month === monthOf(today));
  const hasBefore = first !== null && monthOf(first) < begin;
  const before = begin ? addMonths(begin, -1) : ""; // it opens its own calendar year
  const label = ({ month, went, left, isThere }: Bar): string => {
    const words = { short: monthShort(month), month: monthName(month, today) };
    if (!isThere) {
      return t("strip.none", words);
    }
    if (left === null) {
      return t("strip.went", { ...words, amount: whole(tl(went)) });
    }
    return t(left >= 0 ? "strip.left" : "strip.over", { ...words, amount: whole(tl(Math.abs(left))) });
  };
  return (
    <div className="strip-box">
      <nav className="strip" aria-label={t("strip.label")}>
        {bars.map((bar) => {
          const gold = count(bar.left ?? 0);
          const pass = count(bar.went);
          return (
            <Link
              key={bar.month}
              to={`/ay-sonu/${bar.month}`}
              preventScrollReset
              aria-current={bar.month === chosen ? "page" : undefined}
              aria-label={label(bar)}
            >
              <svg viewBox={`0 0 100 ${tall * PITCH}`} preserveAspectRatio="none" height={tall * PITCH} aria-hidden="true">
                <path className="s-stay" d={Array.from({ length: gold }, (_, i) => line(i)).join("")} />
                <path
                  className={bar.isGuess ? "s-pass s-guess" : "s-pass"}
                  d={Array.from({ length: pass }, (_, i) => line(gold + i)).join("")}
                />
              </svg>
              <span>{monthShort(bar.month)}</span>
            </Link>
          );
        })}
      </nav>
      {hasBefore || !isNow ? (
        <p className="years">
          {hasBefore ? (
            <Link
              to={`/ay-sonu/${before}`}
              preventScrollReset
              aria-label={t("strip.years", { year: before.slice(0, 4) })}
            >
              <Icon name="left" size={16} />
              {before.slice(0, 4)}
            </Link>
          ) : null}
          {isNow ? null : (
            <Link to="/ay-sonu" preventScrollReset>
              {t("strip.now")}
            </Link>
          )}
        </p>
      ) : null}
    </div>
  );
}
