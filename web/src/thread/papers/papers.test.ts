import { describe, expect, it } from "vitest";

import type { Accounts, Coverage } from "../../api/types";
import { accountItem, tl } from "../../test/server";
import { comingOf, coverOf, isBroken, placeOf } from "./cover";
import { paperName } from "./names";

const TODAY = "2026-11-15";
type Own = Parameters<typeof accountItem>[0];
const account = (id: string, own: Own = {}) => accountItem({ account: { id, label: id }, value: tl(100), ...own });
const accounts = (...items: ReturnType<typeof accountItem>[]): Accounts => ({
  today: TODAY,
  groups: [{ group: "current", assets: tl(0), debts: tl(0), total: tl(0), unvalued: 0, accounts: items }],
  closed: [],
  assets: tl(0),
  debts: tl(0),
  total: tl(0),
  note: "",
  untold: [],
});
const covers = (days: Record<string, [string, string][]>): Coverage => ({
  months: [],
  accounts: Object.entries(days).map(([id, stretches]) => ({
    account: { id, label: id },
    closed: false,
    shares: [],
    stretches: stretches.map(([start, end]) => ({ start, end })),
    link: { screen: "account", id, query: {} },
  })),
});

describe("the days in a document", () => {
  it("break where nothing covers them, and the account with the break comes first", () => {
    const found = coverOf(
      covers({
        tam: [["2026-01-01", "2026-10-31"]],
        eksik: [
          ["2026-01-01", "2026-07-27"],
          ["2026-08-01", "2026-10-31"],
        ],
      }),
      accounts(account("tam"), account("eksik")),
    );
    expect(found.lines.map((line) => line.id)).toEqual(["eksik", "tam"]);
    expect(found.lines[0]?.gaps).toEqual([{ from: "2026-07-28", to: "2026-07-31" }]);
    expect(found.lines.map(isBroken)).toEqual([true, false]);
  });

  it("are shown for the last twelve months, or since the first document", () => {
    const old = coverOf(covers({ a: [["2020-01-01", "2026-10-31"]] }), accounts(account("a")));
    expect(old.window).toEqual({ from: "2025-12-01", to: "2026-11-30" });
    expect(old.lines[0]?.parts).toEqual([{ from: "2025-12-01", to: "2026-10-31" }]);
    const young = coverOf(covers({ a: [["2026-10-20", "2026-10-31"]] }), accounts(account("a")));
    expect(young.months).toEqual(["2026-09", "2026-10", "2026-11"]);
  });

  it("break at the window's beginning when what is missing reaches into it", () => {
    const found = coverOf(
      covers({
        a: [
          ["2025-01-01", "2025-11-20"],
          ["2026-01-01", "2026-10-31"],
        ],
      }),
      accounts(account("a")),
    );
    expect(found.lines[0]?.gaps).toEqual([{ from: "2025-12-01", to: "2025-12-31" }]);
    expect(found.lines[0]?.parts).toEqual([{ from: "2026-01-01", to: "2026-10-31" }]);
  });

  it("leave out what broke before the window and the accounts that are closed", () => {
    const found = coverOf(
      covers({
        a: [
          ["2024-01-01", "2024-02-01"],
          ["2024-05-01", "2026-10-31"],
        ],
        kapali: [["2026-01-01", "2026-02-01"]],
      }),
      accounts(account("a")),
    );
    expect(found.lines.map((line) => [line.id, line.gaps.length])).toEqual([["a", 0]]);
  });

  it("put the cards first, then the accounts for every day, then what is put aside", () => {
    const whole: [string, string][] = [["2026-01-01", "2026-10-31"]];
    const found = coverOf(
      covers({ birikim: whole, gunluk: whole, kart: whole }),
      accounts(account("birikim", { group: "fx" }), account("gunluk"), account("kart", { group: "cards" })),
    );
    expect(found.lines.map((line) => line.id)).toEqual(["kart", "gunluk", "birikim"]);
  });

  it("stand in the picture by their share of it", () => {
    const window = { from: "2026-11-01", to: "2026-11-30" };
    expect(placeOf("2026-11-01", window)).toBe(0);
    expect(placeOf("2026-11-16", window)).toBe(0.5);
  });
});

describe("what comes next", () => {
  it("is the statements of the coming weeks, the soonest first, and who sends them", () => {
    const freshness = account("a").freshness!;
    const found = comingOf(
      accounts(
        account("uzak", { freshness: { ...freshness, expected: "2027-03-01" } }),
        account("elle", { group: "cards", freshness: { ...freshness, expected: "2026-12-05", unmailed: true } }),
        account("gelir", { group: "cards", freshness: { ...freshness, expected: "2026-11-20" } }),
        account("yatirim", { group: "brokerage", freshness: { ...freshness, expected: "2026-11-30" } }),
        account("belirsiz"),
      ),
    );
    expect(found.map(({ id, by }) => [id, by])).toEqual([
      ["gelir", "bank"],
      ["yatirim", null],
      ["elle", "hand"],
    ]);
  });
});

describe("a document's name", () => {
  it("is without the days and the ending that stand beside it, its long numbers cut", () => {
    expect(paperName("2026-11-23 Garanti Bonus 2468 Ekstre.pdf")).toBe("Garanti Bonus 2468 Ekstre");
    expect(paperName("2026-10-01 - 2026-10-31 TEB Vadesiz TL 123456789 Hesap Hareketleri.xls")).toBe(
      "TEB Vadesiz TL •6789 Hesap Hareketleri",
    );
    expect(paperName("2026-09-10 Garanti Yatırım 1234567-101 Hesap Hareketleri (2).pdf")).toBe(
      "Garanti Yatırım •4567-101 Hesap Hareketleri",
    );
  });

  it("stays when it says nothing else", () => {
    expect(paperName("TalimatFormu.pdf")).toBe("TalimatFormu");
    expect(paperName("2026-11-23.pdf")).toBe("2026-11-23");
  });
});
