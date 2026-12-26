// The thread (ADR-0027): money in hand as strands, each worth the same (1.000 TL for most people). Time runs along it.
// An income's strands join it, a payment's leave it, and the golden ones are those still there when everything is paid.
// This file only reckons the lines; it knows nothing of React, colours or days.
//
// "Along" is the way time runs, "across" is the thread's thickness: along x and across y when the thread lies (wide
// windows), along y and across x when it hangs (phones). The first strand lies on the straight edge, new ones join at
// the other side, and the outermost leave first, so no two ever cross.

/** What a strand is: one that stays with the user, one that passes, one put aside, or the empty place of a missing one. */
export type Tone = "stay" | "pass" | "aside" | "lack";

/** A place along the thread where strands join or leave. */
export interface Stop {
  at: number; // along
  bring?: number; // strands that join
  take?: number; // strands that leave
  aside?: boolean; // they go to the savings: still the user's own
  lack?: number; // of what is asked for, how many are not there
  reach: number; // across: how far the leaving ones go
  from?: number; // across: where these joining ones come from, when not from where the shape says
  guess?: boolean; // it has not happened yet
}

export interface Shape {
  start: number; // strands at the beginning
  stay: number; // golden ones, counted from the straight edge
  pitch: number; // from one strand to the next
  edge: number; // across, where the straight edge is
  begin: number; // along, where the strands come in
  length: number; // along, where they go out
  now: number; // along: what is after it is a guess
  bend: number; // the smallest radius
  pour: "over" | "under"; // whether joining strands come over the straight edge or from the open side
  from: number; // across: where joining strands come from
  hanging?: boolean; // along is y
}

/** A line to draw: its path, what it is, and whether it is a guess (drawn dashed). */
export interface Strand {
  d: string;
  tone: Tone;
  guess: boolean;
  order: number;
}

type Point = readonly [along: number, across: number];

interface Piece {
  points: Point[];
  arcs: Map<number, number>; // the points reached by an arc, with its radius
  tone: Tone;
  isGuess: boolean;
}

interface Line {
  index: number;
  piece: Piece;
}

