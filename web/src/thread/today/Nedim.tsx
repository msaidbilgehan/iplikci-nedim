// İplikçi Nedim's word on how the money stands (K26): his face, a line of the series and what it answers. A press turns
// to the next one.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Saying } from "../../api/types";

export function Nedim({ sayings }: { sayings: readonly Saying[] }) {
  const { t } = useTranslation("today");
  const [at, setAt] = useState(0);
  const saying = sayings[at % Math.max(1, sayings.length)];
  if (!saying) {
    return null;
  }
  return (
    <button type="button" className="nedim" onClick={() => setAt((at + 1) % sayings.length)}>
      <span className="face" aria-hidden="true" />
      <span>
        <q>{saying.quote.lines.join(" ")}</q>
        <small>{saying.reason}</small>
      </span>
      <span className="sr">{t("nedim.another")}</span>
    </button>
  );
}
