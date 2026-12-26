import { describe, expect, it } from "vitest";

import { type Shape, type Stop, type Strand, unitFor, weave } from "./strands";

const SHAPE: Shape = {
  start: 10, stay: 4, pitch: 2, edge: 100, begin: 0, length: 500, now: 200, bend: 10, pour: "over", from: 0,
};

/** The numbers of a path, in pairs: every point it goes through (an arc's radii and flags left out). */
function points(d: string): [number, number][] {
  return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)|A[\d.]+ [\d.]+ 0 0 [01] (-?[\d.]+) (-?[\d.]+)/g)].map((match) => [
    Number(match[1] ?? match[3]),
    Number(match[2] ?? match[4]),
  ]);
}
const count = (strands: readonly Strand[], tone: Strand["tone"], guess: boolean): number =>
  strands.filter((strand) => strand.tone === tone && strand.guess === guess).length;

describe("weave", () => {
  it("draws every strand from end to end, known until now and a guess after it", () => {
    const strands = weave(SHAPE, []);
    expect(count(strands, "stay", false)).toBe(4);
    expect(count(strands, "stay", true)).toBe(4);
    expect(count(strands, "pass", false)).toBe(6);
    expect(count(strands, "pass", true)).toBe(6);
    for (const strand of strands) {
      const [first, last] = [points(strand.d)[0], points(strand.d).at(-1)];
      expect([first?.[0], last?.[0]]).toEqual(strand.guess ? [200, 500] : [0, 200]);
    }
  });

  it("takes the outermost strands first and leads them down to where the payment's words stand", () => {
    const stops: Stop[] = [{ at: 100, take: 3, reach: 300 }];
    const gone = weave(SHAPE, stops).filter((strand) => points(strand.d).at(-1)?.[1] === 300);
    expect(gone.map((strand) => strand.order).sort()).toEqual([7, 8, 9]);
    expect(gone.every((strand) => !strand.guess)).toBe(true); // it happened before now
    expect(gone.map((strand) => points(strand.d).at(-1)?.[0]).sort()).toEqual([100, 102, 104]);
  });

  it("joins an income's strands beside those already there", () => {
    const stops: Stop[] = [{ at: 300, bring: 5, reach: 0, guess: true }];
    const strands = weave({ ...SHAPE, now: 250 }, stops);
    const joined = strands.filter((strand) => points(strand.d)[0]?.[1] === 0);
    expect(joined).toHaveLength(5);
    expect(joined.every((strand) => strand.guess)).toBe(true);
    expect(joined.map((strand) => points(strand.d).at(-1)?.[1]).sort()).toEqual([120, 122, 124, 126, 128]);
  });

  it("marks what is put aside as the user's own and what is missing as an empty place", () => {
    const strands = weave(SHAPE, [
      { at: 100, take: 2, aside: true, reach: 300 },
      { at: 300, take: 8, lack: 3, reach: 300, guess: true },
    ]);
    expect(count(strands, "aside", false)).toBe(2);
    expect(count(strands, "lack", true)).toBe(3);
    expect(strands.filter((strand) => points(strand.d).at(-1)?.[0] === 500)).toHaveLength(0); // nothing goes on
  });

  it("lies on whole pixels, wherever a day falls", () => {
    const strands = weave({ ...SHAPE, edge: 99.6, now: 0 }, [
      { at: 123.37, take: 3, reach: 280.9, guess: true },
      { at: 300.5, bring: 2, reach: 0, guess: true },
    ]);
    expect(strands.flatMap((strand) => points(strand.d).flat()).filter((place) => !Number.isInteger(place))).toEqual([]);
  });

  it("never takes more strands than there are", () => {
    const strands = weave(SHAPE, [{ at: 100, take: 50, reach: 300 }]);
    expect(new Set(strands.map((strand) => strand.order)).size).toBe(10);
  });

  it("turns the picture for the hanging thread", () => {
    const strands = weave({ ...SHAPE, hanging: true }, []);
    expect(points(strands[0]?.d ?? "")).toEqual([[100, 0], [100, 200]]);
  });
});

describe("unitFor", () => {
  it("keeps the thread a thread: 1.000 TL a strand for most, smaller for little money, larger for much", () => {
    expect(unitFor(60_000_00)).toBe(1000_00);
    expect(unitFor(9_000_00)).toBe(100_00);
    expect(unitFor(5_000_000_00)).toBe(50_000_00);
    expect(unitFor(40_00)).toBe(10_00);
    expect(unitFor(0)).toBe(10_00);
  });
});
