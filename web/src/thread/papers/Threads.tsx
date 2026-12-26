// A thread for every account: whole where a document covers its days, dashed where the next one has not come yet, torn
// where nothing does. A tear is pressed to add what is missing. Those with a tear come first; the rest is a press away.

import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import { addDocument } from "../frame/AddSheet";
import { accountAt } from "../accounts/address";
import { addDays, dayName, monthShort } from "../lib/days";
import { accountName, bareName } from "../lib/names";
import { useBox, useWide } from "../parts/hooks";
import { type Cover, type CoverLine, daysSaid, isBroken, placeOf } from "./cover";

const FEW = 7;
const STEP = { wide: 32, narrow: 48 }; // from one account to the next; on a phone its name stands over its thread
const INSET = { wide: 9, narrow: 26 };
const STRANDS = [0, 3, 6, 9, 12];
const NARROWEST = 11; // half a tear: a week is a few pixels on a phone, its loose ends need room to be seen
const AFTER = 3; // a little room before what is not here yet

export function Threads({ cover, today }: { cover: Cover; today: string }) {
  const { t } = useTranslation("papers");
  const isWide = useWide();
  const [ref, width] = useBox<HTMLDivElement>();
  const [isAll, setAll] = useState(false);
  const broken = cover.lines.filter(isBroken).length;
  const most = Math.max(FEW, broken);
  const lines = isAll || cover.lines.length <= most + 1 ? cover.lines : cover.lines.slice(0, most);
  const rest = cover.lines.length - lines.length;
  const size = isWide ? "wide" : "narrow";
  const step = STEP[size];
  const inset = INSET[size];
  const x = (day: string): number => placeOf(day, cover.window) * width;
  const hasGuess = lines.some((line) => line.until < today);
  return (
    <div className="coverage" role="group" aria-label={t("cover.label")}>
      <ul>
        {lines.map((line) => (
          <li key={line.id}>
            <Link to={accountAt(line.id)} title={accountName(line.name)}>
              {bareName(line.name)}
              <span className="sr">
                {" "}
                {line.gaps.length > 0
                  ? t("cover.rowGap", { account: "", gaps: line.gaps.map((gap) => daysSaid(gap, today)).join(", ") })
                  : t("cover.row", { account: "", until: dayName(line.until, today) })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div ref={ref} className="coverage-lines">
        {width > 0 ? (
          <svg width={width} height={lines.length * step} aria-hidden="true">
            {lines.map((line, i) => (
              <Thread key={line.id} line={line} y={i * step + inset} x={x} today={today} />
            ))}
          </svg>
        ) : null}
        {width > 0
          ? lines.flatMap((line, i) =>
              line.gaps.map((gap) => {
                const [left, right] = tearOf(gap, x);
                const days = daysSaid(gap, today);
                return (
                  <button
                    key={`${line.id}${gap.from}`}
                    type="button"
                    className="tear"
                    style={{ top: i * step + inset - 9, left: left - 12, width: right - left + 24 }}
                    onClick={addDocument}
                    aria-label={t("cover.tear", { account: accountName(line.name), days })}
                    title={t("cover.tearShort", { days })}
                  />
                );
              }),
            )
          : null}
        <ol aria-hidden="true">
          {cover.months.map((month) => (
            <li key={month}>{monthShort(month)}</li>
          ))}
        </ol>
      </div>
      <p className="unit">
        {t("cover.legend")}{" "}
        {hasGuess ? <Trans t={t} i18nKey="cover.guess" components={{ guess: <i className="guess" /> }} /> : null}{" "}
        {lines.some((line) => line.gaps.length > 0) ? (
          <Trans t={t} i18nKey="cover.gap" components={{ lack: <i className="lack" /> }} />
        ) : null}{" "}
        {rest > 0 || isAll ? (
          <button type="button" className="on-field-link" aria-expanded={isAll} onClick={() => setAll(!isAll)}>
            {isAll ? t("cover.fewer") : t("cover.all", { count: rest })}
          </button>
        ) : null}
      </p>
    </div>
  );
}

type Place = (day: string) => number;

/** The two ends of a tear, wide enough to be seen and pressed. */
function tearOf(gap: { from: string; to: string }, x: Place): [left: number, right: number] {
  const [from, to] = [x(gap.from), x(addDays(gap.to, 1))];
  const middle = (from + to) / 2;
  const half = Math.max(NARROWEST, (to - from) / 2);
  return [middle - half, middle + half];
}

interface ThreadProps {
  line: CoverLine;
  y: number;
  x: Place;
  today: string;
}

function Thread({ line, y, x, today }: ThreadProps) {
  const tears = line.gaps.map((gap) => tearOf(gap, x));
  const until = x(addDays(line.until, 1));
  const now = x(addDays(today, 1));
  // A part begins where the tear before it ends, and ends where the one after it begins.
  const parts = line.parts.map((part): [number, number] => {
    const before = line.gaps.findIndex((gap) => addDays(gap.to, 1) === part.from);
    const after = line.gaps.findIndex((gap) => addDays(part.to, 1) === gap.from);
    return [tears[before]?.[1] ?? x(part.from), tears[after]?.[0] ?? x(addDays(part.to, 1))];
  });
  const across = (from: number, to: number): string =>
    to > from ? STRANDS.map((strand) => `M${from} ${y + strand + 0.5}H${to}`).join("") : "";
  return (
    <g>
      <path className="s-pass" d={parts.map(([from, to]) => across(from, to)).join("")} />
      {until < now - AFTER ? <path className="s-pass s-guess" d={across(until + AFTER, now)} /> : null}
      {tears.map(([left, right]) => (
        <path key={left} className="s-lack ends" d={endsOf(left, right, y)} />
      ))}
    </g>
  );
}

/** The loose ends of a torn thread, each strand curling its own way. */
function endsOf(left: number, right: number, y: number): string {
  return STRANDS.map((strand, k) => {
    const at = y + strand + 0.5;
    const curl = 4 + (k % 3) * 2;
    const other = 4 + ((k + 1) % 3) * 2;
    return `M${left} ${at}q6 0 ${curl} ${k < 2 ? -7 : 8}M${right} ${at}q-6 0 ${-other} ${k < 3 ? -7 : 8}`;
  }).join("");
}
