// The thread lying from the last income to the next one and a little further: the first thing on a wide window. The day
// on it can be moved, by hand or with the arrow keys, and the words follow.

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { InHand } from "../../api/types";
import { addDays, dateOf, dayFull, dayShort, daysBetween, onDay, weekday } from "../lib/days";
import { tl, whole } from "../lib/money";
import { useBox, useRoom, useTypeface, wordWidth } from "../parts/hooks";
import { Strands } from "../parts/Strands";
import { BEND, type Fall, type Join, type Picture, picture, type Step } from "./picture";

const BASE = { roomy: 224, small: 184 }; // where the thread lies under a headline of two lines
const UNDER_WORDS = 66; // between the headline and the thread: the words of the day
const MOST = { roomy: 100, small: 80 }; // strands
const FOOT = 58; // the days and the unit under the picture
const NEDIM = 250; // the width his words take
const WIDE_LABEL = 190; // the room a day's words need

/** What the strands hold is said with their unit where there is more than the TL accounts to count. */
export const unitKey = (hand: InHand) =>
  hand.counted === "tl" ? "thread.unitTl" : hand.other.minor > 0 ? "thread.unitAll" : "thread.unit";

interface LyingProps {
  hand: InHand;
  steps: readonly Step[];
  children: ReactNode; // the headline
  aside: ReactNode; // Nedim
}

