// What a document is called in a list: the archive's readable name without its days and its ending, which stand beside
// it, and its long numbers cut to their last digits.

const DAYS = /^\d{4}-\d{2}-\d{2}(?:\s-\s\d{4}-\d{2}-\d{2})?\s+/;
const COPY = /\s*\(\d+\)$/;
const ENDING = /\.[a-z0-9]{2,5}$/i;
const LONG = /(?<!\d)(?:\d{3,4}-)?\d{3,}?(\d{4})(-\d{2,4})?(?![\d-])/g;

export function paperName(name: string): string {
  const bare = name.replace(ENDING, "").replace(COPY, "").replace(DAYS, "").trim();
  return (bare || name).replace(LONG, (whole: string, last: string, sub: string | undefined) =>
    whole.replace(/\D/g, "").length > 6 ? `•${last}${sub ?? ""}` : whole,
  );
}

/** What a document without rows is: one no reader could read, or one that has none to read. */
export const unreadOf = (status: string): "unreadable" | "unprocessed" =>
  status === "unreadable" ? "unreadable" : "unprocessed";
