import { afterAll, describe, expect, it } from "vitest";

import i18n from "../i18n";
import words from "../locales/tr/overlay.json";
import { putOurWordsOver } from "./overlay";

type Words = { [key: string]: string | Words };
const FILES = import.meta.glob<{ default: Words }>("../locales/tr/*.json", { eager: true });

function leaves(tree: Words, path: string[] = []): [path: string[], text: string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[[...path, key], value] as [string[], string]] : leaves(value, [...path, key]),
  );
}
const given = (text: string): string[] => [...text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((found) => found[1] ?? "").sort();

/** The words the older interface has under a path: "fx", "summary", "total". */
function theirs([namespace = "", ...path]: string[]): string | Words | undefined {
  return path.reduce<string | Words | undefined>(
    (at, key) => (typeof at === "object" ? at[key] : undefined),
    FILES[`../locales/tr/${namespace}.json`]?.default,
  );
}

describe("the thread's words over the older parts'", () => {
  const ours = leaves(words);
  afterAll(() => {
    for (const namespace of Object.keys(words)) {
      const file = FILES[`../locales/tr/${namespace}.json`]?.default;
      i18n.addResourceBundle("tr", namespace, file, true, true); // the words every other test expects
    }
  });

  it.each(ours.map(([path, text]) => [path.join("."), path, text] as const))("%s is theirs to change", (_, path, text) => {
    const before = theirs(path);
    expect(before).toEqual(expect.any(String));
    expect(before).not.toBe(text);
    expect(given(text)).toEqual(given(String(before)));
  });

  it("change only those: the rest of a namespace stays", () => {
    putOurWordsOver();
    expect(i18n.t("fx:summary.total")).toBe("Sizin olan");
    expect(i18n.t("fx:currency.EUR")).toBe("Euro");
  });
});