interface Drawn {
  piece: Piece;
  order: number;
  isKnown?: boolean; // it left before now, so no part of it is a guess
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** A line through its points, some of its corners arcs; which way an arc turns follows from the points beside it. */
function draw({ points, arcs }: Piece, hanging: boolean): string {
  const put = ([along, across]: Point): string =>
    hanging ? `${round(across)} ${round(along)}` : `${round(along)} ${round(across)}`;
  return points
    .map((point, i) => {
      if (i === 0) {
        return `M${put(point)}`;
      }
      const radius = arcs.get(i);
      if (!radius) {
        return `L${put(point)}`;
      }
      const before = points[i - 1] ?? point;
      const from = points[i - 2] ?? before;
      // The turn's side: the cross product of the way in and the way to the arc's end.
      const cross =
        (before[0] - from[0]) * (point[1] - before[1]) - (before[1] - from[1]) * (point[0] - before[0]);
      const sweep = hanging ? cross < 0 : cross > 0;
      return `A${round(radius)} ${round(radius)} 0 0 ${sweep ? 1 : 0} ${put(point)}`;
    })
    .join("");
}

/** The line cut at now: what comes before it is known, the rest a guess. An arc is not cut: it belongs to its end. */
function cut(piece: Piece, now: number): [Piece | null, Piece | null] {
  const { points, arcs } = piece;
  if (piece.isGuess || (points[0]?.[0] ?? 0) > now) {
    return [null, piece];
  }
  const next = points.findIndex((point) => point[0] > now);
  if (next < 0) {
    return [piece, null];
  }
  const isArc = arcs.has(next);
  const before = points[next - 1] ?? [now, 0];
  const middle: Point = isArc ? before : [now, points[next]?.[1] ?? 0];
  const pick = (from: number, to: number, by: number): Map<number, number> =>
    new Map([...arcs].filter(([i]) => i >= from && i < to).map(([i, radius]) => [i + by, radius]));
  return [
    { ...piece, points: isArc ? points.slice(0, next) : [...points.slice(0, next), middle], arcs: pick(0, next, 0) },
    { ...piece, points: [middle, ...points.slice(next)], arcs: pick(next, points.length, 1 - next) },
  ];
}

/** Joining strands, bent round one centre so that they stay side by side. */
function join(shape: Shape, stop: Stop, first: number, tone: (index: number) => Tone): Line[] {
  const { pitch, edge, bend } = shape;
  const count = stop.bring ?? 0;
  const over = shape.pour === "over";
  const centre = stop.at + bend;
  return Array.from({ length: count }, (_, k) => {
    const index = first + k;
    const across = edge + index * pitch;
    const radius = bend + (over ? k : count - 1 - k) * pitch;
    const lane = centre - radius;
    const turn = over ? across - radius : across + radius;
    return {
      index,
      piece: {
        points: [[lane, stop.from ?? shape.from], [lane, turn], [centre, across]],
        arcs: new Map([[2, radius]]),
        tone: tone(index),
        isGuess: stop.guess ?? false,
      },
    };
  });
}

/** The strands a stop takes, the outermost first, turned down to where it reaches; what is missing falls as a trace. */
function leave(shape: Shape, stop: Stop, lines: Line[]): Drawn[] {
  const { pitch, edge, bend } = shape;
  const drawn: Drawn[] = [];
  const outer = edge + (lines.length - 1) * pitch;
  const take = Math.min(stop.take ?? 0, lines.length);
  const centre = stop.at - bend;
  for (let k = 0; k < take; k += 1) {
    const line = lines.pop();
    if (!line) {
      break;
    }
    const { piece } = line;
    const radius = bend + k * pitch;
    piece.points.push(
      [centre, edge + line.index * pitch],
      [centre + radius, outer + bend],
      [centre + radius, Math.max(stop.reach, outer + bend)],
    );
    piece.arcs.set(piece.points.length - 2, radius);
    drawn.push({
      piece: { ...piece, tone: stop.aside ? "aside" : piece.tone },
      order: line.index,
      isKnown: !stop.guess,
    });
  }
  for (let k = 0; k < (stop.lack ?? 0); k += 1) {
    const lane = stop.at + (take + k) * pitch;
    drawn.push({
      piece: { points: [[lane, edge], [lane, stop.reach]], arcs: new Map(), tone: "lack", isGuess: true },
      order: k,
    });
  }
  return drawn;
}

/** A shape and its stops on whole pixels, where a line can be sharp. */
function onPixels(shape: Shape, stops: readonly Stop[]): [Shape, Stop[]] {
  const whole = Math.round;
  return [
    { ...shape, edge: whole(shape.edge), begin: whole(shape.begin), from: whole(shape.from) },
    stops.map((stop) => ({ ...stop, at: whole(stop.at), reach: whole(stop.reach) })),
  ];
}

/** The thread's lines through its stops, in their order along it. */
export function weave(wanted: Shape, places: readonly Stop[]): Strand[] {
  const [shape, stops] = onPixels(wanted, places);
  const { pitch, edge, hanging = false } = shape;
  const tone = (index: number): Tone => (index < shape.stay ? "stay" : "pass");
  const lines: Line[] = Array.from({ length: shape.start }, (_, index) => ({
    index,
    piece: { points: [[shape.begin, edge + index * pitch]], arcs: new Map(), tone: tone(index), isGuess: false },
  }));
  const drawn: Drawn[] = [];
  for (const stop of stops) {
    lines.push(...join(shape, stop, lines.length, tone));
    drawn.push(...leave(shape, stop, lines));
  }
  for (const line of lines) {
    line.piece.points.push([shape.length, edge + line.index * pitch]);
    drawn.push({ piece: line.piece, order: line.index });
  }
  return drawn.flatMap(({ piece, order, isKnown }) => {
    const [known, guess] = isKnown && !piece.isGuess ? [piece, null] : cut(piece, shape.now);
    const strands: Strand[] = [];
    if (known) {
      strands.push({ d: draw(known, hanging), tone: piece.tone, guess: false, order });
    }
    if (guess) {
      strands.push({ d: draw(guess, hanging), tone: piece.tone, guess: true, order });
    }
    return strands;
  });
}

const UNITS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000];
const LARGEST = 1_000_000;

/** One strand's worth in minor units, so that the most there ever is gives a thread and not a sheet: 1.000 TL for most. */
export function unitFor(most: number, strands = 110): number {
  return (UNITS.find((step) => most / 100 / step <= strands) ?? LARGEST) * 100;
}
