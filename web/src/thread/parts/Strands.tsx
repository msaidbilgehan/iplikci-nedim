// The strands drawn, the golden ones above the others.

import type { Strand, Tone } from "../lib/strands";

const TONES: readonly Tone[] = ["pass", "aside", "stay", "lack"];

export function Strands({ strands }: { strands: readonly Strand[] }) {
  return (
    <g className="strands">
      {TONES.map((tone) => {
        const own = strands.filter((strand) => strand.tone === tone);
        return (
          <g key={tone} className={`s-${tone}`}>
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
