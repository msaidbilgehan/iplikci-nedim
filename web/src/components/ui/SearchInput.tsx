// A screen's text search, sent once the typing pauses (useTypedSearch).

import { useId } from "react";

import { useTypedSearch } from "../../hooks/useTypedSearch";
import { cn } from "../../lib/cn";

const INPUT = cn(
  "min-h-11 w-full rounded-md border px-3 text-sm",
  "border-zinc-300 bg-white text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
);

interface SearchInputProps {
  label: string;
  hint: string; // where it looks: "Açıklama, işyeri, not ya da etiket"
  value: string; // the search the address holds
  onChange: (q: string) => void;
}

export function SearchInput({ label, hint, value, onChange }: SearchInputProps) {
  const id = useId();
  const hintId = useId();
  const [text, setText] = useTypedSearch(value, onChange);
  return (
    // Wide enough to type in, or on a line of its own on a phone's screen.
    <div className="flex min-w-60 flex-1 flex-col gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="search"
        value={text}
        aria-describedby={hintId}
        onChange={(event) => setText(event.target.value)}
        className={INPUT}
      />
      <span id={hintId} className="text-xs text-zinc-600 dark:text-zinc-300">
        {hint}
      </span>
    </div>
  );
}
