// The thread of Bugün from the service's answer (F23): the money in hand day by day, what joins it and what leaves it,
// as strands (lib/strands.ts) with the words that stand at their ends. The figures are the service's; only the wish
// ("Bir şey alsam yeter mi?") is taken off here.

import type { HandMove, InHand } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { addDays, daysBetween } from "../lib/days";
import { tl, whole } from "../lib/money";
import { clip, shortName } from "../lib/names";
import { type Stop, type Strand, unitFor, weave } from "../lib/strands";
import type { WishStep } from "./wish";

export const BEND = 10; // the turn of a strand
const LINE = 36; // the height of a label's two lines
const SHORT_POUR = 16; // an income that does not carry the month joins from just above the thread
const NAMED = 8; // the falls with words; more of them would only be read as clutter
const TITLE = 22; // letters of a name beside a strand

export interface Step {
  key: string;
  day: string;
  amount: number; // in kuruş: above zero it comes in
  title: string;
  isAside: boolean; // put aside: still the user's own
  isMain: boolean; // an income that carries the month: the last one or the next
  isNext: boolean; // the income the money has to last until
  isGuess: boolean;
  isWished: boolean;
  late: string | null; // the day it was awaited, once the documents have passed it without it
  to: string | null; // where it leads
}

export interface Fall {
  step: Step;
  title: string;
  x: number; // where its first strand turns down
  left: number; // where its words begin
  top: number;
  bottom: number; // the thread's lower edge where it leaves
  width: number;
  lack: number;
  stop: Stop | null;
}

export interface Join {
  step: Step;
  title: string;
  x: number;
  count: number;
}

export interface Picture {
  strands: Strand[];
  falls: Fall[];
  joins: Join[];
  unit: number; // what a strand is worth
  floor: number; // where the lowest words end
  x: (day: string) => number;
  value: (day: string) => number; // in hand at the day's end, the wish taken off
  room: { left: number; right: number; after: number | null }; // where the headline and Nedim have place
}

/** How the words are measured: the browser's in the app (parts/hooks.ts), a plain rule in the tests. */
export type Measure = (text: string, size: number, weight: number) => number;

const isSame = (a: HandMove, b: HandMove | null): boolean =>
  b !== null && a.day === b.day && a.title === b.title && a.amount.minor === b.amount.minor;

/** What moves the money in hand, day by day; on one day what comes in first, then the largest. */
export function stepsOf(hand: InHand, wished: readonly WishStep[], wishTitle: string): Step[] {
  const known = hand.moves.map(
    (move, i): Step => ({
      key: `${move.day}-${i}`,
      day: move.day,
      amount: move.direction === "in" ? move.amount.minor : -move.amount.minor,
      title: move.title,
      isAside: move.kind === "saving",
      isMain: isSame(move, hand.came) || isSame(move, hand.income),
      isNext: isSame(move, hand.income),
      isGuess: move.expected || move.day >= hand.guess_from,
      isWished: false,
      late: move.late,
      to: move.link ? hrefOf(move.link) : null,
    }),
  );
  const wishes = wished.map(
    (step, i): Step => ({
      key: `istek-${i}`,
      day: step.day,
      amount: -step.amount,
      title: wishTitle,
      isAside: false,
      isMain: false,
      isNext: false,
      isGuess: true,
      isWished: true,
      late: null,
      to: null,
    }),
  );
  return [...known, ...wishes].sort((a, b) => a.day.localeCompare(b.day) || b.amount - a.amount);
}

/** The day a step is drawn on: what is expected today is still to come, so it falls just after today. */
const drawnOn = (step: Step, today: string): string =>
  step.isGuess && step.day === today ? addDays(today, 1) : step.day;

/** What the wish has taken by the end of a day. */
const wishedBy = (steps: readonly Step[], day: string): number =>
  steps.filter((step) => step.isWished && step.day <= day).reduce((sum, step) => sum - step.amount, 0);

/**
 * The least there is from today to the last day the money has to last, the wish taken off. The service's own least counts
 * too: on the last day before an income it has taken off what that day still asks, which the day's balance has not.
 */
