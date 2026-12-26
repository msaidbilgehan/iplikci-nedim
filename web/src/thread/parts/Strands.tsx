// The strands drawn, the golden ones above the others. Their places are whole pixels (lib/strands.ts); half a pixel on, a
// strand runs through the middle of its own, and on a plain screen it does not melt into the next one.

import type { Strand, Tone } from "../lib/strands";

/** In the order they are drawn, with the class each has in strands.css. */
const TONES: ReadonlyArray<readonly [tone: Tone, className: string]> = [
  ["pass", "s-pass"],
  ["aside", "s-aside"],
  ["stay", "s-stay"],
  ["lack", "s-lack"],
];

export function Strands({ strands }: { strands: readonly Strand[] }) {
  return (
    <g className="strands" transform="translate(0.5 0.5)">
      {TONES.map(([tone, className]) => {
        const own = strands.filter((strand) => strand.tone === tone);
        return (
          <g key={tone} className={className}>
            <path
              d={own
                .filter((strand) => !strand.guess)
                .map((strand) => strand.d)
                .join("")}
            />
            {own
              .filter((strand) => strand.guess)
              .map((strand, i) => (
                <path
                  key={i}
                  d={strand.d}
                  className={tone === "lack" ? undefined : "s-guess"}
                  strokeDashoffset={strand.order * -2.2}
                />
              ))}
          </g>
        );
      })}
    </g>
  );
}
