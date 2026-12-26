import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderScreen } from "../../test/render";
import { Sankey } from "./Sankey";

const POINTS = [
  { id: "a", label: "Örnek A", slot: null },
  { id: "b", label: "Örnek B", slot: null },
  { id: "c", label: "Örnek C", slot: null },
];
const band = (source: string, target: string) => ({ key: `${source}${target}`, source, target, value: 10_000 });
const show = (bands: ReturnType<typeof band>[]) =>
  renderScreen(
    <Sankey title="Örnek akış" summary="Özet" points={POINTS} bands={bands} table={<p>her akış satır satır</p>} />,
  );

describe("Sankey", () => {
  it("offers the drawing and its table", () => {
    show([band("a", "b"), band("b", "c")]);
    expect(screen.getByRole("tab", { name: "Tablo" })).toBeVisible();
    expect(screen.queryByText("her akış satır satır")).not.toBeInTheDocument();
  });

  it("shows the table at once when the money goes round and cannot be drawn", () => {
    show([band("a", "b"), band("b", "c"), band("c", "a")]);
    expect(screen.getByText("her akış satır satır")).toBeVisible();
    expect(screen.getByText(/bir tur attığı için akış çizilemiyor/)).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});
