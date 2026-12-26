import { describe, expect, it } from "vitest";

import { type Fall, fall, gathered } from "./falls";

const one = (key: string, tl: number): Fall => ({ key, title: key, amount: tl * 100 });
const rest = (others: readonly Fall[]): Fall => ({
  key: "rest",
  title: `${others.length} tür daha`,
  amount: others.reduce((sum, { amount }) => sum + amount, 0),
});
const FALLS = [one("kafe", 900), one("kira", 23000), one("market", 9000), one("oyun", 300), one("ulaşım", 4000)];
const CANVAS = { width: 1400, edge: 200, pitch: 2, unit: 100_000 };
const measure = () => 100;

describe("gathered", () => {
  it("names the largest first and gathers the rest", () => {
    expect(gathered(FALLS, 2, 0, rest).map(({ key }) => key)).toEqual(["kira", "market", "rest"]);
    expect(gathered(FALLS, 2, 0, rest).at(-1)?.amount).toBe(520000);
  });

  it("gathers what is too small to draw, and leaves out what took nothing", () => {
    const found = gathered([...FALLS, one("iade", 0)], 9, 50_000, rest);
    expect(found.map(({ key }) => key)).toEqual(["kira", "market", "ulaşım", "kafe", "oyun"]); // one alone keeps its name
    expect(gathered([...FALLS, one("çiçek", 200)], 9, 50_000, rest).at(-1)?.title).toBe("2 tür daha");
  });
});

describe("fall", () => {
  const money = { start: 4_000_000, stay: 280_000, most: 7 };

  it("lets each place take its own strands, and leaves what stays golden", () => {
    const { falls, strands } = fall(FALLS, money, CANVAS, rest, measure);
    expect(falls.map(({ key }) => key)).toEqual(["kira", "market", "ulaşım", "kafe", "oyun"]);
    expect(strands.filter(({ tone }) => tone === "stay")).toHaveLength(3); // 2.800 TL
    expect(strands).toHaveLength(40);
  });

  it("puts the words one after another, each under its strands", () => {
    const { places, height } = fall(FALLS, money, CANVAS, rest, measure);
    const xs = places.map(({ x }) => x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs.at(-1)! + 100).toBeLessThan(CANVAS.width);
    expect(height).toBeGreaterThan(Math.max(...places.map(({ top }) => top)));
  });

  it("names fewer places where the window is narrow", () => {
    const { falls, places } = fall(FALLS, money, { ...CANVAS, width: 720 }, rest, measure);
    expect(falls.at(-1)?.key).toBe("rest");
    expect(places.at(-1)!.x + 100).toBeLessThan(720);
  });

  it("draws a month in which more went than came as all of it going", () => {
    const { strands } = fall(FALLS, { start: 3_720_000, stay: 0, most: 7 }, CANVAS, rest, measure);
    expect(strands.some(({ tone }) => tone === "stay")).toBe(false);
  });
});
