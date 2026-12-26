// What is typed into a search box, sent once the typing pauses: the address keeps one entry for it, not one per letter.
// When the address changes from elsewhere (a chip took the search off, a link brought another), the box follows it.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const PAUSE_MS = 300;

/**
 * @param value the search the address holds
 * @param onChange puts what was typed into the address
 * @returns what the box shows and what sets it as one types
 */
export function useTypedSearch(value: string, onChange: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  const sent = useRef(value);
  useLayoutEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text.trim() === sent.current.trim()) {
      return undefined;
    }
    const timer = setTimeout(() => {
      sent.current = text.trim();
      latest.current(text);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return [text, setText];
}
