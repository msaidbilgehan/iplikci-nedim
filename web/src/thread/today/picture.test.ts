import { describe, expect, it } from "vitest";

import { handMove, inHand, payday, tl } from "../../test/server";
import { type Canvas, leftWith, picture, stepsOf } from "./picture";

const CANVAS: Canvas = { width: 1280, edge: 200, pitch: 2, most: 80, words: 120 };
const measure = (text: string, size: number): number => text.length * size * 0.55;
const WISH = "Alacağınız şey";
const draw = (hand = inHand(), wished: { day: string; amount: number }[] = []) => {
  const steps = stepsOf(hand, wished, WISH);
  return { steps, drawn: picture(hand, steps, CANVAS, measure) };
};
/** How many strands go on to the right edge. */
const ending = (d: string): boolean => new RegExp(`L${CANVAS.width} `).test(d);

describe("the thread of Bugün", () => {
  it("knows the incomes that carry the month and what is still a guess", () => {
    const { steps } = draw();
    expect(steps.filter((step) => step.isMain).map((step) => step.day)).toEqual(["2026-11-01", "2026-12-01"]);
    expect(steps.filter((step) => step.isGuess).map((step) => step.title)).toEqual([
      "Örnek Kart •1234",
      "Örnek İşveren A.Ş.",
      "Örnek Ev Sahibi",
    ]);
  });

  it("keeps golden what is left before the next income", () => {
    const { drawn } = draw();
    expect(drawn.unit).toBe(100_000); // 1.000 TL a strand
    const golden = drawn.strands.filter((strand) => strand.tone === "stay" && ending(strand.d));
    expect(golden).toHaveLength(33); // 33.000 TL
  });

  it("writes the falls' words without any over another", () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      handMove({ day: `2026-11-${17 + Math.floor(i / 3)}`, title: `Örnek Ödeme ${i}`, amount: tl(100_000 + i * 10_000) }),
    );
    const base = inHand();
    const { drawn } = draw({ ...base, moves: [...base.moves, ...many] });
    expect(drawn.falls.length).toBeLessThanOrEqual(8);
    const boxes = drawn.falls.map((fall) => ({
      left: fall.left,
      right: fall.left + measure(fall.title, 13),
      top: fall.top,
      bottom: fall.top + 36,
    }));
    for (const [i, a] of boxes.entries()) {
      expect(a.right).toBeLessThanOrEqual(CANVAS.width);
      for (const b of boxes.slice(i + 1)) {
        expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(false);
      }
    }
  });

  it("lets what is expected today fall after today, and today stand before it", () => {
    const base = inHand();
    const { drawn } = draw({
      ...base,
      moves: [...base.moves, handMove({ day: base.today, title: "Örnek Fatura", amount: tl(300_000) })],
      days: base.days.map((one) => (one.day > base.today ? { ...one, balance: tl(one.balance.minor - 300_000) } : one)),
    });
    const due = drawn.falls.find((fall) => fall.title === "Örnek Fatura");
    expect(due?.x).toBeGreaterThan(drawn.x(base.today));
    expect(drawn.value(base.today)).toBe(4_500_000);
  });

  it("takes a wish off what is left from its day on", () => {
    const hand = inHand();
    const { steps, drawn } = draw(hand, [{ day: "2026-11-20", amount: 650_000 }]);
    expect(leftWith(hand, steps)).toBe(3_300_000 - 650_000);
    expect(drawn.value("2026-11-19")).toBe(4_420_000);
    expect(drawn.value("2026-11-20")).toBe(4_400_000 - 650_000);
    expect(drawn.falls.some((fall) => fall.step.isWished)).toBe(true);
  });

  it.each([
    [1, "the day before an income"],
    [0, "the day of an income"],
  ])("takes a wish off what is left once today's payments are made (%i: %s)", (days) => {
    const hand = payday(days); // 30.000 TL, today's rent of 15.000 still to be paid
    const left = (amount: number): number => leftWith(hand, stepsOf(hand, amount ? [{ day: hand.today, amount }] : [], WISH));
    expect([left(0), left(1_000_000), left(2_500_000)]).toEqual([1_500_000, 500_000, -1_000_000]);
  });

  it.each([1, 0])("leaves the headline and Nedim beside the income that joins, %i days before it", (days) => {
    const { drawn } = draw(payday(days));
    const join = drawn.joins.find((one) => one.step.isNext)!;
    expect(drawn.room.after).toBeGreaterThan(join.x);
    expect(CANVAS.width - drawn.room.right).toBeLessThanOrEqual(join.x - join.count * CANVAS.pitch);
    const golden = drawn.strands.filter((strand) => strand.tone === "stay" && ending(strand.d));
    expect(golden).toHaveLength(15);
  });

  it("marks what there is no money for, and keeps nothing golden then", () => {
    const { steps, drawn } = draw(inHand(), [{ day: "2026-11-20", amount: 6_000_000 }]);
    expect(leftWith(inHand(), steps)).toBeLessThan(0);
    expect(drawn.falls.find((fall) => fall.step.isWished)?.lack).toBeGreaterThan(0);
    expect(drawn.strands.some((strand) => strand.tone === "lack")).toBe(true);
    expect(drawn.strands.some((strand) => strand.tone === "stay")).toBe(false);
  });
});
