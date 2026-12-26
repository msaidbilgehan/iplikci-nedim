import { describe, expect, it } from "vitest";

import { accountName, clip, shortName } from "./names";

describe("names", () => {
  it("leave a company's legal form out", () => {
    expect(shortName("Örnek İşveren A.Ş.")).toBe("Örnek İşveren");
    expect(shortName("Örnek Gıda San. ve Tic. Ltd. Şti.")).toBe("Örnek Gıda");
    expect(shortName("Migros")).toBe("Migros");
    expect(shortName("AŞ")).toBe("AŞ");
  });

  it("are cut at a word where they are too long", () => {
    expect(clip("Veli Örneksoy Kira Ödemesi", 20)).toBe("Veli Örneksoy Kira…");
    expect(clip("Migros", 20)).toBe("Migros");
    expect(clip("Çokuzunbirkelimedirbu", 10)).toBe("Çokuzunbir…");
  });

  it("tell an account by its last digits", () => {
    expect(accountName("TEB Vadesiz TL 123456789")).toBe("TEB Vadesiz TL •6789");
    expect(accountName("İş Bankası Vadesiz TL 1234-0123456")).toBe("İş Bankası Vadesiz TL •3456");
    expect(accountName("Garanti BBVA Yatırım 1234567-101")).toBe("Garanti BBVA Yatırım •4567-101");
    expect(accountName("TEB Bonus •4321")).toBe("TEB Bonus •4321");
  });
});
