import { describe, expect, it } from "vitest";

import { QUESTIONS, question, todo } from "../../test/server";
import { asksOf } from "./asks";

describe("asksOf", () => {
  it("asks about the papers of a kind together and about every unknown place on its own", () => {
    const asks = asksOf([
      ...QUESTIONS.items,
      question({ key: "uncategorized:b", kind: "todo", todo: todo({ key: "uncategorized:b", title: "Başka Kafe" }) }),
    ]);
    expect(asks.map((ask) => [ask.kind, ask.keys.length])).toEqual([
      ["due", 1],
      ["twice", 1],
      ["what", 1],
      ["papers", 2],
      ["what", 1],
    ]);
  });

  it("keeps the service's order, the most pressing first", () => {
    expect(asksOf(QUESTIONS.items).map((ask) => ask.id)).toEqual([
      "due:Örnek Kart •1234:2026-11-16",
      "twice:fp-1+fp-2",
      "uncategorized:ORNEK",
      "evidence:bir",
    ]);
  });
});
