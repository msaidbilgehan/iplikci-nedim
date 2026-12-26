// Twelve months as one line: what came stands on it, what went hangs from it, what was put aside hangs golden. A month
// is a press away, and so are the years before.

import { useTranslation } from "react-i18next";

import type { Asked, MovesSummary } from "../../api/types";
import { monthDays } from "../../lib/rows";
import { addMonths, daysBetween, monthEnd, monthName, monthShort, monthStart } from "../lib/days";
import { useBox, useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { asksFor, monthPressed, withDays, yearDays } from "./address";

const LEAST = 3; // the shortest line
const MONTHS = 12;

interface YearProps {
  found: MovesSummary;
  isNarrowed: boolean;
  asked: Asked | null;
  params: URLSearchParams;
  onGo: (next: URLSearchParams) => void;
}

export function Year({ found, isNarrowed, asked, params, onGo }: YearProps) {
  const { t } = useTranslation("moves");
  const [box, width] = useBox<HTMLDivElement>();
  const tall = useWide() ? 46 : 34; // above the line and below it: always both, or the list would jump with every letter
  const months = Array.from({ length: MONTHS }, (_, i) => addMonths(found.shown_from, i));
  const first = monthStart(found.shown_from);
  const length = daysBetween(first, monthEnd(found.shown_to)) + 1;
  const amounts = found.days.flatMap(({ sums }) =>
    [sums.came, sums.went, sums.aside, sums.moved].map((one) => Math.abs(one.minor)),
  );
  const most = Math.max(100_000, ...amounts);
  // By the root of the amount: beside a salary all else would be a dot.
  const long = (minor: number): number => Math.max(LEAST, Math.sqrt(Math.abs(minor) / most) * (tall - 2));
  const at = (day: string): number => Math.round((daysBetween(first, day) / length) * width * 2) / 2 + 0.5;
  const up = (x: number, minor: number): string => `M${x} ${tall}V${tall - long(minor)}`;
  const down = (x: number, minor: number): string => `M${x} ${tall}V${tall + long(minor)}`;
  const passing: string[] = [];
  const staying: string[] = [];
  // A search for what came, or was put aside, draws that alone: an income into a currency account is both.
  const only = isNarrowed && found.main !== "went" ? found.main : null;
  for (const { day, sums } of found.days) {
    const x = at(day);
    if (only === "moved" && sums.moved.minor > 0) {
      passing.push(down(x, sums.moved.minor));
    }
    if (sums.came.minor > 0 && (only ?? "came") === "came") {
      passing.push(up(x, sums.came.minor));
    }
    if (sums.went.minor !== 0 && only === null) {
      passing.push((sums.went.minor > 0 ? down : up)(x, sums.went.minor));
    }
    if (sums.aside.minor !== 0 && (only ?? "aside") === "aside") {
      staying.push((sums.aside.minor > 0 ? down : up)(x + 2, sums.aside.minor));
    }
  }
  const before = found.first !== null && found.first < first;
  const year = Number(found.shown_from.slice(0, 4)) - (found.shown_from.endsWith("-01") ? 1 : 0);
  const isNow = found.shown_to >= found.today.slice(0, 7);
  return (
    <div ref={box} className="year">
      {before || !isNow ? (
        <p className="years">
          {before ? (
            <button
              type="button"
              aria-label={t("year.years", { year })}
              onClick={() => onGo(withDays(params, asked, yearDays(String(year))))}
            >
              <Icon name="left" size={16} />
              {year}
            </button>
          ) : null}
          {isNow ? null : (
            <button type="button" onClick={() => onGo(withDays(params, asked, null))}>
              {t("year.now")}
            </button>
          )}
        </p>
      ) : null}
      <svg width={width} height={tall * 2} aria-hidden="true">
        <path className="year-line" d={`M0 ${tall}H${width}`} />
        <path className="s-pass" d={passing.join("")} />
        <path className="s-stay" d={staying.join("")} />
      </svg>
      <ol aria-label={t("year.label")}>
        {months.map((month) => (
          <li key={month} style={{ flexGrow: daysBetween(monthStart(month), monthEnd(month)) + 1 }}>
            <button
              type="button"
              aria-pressed={asksFor(params, monthDays(month))}
              aria-label={`${monthShort(month)}: ${t("year.month", { month: monthName(month, found.today) })}`}
              onClick={() => onGo(monthPressed(params, asked, month))}
            >
              {monthShort(month)}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
