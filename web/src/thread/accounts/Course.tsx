// An account's balance at the end of each of the last ninety days, a line a day: how low it went is what one wants to
// know of it. Days no document covers are left empty, never drawn as nothing.

import { useTranslation } from "react-i18next";

import type { CurvePoint } from "../../api/types";
import { addDays, dayName, daysBetween } from "../lib/days";
import { tl, whole } from "../lib/money";
import { Sub } from "../parts/Heading";

const DAYS = 90;
const FEW = 7; // fewer days than this are no course
const STEP = 4;
const TALL = 84;
const LEAST = 1; // a balance of nothing is still a day

export function Course({ curve, today }: { curve: readonly CurvePoint[]; today: string }) {
  const { t } = useTranslation("balances");
  const end = curve.at(-1)?.day;
  if (!end) {
    return null;
  }
  const from = addDays(end, 1 - DAYS);
  const days = curve.filter((point) => point.day >= from);
  const values = days.map((point) => point.balance.minor);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const first = days[0]?.day ?? end;
  if (days.length < FEW || low === high) {
    return null;
  }
  // Nothing on the account is the line's foot, and what is below nothing hangs from it.
  const top = Math.max(0, high);
  const span = top - Math.min(0, low);
  const y = (value: number): number => ((top - value) / span) * (TALL - 2 * LEAST) + LEAST;
  const line = (point: CurvePoint): string => {
    const x = daysBetween(from, point.day) * STEP + 0.5;
    const end_ = y(point.balance.minor);
    return `M${x} ${y(0)}V${Math.abs(end_ - y(0)) < LEAST ? y(0) - LEAST : end_}`;
  };
  const width = DAYS * STEP;
  const words = {
    from: dayName(first, today),
    to: dayName(end, today),
    high: whole(tl(high)),
    low: whole(tl(low)),
  };
  const isLong = daysBetween(first, end) >= DAYS - FEW;
  return (
    <section>
      <Sub>
        {isLong
          ? t("course.low", { amount: words.low })
          : t("course.short", { count: daysBetween(first, end) + 1, amount: words.low })}
      </Sub>
      <svg
        className="course"
        viewBox={`0 0 ${width} ${TALL}`}
        width={width}
        height={TALL}
        role="img"
        aria-label={t("course.picture", words)}
      >
        <path d={days.filter((point) => point.balance.minor >= 0).map(line).join("")} />
        <path className="below" d={days.filter((point) => point.balance.minor < 0).map(line).join("")} />
      </svg>
      <p className="small">{t("course.text", words)}</p>
    </section>
  );
}
