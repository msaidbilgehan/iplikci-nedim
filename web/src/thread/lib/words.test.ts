import { describe, expect, it } from "vitest";

import { addMonths, dayFull, dayName, dayShort, edge, inMonth, monthEnd, monthName, near, onDay, stretch } from "./days";
import { digits, exact, tl, whole } from "./money";

const TODAY = "2026-12-26"; // a Saturday

describe("days", () => {
  it("are named as one says them, the year only when it is another one and not close by", () => {
    expect(dayName("2026-12-26", TODAY)).toBe("26 Aralık");
    expect(dayName("2025-10-03", TODAY)).toBe("3 Ekim 2025");
    expect(dayName("2027-01-04", TODAY)).toBe("4 Ocak");
    expect(dayName("2027-08-04", TODAY)).toBe("4 Ağustos 2027");
    expect(dayShort("2026-11-15")).toBe("15 Kas");
    expect(dayShort("2025-11-15", TODAY)).toBe("15 Kas 25");
    expect(dayFull("2026-12-26", TODAY)).toBe("26 Aralık Cumartesi");
    expect(onDay("2026-12-26", TODAY)).toBe("26 Aralık’ta");
    expect(onDay("2027-09-05", TODAY)).toBe("5 Eylül 2027’de");
  });

  it("near today are bugün, yarın, dün or their weekday", () => {
    expect(near("2026-12-26", TODAY)).toBe("bugün");
    expect(near("2026-12-27", TODAY)).toBe("yarın");
    expect(near("2026-12-25", TODAY)).toBe("dün");
    expect(near("2026-12-28", TODAY)).toBe("pazartesi");
    expect(near("2027-01-02", TODAY)).toBe("2 Ocak");
    expect(near("2026-12-20", TODAY)).toBe("20 Aralık");
    expect(edge("2026-12-25", TODAY)).toBe("Dün");
    expect(edge("2026-12-28", TODAY)).toBe("28 Ara");
  });

  it("make months and stretches", () => {
    expect(monthName("2026-12", TODAY)).toBe("Aralık");
    expect(monthName("2025-07", TODAY)).toBe("Temmuz 2025");
    expect(inMonth("2026-11", TODAY)).toBe("Kasım’da");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -2)).toBe("2025-11");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(stretch("2026-07-12", "2026-07-19", TODAY)).toBe("12–19 Temmuz");
    expect(stretch("2026-06-28", "2026-07-04", TODAY)).toBe("28 Haziran – 4 Temmuz");
  });
});

describe("amounts", () => {
  it("are whole where one reads how things stand, and to the kuruş beside the bank's", () => {
    expect(whole(tl(942_050))).toBe("9.421\u00a0TL");
    expect(whole(tl(-318_000))).toBe("−3.180\u00a0TL");
    expect(exact(tl(891_240))).toBe("8.912,40\u00a0TL");
    expect(digits(tl(891_240))).toBe("8.912,40");
    expect(whole({ minor: 125_000, currency: "EUR" })).toBe("1.250\u00a0€");
    expect(whole({ minor: 250, currency: "GR" })).toBe("2,50\u00a0gram altın");
  });

  it("never round something to nothing", () => {
    expect(whole(tl(40))).toBe("0,40\u00a0TL");
    expect(whole(tl(0))).toBe("0\u00a0TL");
  });
});
