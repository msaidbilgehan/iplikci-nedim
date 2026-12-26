import { describe, expect, it } from "vitest";

import { patternsOf } from "./useRuleEdit";

describe("patternsOf", () => {
  it("takes the place's name where the bank prints it so", () => {
    expect(patternsOf("Örnek Kahve", "ORNEK KAHVE KADIKOY IST")).toEqual([
      "Örnek Kahve",
      "ORNEK KAHVE",
      "KADIKOY",
      "ORNEK",
      "KAHVE",
    ]);
  });

  it("falls back on the words the bank printed, without the marks round them", () => {
    expect(patternsOf("Örnekshop", "*IYZICO* ORNEKMAGAZA 0212")).toEqual(["ORNEKMAGAZA", "IYZICO"]);
  });

  it("gives none for a description of marks and numbers alone", () => {
    expect(patternsOf("Örnek", "** 12345 -")).toEqual([]);
  });
});
