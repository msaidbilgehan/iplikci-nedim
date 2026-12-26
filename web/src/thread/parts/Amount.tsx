// An amount and its own strands beside it: one for every 1.000 TL, a short one for less than half of that.

import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import type { Money } from "../../api/types";
import { digits, exact, whole } from "../lib/money";

const LIRA = "TRY";
const STRAND = 100_000; // 1.000 TL
const ROOM = 84;
const TALL = 14;

export type TallyTone = "gold" | "guess" | "";

interface TallyProps {
  minor: number; // in kuruş, or in the value's kuruş for another currency
  tone?: TallyTone;
  unit?: number; // what a strand is worth
  room?: number; // the width it takes in a list, however many the strands
}

/** The strands of an amount. They always take the same room, so the amounts stand under each other; many stand closer,
 * three pixels apart or two, and more than the room can hold apart are one piece, as pale as they would be. */
export function Tally({ minor, tone = "", unit = STRAND, room = ROOM }: TallyProps) {
  const count = Math.round(Math.abs(minor) / unit);
  const lines = Math.max(1, count);
  const pitch = lines * 3 <= room ? 3 : 2;
  const isPiece = lines * pitch > room;
  const top = count === 0 ? 9 : 0;
  const own = { "--own": `${isPiece ? room : lines * pitch}px` } as CSSProperties; // on a phone, only its own width
  return (
    <svg
      className={`tally ${tone}`}
      viewBox={`0 0 ${room} ${TALL}`}
      preserveAspectRatio="xMaxYMid slice"
      width={room}
      height={TALL}
      style={own}
      aria-hidden="true"
    >
      {isPiece ? (
        <path strokeWidth={TALL} strokeOpacity={0.5} d={`M0 ${TALL / 2}H${room}`} />
      ) : (
        <path d={Array.from({ length: lines }, (_, i) => `M${room - 0.5 - i * pitch} ${top}V${TALL}`).join("")} />
      )}
    </svg>
  );
}

interface AmountProps {
  value: Money;
  incoming?: boolean; // it came in: written with a plus
  round?: boolean; // whole units, where the exact sum is a press away
}

/** "8.912,40" in a column, with a plus when it came in; its unit is said to those who hear the page. */
export function Amount({ value, incoming = false, round = false }: AmountProps) {
  const { t } = useTranslation("frame");
  const isLira = value.currency === LIRA;
  const written = round ? whole(value) : exact(value);
  return (
    <span className={incoming ? "money in" : "money"}>
      {incoming ? "+" : ""}
      {isLira ? (
        <>
          {round ? written.replace(/\u00a0.*$/, "") : digits(value)}
          <span className="sr">{` TL${incoming ? ` ${t("cameIn")}` : ""}`}</span>
        </>
      ) : (
        written
      )}
    </span>
  );
}
