// The strands falling to where money goes, not by day: a month's spending, what every month is bound to. This file
// chooses which places are named and where each falls; it knows nothing of React or colours.

import { type Stop, type Strand, weave } from "./strands";

/** Where some of the money goes. */
export interface Fall {
  key: string;
  title: string;
  amount: number; // in kuruş, above zero
  note?: string | undefined; // one more word under its amount: "1.200 TL fazla"
  to?: string | undefined; // the address of its movements
  aside?: boolean; // to the user's own savings
}

/** The places named, the largest first, and the rest gathered in one: those past `most`, and those too small to draw. */
export function gathered(
  falls: readonly Fall[],
  most: number,
  least: number,
  rest: (others: readonly Fall[]) => Fall,
): Fall[] {
  const sorted = [...falls].filter((fall) => fall.amount > 0).sort((a, b) => b.amount - a.amount);
  const named = sorted.filter((fall, i) => i < most && fall.amount >= least);
  const others = sorted.slice(named.length);
  const [only] = others;
  if (!only) {
    return named;
  }
  return [...named, others.length === 1 ? only : rest(others)];
}

const LEAD = 132; // before the first one: what came, in words
const END = 152; // after the last one: what stays
const NEAREST = 18; // the least room between two of them
const FARTHEST = 150;
const BEND = 10;
const UNDER = 22; // from the turn of the strands to the words
const WORDS = 78; // what the words under them take

export interface FallsCanvas {
  width: number;
  edge: number; // where the thread's straight edge lies
  pitch: number;
  unit: number; // what a strand is worth, in kuruş
}

export interface Fallen {
  falls: readonly Fall[];
  places: readonly { x: number; top: number }[]; // where each one's words stand
  strands: readonly Strand[];
  height: number;
}

export type Measure = (fall: Fall) => number; // the width of its words, in pixels

/** The picture: as many places named as the window has room for, the strands falling to each in turn. */
export function fall(
  all: readonly Fall[],
  { start, stay, most, least }: { start: number; stay: number; most: number; least?: number | undefined },
  { width, edge, pitch, unit }: FallsCanvas,
  rest: (others: readonly Fall[]) => Fall,
  measure: Measure,
): Fallen {
  const count = (minor: number): number => Math.round(minor / unit);
  const widthOf = (one: Fall): number => Math.max(measure(one), count(one.amount) * pitch);
  const room = width - LEAD - END;
  let named = most;
  const smallest = least ?? unit / 2;
  let falls = gathered(all, named, smallest, rest);
  const taken = (): number => falls.reduce((sum, one) => sum + widthOf(one) + NEAREST, 0);
  while (named > 1 && taken() > room) {
    named -= 1;
    falls = gathered(all, named, smallest, rest);
  }
  const wide = falls.map(widthOf);
  const free = room - wide.reduce((sum, one) => sum + one, 0);
  const gap = Math.max(NEAREST, Math.min(FARTHEST, free / Math.max(1, falls.length)));
  const stops: Stop[] = [];
  const places: { x: number; top: number }[] = [];
  let balance = start;
  let left = count(start);
  let x = LEAD;
  falls.forEach((one, i) => {
    balance -= one.amount;
    const after = Math.max(0, count(balance));
    const take = Math.max(0, left - after);
    const top = edge + left * pitch + BEND + take * pitch + UNDER;
    stops.push({ at: x, take, aside: one.aside ?? false, reach: top - 5 });
    places.push({ x, top });
    left = after;
    x += (wide[i] ?? 0) + gap;
  });
  const strands = weave(
    {
      start: count(start),
      stay: count(stay),
      pitch,
      edge,
      begin: 0,
      length: width,
      now: width * 2, // all of it has happened
      bend: BEND,
      pour: "over",
      from: 0,
    },
    stops,
  );
  const deepest = Math.max(edge + count(start) * pitch, ...places.map((place) => place.top));
  return { falls, places, strands, height: deepest + WORDS };
}
