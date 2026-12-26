// The thread falling to where the money goes, on a wide window: what came lies from the left, each place takes its
// strands and is named under them, and what is left goes on to the right, golden. On a narrow one it hangs (Hang.tsx).

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";

import { type Fall, fall, type Measure } from "../lib/falls";
import { tl, whole } from "../lib/money";
import { useBox, useRoom, useTypeface, wordWidth } from "./hooks";
import { Strands } from "./Strands";

const BASE = { roomy: 236, small: 196 }; // where the thread lies under a headline of two lines
const UNDER_WORDS = 62; // between the headline and the thread: what came and what stays, in words
const EMPTY = 320;

interface FallsProps {
  start: number; // in kuruş, what lies at the left
  stay: number; // what is left of it for good
  falls: readonly Fall[];
  rest: (others: readonly Fall[]) => Fall; // those there is no room to name, as one
  most: number; // the most places named
  least?: number; // the smallest amount named, in kuruş; half a strand unless it is said
  unit: number; // what a strand is worth
  legend: string;
  begin?: ReactNode; // over the left end
  end?: ReactNode; // over the right end
  children: ReactNode; // the headline
}

export function Falls({ start, stay, falls, rest, most, least, unit, legend, begin, end, children }: FallsProps) {
  const [ref, width] = useBox<HTMLDivElement>();
  const { isRoomy, pitch } = useRoom();
  const typeface = useTypeface();
  const words = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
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
  }, []);
  const edge = Math.max(isRoomy ? BASE.roomy : BASE.small, tall + UNDER_WORDS);
  const drawn = useMemo(
    () => {
      const wide: Measure = ({ title, amount, note }) =>
        Math.max(wordWidth(title, 13, 400), wordWidth(whole(tl(amount))), note ? wordWidth(note, 13, 400) : 0);
      return width > 100 ? fall(falls, { start, stay, most, least }, { width, edge, pitch, unit }, rest, wide) : null;
    },
    // The typeface changes how wide the words are.
    [falls, start, stay, most, least, width, edge, pitch, unit, rest, typeface],
  );
  return (
    <div ref={ref} className="falls" style={{ height: drawn?.height ?? edge + EMPTY }}>
      {drawn ? (
        <svg width={width} height={drawn.height} aria-hidden="true">
          <Strands strands={drawn.strands} />
        </svg>
      ) : null}
      <div ref={words} className="falls-say">
        {children}
      </div>
      {begin ? (
        <div className="falls-begin" style={{ top: edge - 50 }}>
          {begin}
        </div>
      ) : null}
      {end ? (
        <div className="falls-end" style={{ top: edge - 50 }}>
          {end}
        </div>
      ) : null}
      <ul className="falls-list">
        {drawn?.falls.map((one, i) => (
          <li key={one.key} style={{ left: drawn.places[i]?.x, top: drawn.places[i]?.top }}>
            <FallWords fall={one} />
          </li>
        ))}
      </ul>
      {falls.length > 0 ? <p className="unit">{legend}</p> : null}
    </div>
  );
}

function FallWords({ fall: { title, amount, note, to } }: { fall: Fall }) {
  const words = (
    <>
      {title} <b>{whole(tl(amount))}</b>
      {note ? <small>{note}</small> : null}
    </>
  );
  return to ? (
    <Link className="pull" to={to}>
      {words}
    </Link>
  ) : (
    <span className="pull">{words}</span>
  );
}

/** The same on a hanging thread's row. */
export function FallRow({ fall: { title, amount, note, to } }: { fall: Fall }) {
  const words = (
    <>
      <span>{note ?? ""}</span>
      <b>
        {title}
        <i>{whole(tl(amount))}</i>
      </b>
    </>
  );
  return to ? <Link to={to}>{words}</Link> : <div>{words}</div>;
}
