import { describe, expect, it } from "vitest";

import { monthEndDetail, tl } from "../../test/server";
import { changesOf, fallsOf, restOf, standingOf } from "./month";

const WORDS = { people: "Kişilere", debt: "Borç anaparası", note: (by: number) => `${by / 100}` };
const line = (name: string, amount: number, usual: number | null) => ({
  name,
  slot: 1,
  amount: tl(amount * 100),
  usual: usual === null ? null : tl(usual * 100),
  count: 1,
  largest: null,
  largest_title: "",
});
const LINES = [line("Kira", 15000, 15000), line("Market", 6000, 4000), line("Kafe", 900, 800), line("Tatil", 9000, 0)];
const detail = (status: "closed" | "running" | "waiting" | "missing", nearly = false) => {
  const found = monthEndDetail("2026-09", { lines: LINES, typical: tl(2000000) });
  return {
    ...found,
    month: {
      ...found.month,
      status,
      nearly_complete: nearly,
      totals: { ...found.month.totals, people: tl(250000), debt: tl(0) },
    },
  };
};

describe("standingOf", () => {
  it("reads a month little of which is to come as whole", () => {
    expect(standingOf(detail("waiting", true).month)).toBe("whole");
    expect(standingOf(detail("waiting").month)).toBe("growing");
    expect(standingOf(detail("missing").month)).toBe("missing");
    expect(standingOf(detail("running").month)).toBe("running");
  });
});

describe("fallsOf", () => {
  it("lets the spending fall by category, and the money sent to people beside it", () => {
    const falls = fallsOf(detail("closed"), WORDS);
    expect(falls.map(({ title }) => title)).toEqual(["Kira", "Market", "Kafe", "Tatil", "Kişilere"]);
    expect(falls.find(({ key }) => key === "people")?.to).toBe(
      "/islemler?from=2026-09-01&to=2026-09-30&kind=p2p_transfer",
    );
  });

  it("notes what moved enough to be news, in a whole month alone", () => {
    const notes = (status: "closed" | "running") =>
      Object.fromEntries(fallsOf(detail(status), WORDS).map(({ key, note }) => [key, note]));
    // Market by 2.000 TL; Kafe by 100 TL is no news, and Tatil, which usually takes nothing, is new as a whole.
    expect(notes("closed")).toEqual({ Kira: undefined, Market: "2000", Kafe: undefined, Tatil: undefined, people: undefined });
    expect(notes("running").Market).toBeUndefined();
  });
});

describe("restOf", () => {
  const rest = restOf("2026-09", (count) => `${count} tür daha`);
  const falls = fallsOf(detail("closed"), WORDS);

  it("leads to the movements of the categories it gathers", () => {
    const found = rest(falls.filter(({ key }) => key === "Kafe" || key === "Market"));
    expect(found).toMatchObject({ title: "2 tür daha", amount: 690000, note: "market, kafe" });
    expect(found.to).toContain("category=Market&category=Kafe");
  });

  it("leads to all that went when it holds more than spending", () => {
    expect(rest(falls.slice(3)).to).toContain("kind=p2p_transfer&kind=loan_principal");
  });
});

describe("changesOf", () => {
  it("lists what moved most, the new among them", () => {
    expect(changesOf(detail("closed")).map(({ name, by, isNew }) => [name, by / 100, isNew])).toEqual([
      ["Tatil", 9000, true],
      ["Market", 2000, false],
    ]);
  });
});
