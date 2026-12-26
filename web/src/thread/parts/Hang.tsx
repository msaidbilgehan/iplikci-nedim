// The thread hanging down the left of a narrow window: every row takes its own strands, and what is left goes on down.

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { type Stop, type Strand, weave } from "../lib/strands";
import { Strands } from "./Strands";

const EDGE = 16;
const SOFT = 8; // the turn of a strand
const AIRY = 28; // more strands than this stand closer, so that the words keep their room
/** As many strands as fit beside the words. */
export const HANG_MOST = 38;
const POUR = "pour";

export interface HangRow {
  key: string;
  amount: number; // in kuruş, what it takes
  after: number; // what there is after it
  aside?: boolean;
  body: ReactNode;
}

interface HangProps {
  start: number; // in kuruş, what there is at the top
  rows: readonly HangRow[];
  unit: number; // what a strand is worth
  guessFrom?: string; // the row after which all is a guess
  pour?: { amount: number; body: ReactNode } | undefined; // an income joining at the end
  foot?: ReactNode;
  isKept?: boolean; // what is left stays with the user: golden
  legend: string; // what a strand is worth
  children: ReactNode;
}

interface Marks {
  width: number;
  height: number;
  text: number; // where the words begin
  at: Readonly<Record<string, number>>; // the rows' middles
}

export function Hang({ start, rows, unit, guessFrom, pour, foot, isKept = true, legend, children }: HangProps) {
  const { t } = useTranslation("today");
  const box = useRef<HTMLDivElement>(null);
  const pitch = Math.round(start / unit) > AIRY ? 2 : 2.5;
  const marks = useMarks(box, rows, pour !== undefined);
  const strands = useMemo(
    () => (marks ? hang({ marks, start, rows, unit, pitch, guessFrom, pour: pour?.amount ?? 0, isKept }) : []),
    [marks, start, rows, unit, pitch, guessFrom, pour?.amount, isKept],
  );
  return (
    <div ref={box} className="hanging">
      {marks ? (
        <svg width={marks.width} height={marks.height} aria-hidden="true">
          <Strands strands={strands} />
        </svg>
      ) : null}
      <div className="hang-say">{children}</div>
      <ol className="hang-rows">
        {rows.map((row) => (
          <li key={row.key} data-stop={row.key}>
            {row.body}
          </li>
        ))}
        {pour ? (
          <li className="hang-pour" style={{ paddingBottom: Math.round(pour.amount / unit) * pitch + 60 }}>
            {pour.body}
            <em data-stop={POUR} />
          </li>
        ) : null}
      </ol>
      {foot}
      {rows.length > 0 || pour ? (
        <p className="unit">
          {legend}{" "}
          {isKept ? <Trans t={t} i18nKey="thread.gold" components={{ gold: <i className="gold" /> }} /> : null}{" "}
          {guessFrom ? <Trans t={t} i18nKey="thread.dashed" components={{ guess: <i className="guess" /> }} /> : null}
        </p>
      ) : null}
    </div>
  );
}

/** Where the rows stand, measured again as the words flow. */
function useMarks(box: React.RefObject<HTMLDivElement | null>, rows: readonly HangRow[], hasPour: boolean): Marks | null {
  const [marks, setMarks] = useState<Marks | null>(null);
  useLayoutEffect(() => {
    const field = box.current;
    if (!field) {
      return undefined;
    }
    const measure = (): void => {
      const top = field.getBoundingClientRect().top;
      const at: Record<string, number> = {};
      for (const row of field.querySelectorAll<HTMLElement>("[data-stop]")) {
        const place = (row.querySelector("b") ?? row).getBoundingClientRect(); // the strands lead to the name
        at[row.dataset.stop ?? ""] = place.top - top + place.height / 2;
      }
      const text = Number.parseFloat(getComputedStyle(field).paddingLeft) || 0;
      setMarks({ width: field.clientWidth, height: field.clientHeight, text, at });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(field);
    return () => watch.disconnect();
  }, [box, rows, hasPour]);
  return marks;
}

interface Hung {
  marks: Marks;
  start: number;
  rows: readonly HangRow[];
  unit: number;
  pitch: number;
  guessFrom: string | undefined;
  pour: number;
  isKept: boolean;
}

function hang({ marks, start, rows, unit, pitch, guessFrom, pour, isKept }: Hung): Strand[] {
  const count = (kurus: number): number => Math.round(kurus / unit);
  const stops: Stop[] = [];
  let strands = Math.max(0, count(start));
  for (const row of rows) {
    const after = count(row.after);
    const take = Math.max(0, strands - Math.max(0, after));
    const lack = after < 0 ? Math.max(0, Math.min(Math.max(1, count(row.amount)) - take, -after)) : 0;
    if (take + lack > 0) {
      stops.push({
        at: (marks.at[row.key] ?? 0) - ((take + lack) * pitch) / 2,
        take,
        lack,
        aside: row.aside ?? false,
        guess: guessFrom !== undefined && row.key !== guessFrom,
        reach: marks.text - 10,
      });
    }
    strands -= take;
  }
  const stay = isKept ? strands : 0;
  const bring = count(pour);
  if (bring > 0) {
    stops.push({ at: (marks.at[POUR] ?? 0) + bring * pitch, bring, guess: guessFrom !== undefined, reach: 0 });
  }
  return weave(
    {
      start: Math.max(0, count(start)),
      stay,
      pitch,
      edge: EDGE,
      begin: 0,
      length: marks.height,
      now: guessFrom ? (marks.at[guessFrom] ?? 0) : marks.height * 2,
      bend: SOFT,
      pour: "under",
      from: marks.width,
      hanging: true,
    },
    stops,
  );
}
