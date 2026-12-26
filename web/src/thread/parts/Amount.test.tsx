import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Tally } from "./Amount";

const TL = 100; // kuruş

/** Where an amount's strands stand, and the piece they are when they are too many to stand apart. */
function drawn(lira: number) {
  const { container } = render(<Tally minor={lira * TL} />);
  const path = container.querySelector("path");
  const places = [...(path?.getAttribute("d") ?? "").matchAll(/M(-?[\d.]+) \d+V/g)].map((found) => Number(found[1]));
  return { places, isPiece: path?.hasAttribute("stroke-opacity") ?? false };
}

describe("the strands beside an amount", () => {
  it("are one for every thousand lira, in the middle of a pixel", () => {
    for (const lira of [1_000, 12_000, 28_000, 35_000, 42_000]) {
      const { places } = drawn(lira);
      expect(places).toHaveLength(lira / 1_000);
      expect(places.every((place) => place >= 0 && place % 1 === 0.5)).toBe(true);
    }
  });

  it("are one short one for less than half of that, and one piece when the room cannot hold them apart", () => {
    expect(drawn(400).places).toHaveLength(1);
    expect(drawn(80_000)).toEqual({ places: [], isPiece: true });
  });
});