export function Lying({ hand, steps, children, aside }: LyingProps) {
  const [ref, width] = useBox<HTMLDivElement>();
  const { isRoomy, pitch } = useRoom();
  const typeface = useTypeface();
  const words = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0); // the headline's own height
  useLayoutEffect(() => {
    const box = words.current;
    if (!box) {
      return undefined;
    }
    const measure = (): void => setTall(box.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [width]);
  const edge = Math.max(isRoomy ? BASE.roomy : BASE.small, tall + UNDER_WORDS);
  const cameWords = useCameWords(hand);
  const drawn = useMemo(
    () => {
      const words = 28 + Math.max(...cameWords.map((text) => wordWidth(text, 13)));
      const canvas = { width, edge, pitch, most: isRoomy ? MOST.roomy : MOST.small, words };
      return width > 100 ? picture(hand, steps, canvas, wordWidth) : null;
    },
    // The typeface changes how wide the words are.
    [hand, steps, width, edge, pitch, isRoomy, typeface, cameWords],
  );
  const height = drawn ? drawn.floor + FOOT : edge + 300;
  const asideLeft = drawn ? (drawn.room.after ?? width - NEDIM) : 0;
  const right = drawn ? Math.max(drawn.room.right, drawn.room.after === null ? NEDIM + 24 : 0) : 0;
  return (
    <div ref={ref} className="lying" style={{ height }}>
      {drawn ? (
        <svg width={width} height={height} aria-hidden="true">
          <Strands strands={drawn.strands} />
        </svg>
      ) : null}
      <div ref={words} className="lying-say" style={drawn ? { left: drawn.room.left, right } : { left: 40, right: 40 }}>
        {children}
      </div>
      {drawn && width - asideLeft > WIDE_LABEL ? (
        <div className="lying-aside" style={{ left: asideLeft }}>
          {aside}
        </div>
      ) : null}
      {drawn ? <OnThread hand={hand} drawn={drawn} edge={edge} width={width} height={height} steps={steps} /> : null}
    </div>
  );
}

/** The last income's day and amount, which stand before its strands. */
function useCameWords(hand: InHand): readonly string[] {
  const { t } = useTranslation("today");
  return useMemo(() => {
    const { came } = hand;
    return came ? [t(cameKey(came.expected), { day: dayShort(came.day) }), whole(came.amount)] : [""];
  }, [hand, t]);
}

const cameKey = (isGuess: boolean) => (isGuess ? "thread.due" : "thread.came");

interface OnThreadProps {
  hand: InHand;
  drawn: Picture;
  steps: readonly Step[];
  edge: number;
  width: number;
  height: number;
}

/** What stands on the thread: the day one looks at, what came and comes, what each fall is, the days and the unit. */
function OnThread({ hand, drawn, steps, edge, width, height }: OnThreadProps) {
  const { t } = useTranslation("today");
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? hand.today;
  const { x } = drawn;
  const last = daysBetween(hand.start, hand.end);
  const value = whole(tl(drawn.value(day)));
  const isWished = steps.some((step) => step.isWished && step.day <= day);
  const isGuess = day >= hand.guess_from;
  const told =
    day === hand.today
      ? isWished
        ? t("thread.nowWished")
        : isGuess
          ? t("thread.nowGuess")
          : t("thread.now")
      : isGuess
        ? t("thread.will", { day: onDay(day, hand.today) })
        : t("thread.was", { day: onDay(day, hand.today) });
  return (
    <>
      <span className="day-line" style={{ left: x(day), top: edge - 6, height: height - edge - 22 }} />
      <p className={x(day) > width - WIDE_LABEL ? "day-word flip" : "day-word"} style={{ left: x(day), top: edge - 50 }}>
        {told}
        <b>{value}</b>
      </p>
      <input
        className="day-pick"
        type="range"
        min={0}
        max={last}
        value={daysBetween(hand.start, day)}
        style={{ left: x(hand.start) - 14, width: x(hand.end) - x(hand.start) + 28, top: edge - 14 }}
        aria-label={t("thread.day")}
        aria-valuetext={`${dayFull(day, hand.today)}, ${value}${isGuess ? `, ${t("thread.guess")}` : ""}`}
        onChange={(event) => setPicked(addDays(hand.start, Number(event.target.value)))}
        onBlur={() => setPicked(null)}
      />
      <Joins hand={hand} joins={drawn.joins} edge={edge} dayAt={x(day)} />
      {drawn.falls.map((fall) => (
        <Words key={fall.step.key} fall={fall} today={hand.today} />
      ))}
      <Days hand={hand} x={x} />
      <p className="unit">
        {t(unitKey(hand), { unit: whole(tl(drawn.unit)) })}{" "}
        <Trans t={t} i18nKey="thread.gold" components={{ gold: <i className="gold" /> }} />{" "}
        <Trans t={t} i18nKey="thread.dashed" components={{ guess: <i className="guess" /> }} />
      </p>
    </>
  );
}

interface JoinsProps {
  hand: InHand;
  joins: readonly Join[];
  edge: number;
  dayAt: number; // where the day's own words stand
}

/** The incomes' words: the last one's at the thread's beginning, the next one's beside where it joins; a smaller one's
 * where nothing else stands. */
function Joins({ hand, joins, edge, dayAt }: JoinsProps) {
  const { t } = useTranslation("today");
  const taken: number[] = [dayAt];
  const shown = [...joins]
    .sort((a, b) => Number(b.step.isMain) - Number(a.step.isMain) || b.step.amount - a.step.amount)
    .filter((join) => {
      if (join.step.isMain && join.step.day === hand.start) {
        return true;
      }
      const isFree = join.count > 0 && taken.every((at) => Math.abs(at - join.x) > WIDE_LABEL);
      if (isFree) {
        taken.push(join.x);
      }
      return isFree;
    });
  return shown.map((join) => {
    const isFirst = join.step.isMain && join.step.day === hand.start;
    const day = dayShort(join.step.day);
    return (
      <p
        key={join.step.key}
        className={isFirst ? "join before" : "join"}
        style={{ left: isFirst ? 16 : join.x + BEND + 8, top: edge - 50 }}
      >
        {t(join.step.day > hand.today ? "thread.comes" : cameKey(join.step.isGuess), { day })}
        <b>{whole(tl(join.step.amount))}</b>
      </p>
    );
  });
}

interface WordsProps {
  fall: Fall;
  today: string;
}

/** A fall's words lead to what it is. The keyboard reaches the same through the lists below, so it passes these by. */
function Words({ fall, today }: WordsProps) {
  const { step, lack } = fall;
  const className = ["pull", step.isWished ? "wished" : "", lack > 0 ? "lack" : ""].filter(Boolean).join(" ");
  const place = { left: fall.left, top: fall.top };
  // The eye reads the name as far as there is room; the ear hears it whole, with its day.
  const words = (
    <>
      <span aria-hidden="true">{fall.title}</span>
      <span className="sr">{step.title}</span> <b>{whole(tl(-step.amount))}</b>
      <span className="sr">, {dayFull(step.day, today)}</span>
    </>
  );
  return step.to ? (
    <Link to={step.to} tabIndex={-1} className={className} style={place}>
      {words}
    </Link>
  ) : (
    <p className={className} style={place}>
      {words}
    </p>
  );
}

/** The Mondays under the thread, the month beside the first of each, and today. */
function Days({ hand, x }: { hand: InHand; x: (day: string) => number }) {
  const days = Array.from({ length: daysBetween(hand.start, hand.end) + 1 }, (_, i) => addDays(hand.start, i)).filter(
    (day) => weekday(day) === 1 && Math.abs(daysBetween(hand.today, day)) > 2,
  );
  return (
    <ol className="days" aria-hidden="true">
      {days.map((day) => (
        <li key={day} style={{ left: x(day) }}>
          {dateOf(day) <= 7 || day === days[0] ? dayShort(day) : dateOf(day)}
        </li>
      ))}
      <li className="now" style={{ left: x(hand.today) }}>
        {dayShort(hand.today)}
      </li>
    </ol>
  );
}
