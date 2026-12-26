// Names as they fit beside a strand: a company without its legal form, an account by its last digits, nothing longer
// than a line can hold. The lists write a name in full.

const FORM = /[\s,]+(?:a\.?\s?ş\.?|ltd\.?\s?(?:şti\.?)?|san\.?|tic\.?|ve tic\.?|inc\.?|llc|gmbh|b\.?v\.?)$/iu;
const LONG_NUMBER = /\s(?:\d{3,4}-)?(\d{5,})(-\d{2,4})?$/; // with a branch before it, or a sub-account after it

/** "Örnek İşveren A.Ş." is "Örnek İşveren". */
export function shortName(title: string): string {
  let name = title.trim();
  while (FORM.test(name) && name.replace(FORM, "").length >= 3) {
    name = name.replace(FORM, "");
  }
  return name;
}

/** Cut to a length at a word where there is one: "Veli Örneksoy Kira…". */
export function clip(text: string, most: number): string {
  if (text.length <= most) {
    return text;
  }
  const cut = text.slice(0, most);
  const space = cut.lastIndexOf(" ");
  return `${(space > most * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** "TEB Vadesiz TL 123456789" is "TEB Vadesiz TL •6789", as a card's own name has it. */
export const accountName = (label: string): string =>
  label.replace(LONG_NUMBER, (_, digits: string, sub: string | undefined) => ` •${digits.slice(-4)}${sub ?? ""}`);