export function leftWith(hand: InHand, steps: readonly Step[]): number {
  const lasting = hand.days.filter((one) => one.day >= hand.today && one.day <= hand.last);
  return Math.min(
    ...lasting.map((one) => one.balance.minor - wishedBy(steps, one.day)),
    hand.left.minor - wishedBy(steps, hand.left_day),
  );
}

interface Scale {
  edge: number;
  pitch: number;
  unit: number;
  lead: number; // where the first day begins
  count: (kurus: number) => number;
  x: (day: string) => number;
}

function scaleOf(hand: InHand, { width, edge, pitch, most, words }: Canvas): Scale {
  const unit = unitFor(Math.max(hand.opening.minor, ...hand.days.map((one) => one.balance.minor)), most);
  const count = (kurus: number): number => Math.round(kurus / unit);
  const lead = hand.came ? words + (Math.max(1, count(hand.came.amount.minor)) - 1) * pitch : 40;
  const perDay = (width - lead) / (daysBetween(hand.start, hand.end) + 1.4);
  return { edge, pitch, unit, lead, count, x: (day) => lead + daysBetween(hand.start, day) * perDay };
}

interface Walk {
  stops: Stop[];
  falls: Fall[];
  joins: Join[];
  least: number; // the fewest strands from today on
}

/** Along the days: a stop for what joins and leaves, and for what a usual day takes besides. */
function walk(hand: InHand, steps: readonly Step[], scale: Scale): Walk {
  const { edge, pitch, count, x } = scale;
  const found: Walk = { stops: [], falls: [], joins: [], least: Number.POSITIVE_INFINITY };
  let strands = Math.max(0, count(hand.opening.minor));
  let balance = hand.opening.minor;
  let free = 0; // where the last fall ended, so that the next stands beside it

  const comes = (step: Step): void => {
    const bring = Math.max(0, count(balance) - strands);
    const at = Math.max(x(drawnOn(step, hand.today)), free + bring * pitch);
    found.stops.push({ at, bring, guess: step.isGuess, reach: 0, ...(step.isMain ? {} : { from: edge - SHORT_POUR }) });
    found.joins.push({ step, title: clip(shortName(step.title), TITLE), x: at, count: bring });
    strands += bring;
    free = at + 2 * BEND; // what leaves on the same day turns down once these have joined
  };
  const goes = (step: Step): void => {
    const after = count(balance);
    const take = Math.max(0, strands - Math.max(0, after));
    const lack = after < 0 ? Math.min(Math.max(1, count(-step.amount)), -after) : 0;
    const at = Math.max(x(drawnOn(step, hand.today)), free + 12);
    const bottom = edge + strands * pitch;
    const width = (take + lack) * pitch;
    const stop: Stop | null =
      take + lack > 0
        ? { at, take, lack, aside: step.isAside, guess: step.isGuess, reach: bottom + BEND + width + 8 }
        : null;
    if (stop) {
      free = at + width;
      found.stops.push(stop);
    }
    const title = step.isWished ? step.title : clip(shortName(step.title), TITLE);
    found.falls.push({ step, title, x: at, left: at, top: 0, bottom, width, lack, stop });
    strands -= take;
  };

  for (const { day, balance: end } of hand.days) {
    for (const step of steps.filter((one) => drawnOn(one, hand.today) === day)) {
      balance += step.amount;
      (step.amount > 0 ? comes : goes)(step);
    }
    balance = end.minor - (day === hand.today ? 0 : wishedBy(steps, day));
    const now = Math.max(0, count(balance));
    const guess = day >= hand.guess_from;
    if (now < strands) {
      const reach = edge + strands * pitch + BEND + 8;
      found.stops.push({ at: Math.max(x(day), free + BEND), take: strands - now, guess, reach });
    } else if (now > strands) {
      found.stops.push({ at: Math.max(x(day), free), bring: now - strands, guess, reach: 0, from: edge - SHORT_POUR });
    }
    strands = now;
    if (day >= hand.today) {
      found.least = Math.min(found.least, strands);
    }
  }
  return found;
}

