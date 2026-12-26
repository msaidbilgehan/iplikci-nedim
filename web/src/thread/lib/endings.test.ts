import { describe, expect, it } from "vitest";

import { type Ending, withEnding } from "./endings";

describe("withEnding", () => {
  it.each<[string | number, Ending, string]>([
    ["26 Aralık", "de", "26 Aralık’ta"],
    ["1 Ekim", "de", "1 Ekim’de"],
    ["18 Kasım", "den", "18 Kasım’dan"],
    ["Temmuz", "in", "Temmuz’un"],
    ["Eylül", "in", "Eylül’ün"],
    ["Mart", "e", "Mart’a"],
    ["Ocak", "e", "Ocak’a"],
    ["TEB", "in", "TEB’in"],
    ["QNB", "e", "QNB’ye"],
    ["Garanti", "de", "Garanti’de"],
    ["5.310 TL", "si", "5.310 TL’si"],
    ["5.310 TL", "e", "5.310 TL’ye"],
    ["130 €", "i", "130 €’yu"],
    ["%24", "si", "%24’ü"],
    ["%40", "si", "%40’ı"],
    ["%26", "si", "%26’sı"],
    [12, "sinde", "12’sinde"],
    [9, "sinde", "9’unda"],
    [15, "de", "15’te"],
    [2026, "de", "2026’da"],
    [1000, "den", "1000’den"],
    ["3,50", "e", "3,50’ye"],
  ])("%s with -%s is %s", (of, kind, expected) => {
    expect(withEnding(of, kind)).toBe(expected);
  });
});
