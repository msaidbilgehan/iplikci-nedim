// Turkish endings after names, days and numbers that come from data: "26 Aralık’ta", "TEB’in", "%90’a", "5.310 TL’si".
// Words written by hand need none of this, and common nouns change inside ("kitap", "kitaba"): it is for names,
// numbers, times and codes, whose spelling stays. The digits are read as lib/turkish.ts reads them.

import { lastWord } from "../../lib/turkish";

/** By the form with a thin vowel: e (to), i (whom), de (at), den (from), in (whose), le (with), si (its),
 * sinde (in so many of them). */
export type Ending = "e" | "i" | "de" | "den" | "in" | "le" | "si" | "sinde";

const VOWEL = /[aâeıiîoöuûü]/;
/** Names said with a thin last vowel although it is written thick. */
const THIN = /(?:^|[\s-])(?:kemal|cemal|celal|bilal|hilal|nihal|iclal|ikbal|zuhal|zühal|meral|saat|kontrol|final)$/;
/** Signs as they are read. */
const READ: Readonly<Record<string, string>> = { "€": "euro", $: "dolar", "£": "sterlin" };

/** What is heard last: "3,50" ends in "elli", "%24" in "dört", "€" is "euro", TL and QNB are read letter by letter. */
function heard(text: string): string {
  const end = text.trim();
  const last = end.split(/\s+/).at(-1) ?? "";
  const read = READ[last];
  if (read) {
    return read;
  }
  const bare = end.replace(/[^\p{L}\d]+$/u, "");
  const number = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(bare);
  if (number) {
    const [, whole = "0", rest = ""] = number;
    return lastWord(Number(/[1-9]/.test(rest) ? rest : whole.replaceAll(".", "")));
  }
  const spelt = /(?:^|[\s\d.-])(\p{Lu}{1,4})$/u.exec(bare)?.[1];
  const letter = spelt && (spelt.length === 1 || !VOWEL.test(spelt.toLocaleLowerCase("tr"))) ? spelt.at(-1) : undefined;
  if (letter) {
    const small = letter.toLocaleLowerCase("tr");
    return VOWEL.test(small) ? small : `${small}e`;
  }
  return bare.toLocaleLowerCase("tr");
}

/** The ending alone, without the apostrophe. */
export function ending(of: string | number, kind: Ending): string {
  const word = heard(String(of));
  const vowels = [...word].filter((letter) => VOWEL.test(letter));
  const last = THIN.test(word) ? "e" : (vowels.at(-1) ?? "e");
  const isThin = /[eiîöü]/.test(last);
  const isRound = /[oöuûü]/.test(last);
  const endsInVowel = VOWEL.test(word.at(-1) ?? "");
  const isHard = /[fstkçşhp]$/.test(word);
  const wide = isThin ? "e" : "a";
  const narrow = isThin ? (isRound ? "ü" : "i") : isRound ? "u" : "ı";
  switch (kind) {
    case "e":
      return `${endsInVowel ? "y" : ""}${wide}`;
    case "i":
      return `${endsInVowel ? "y" : ""}${narrow}`;
    case "si":
      return `${endsInVowel ? "s" : ""}${narrow}`;
    case "sinde":
      return `${endsInVowel ? "s" : ""}${narrow}nd${wide}`;
    case "in":
      return `${endsInVowel ? "n" : ""}${narrow}n`;
    case "le":
      return `${endsInVowel ? "y" : ""}l${wide}`;
    case "de":
      return `${isHard ? "t" : "d"}${wide}`;
    case "den":
      return `${isHard ? "t" : "d"}${wide}n`;
  }
}

/** A name, a day or an amount with its ending: withEnding("26 Aralık", "de") is "26 Aralık’ta". */
export function withEnding(of: string | number, kind: Ending): string {
  return `${String(of)}’${ending(of, kind)}`;
}