/** The falls whose words are written: the largest, what was wished for and what there is no money for. */
function named(falls: readonly Fall[]): Fall[] {
  const largest = new Set(
    falls
      .filter((fall) => fall.stop !== null)
      .sort((a, b) => a.step.amount - b.step.amount)
      .slice(0, NAMED),
  );
  return falls.filter((fall) => largest.has(fall) || fall.step.isWished || fall.lack > 0);
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The words at the ends of the strands, from right to left, each as high as those already there allow; the strands then
 * reach down to them. Neither another's words nor a strand that falls further right runs through them, and none stands
 * under the cloth of an income still to join.
 */
function placeWords(falls: readonly Fall[], joins: readonly Join[], scale: Scale, width: number, measure: Measure): number {
  const { edge, pitch } = scale;
  const cloths = joins
    .filter((join) => join.x > scale.lead)
    .map((join) => ({ left: join.x - join.count * pitch, bottom: edge + (join.count + 14) * pitch }));
  const placed: Box[] = [];
  let floor = edge + 60;
  for (const fall of [...falls].reverse()) {
    const wide = Math.max(measure(fall.title, 13, 400), measure(whole(tl(-fall.step.amount)), 15, 500));
    const left = Math.max(8, Math.min(fall.x, width - wide - 12));
    const right = left + wide;
    let top = fall.bottom + BEND + fall.width + 12;
    for (let tries = 0; tries < 60; tries += 1) {
      const hit = placed.find(
        (box) => left < box.right + 12 && box.left < right + 12 && top < box.bottom + 5 && box.top < top + LINE + 5,
      );
      const crossing = placed.find((box) => box.left > fall.x + fall.width && box.left < right + 4 && box.top > top);
      const cloth = cloths.find((one) => left < one.left && right > one.left - 4 && top < one.bottom - 20);
      if (!hit && !crossing && !cloth) {
        break;
      }
      top = hit ? hit.bottom + 6 : crossing ? crossing.bottom + 6 : top + 8;
    }
    fall.left = left;
    fall.top = top;
    placed.push({ left, right, top, bottom: top + LINE });
    floor = Math.max(floor, top + LINE);
    if (fall.stop) {
      fall.stop.reach = top - 4;
    }
  }
  return floor;
}

export interface Canvas {
  width: number;
  edge: number; // where the thread's straight edge lies
  pitch: number; // from one strand to the next
  most: number; // the strands it may have
  words: number; // the room the last income's words need before its strands
}

/** The whole picture on a canvas. */
export function picture(hand: InHand, steps: readonly Step[], canvas: Canvas, measure: Measure): Picture {
  const { width, edge, pitch } = canvas;
  const scale = scaleOf(hand, canvas);
  const { count, x, lead, unit } = scale;
  const { stops, falls: all, joins, least } = walk(hand, steps, scale);
  const falls = named(all);
  const floor = placeWords(falls, joins, scale, width, measure);
  const stay = Math.max(0, Math.min(least, count(Math.max(0, leftWith(hand, steps)))));
  const known = hand.guess_from < hand.today ? hand.guess_from : hand.today;
  const strands = weave(
    {
      start: Math.max(0, count(hand.opening.minor)),
      stay,
      pitch,
      edge,
      begin: 0,
      length: width,
      now: x(known),
      bend: BEND,
      pour: "over",
      from: 0,
    },
    stops,
  );
  const next = joins.find((join) => join.step.isNext);
  const byDay = new Map(hand.days.map((one) => [one.day, one.balance.minor]));
  return {
    strands,
    falls,
    joins,
    unit,
    floor,
    x,
    value: (day) => (byDay.get(day) ?? hand.now.minor) - wishedBy(steps, day),
    room: {
      left: hand.came ? lead + BEND + 14 : lead,
      right: next ? width - (next.x - next.count * pitch) + 20 : 24,
      after: next ? next.x + BEND + 16 : null,
    },
  };
}
