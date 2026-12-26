// With nothing chosen: what costs more every month than it did, and what that adds up to.

import { useTranslation } from "react-i18next";

import { monthOf, monthShort } from "../lib/days";
import { tl, whole } from "../lib/money";
import { shortName } from "../lib/names";
import { Line } from "../parts/Line";
import { type Bound, risenOf, seriesAt } from "./series";

const SHOWN = 6;

export function Risen({ bound, today }: { bound: Bound; today: string }) {
  const { t } = useTranslation("regular");
  const risen = risenOf(bound, today);
  if (risen.length === 0) {
    return <p className="calm">{t("risen.none")}</p>;
  }
  const more = risen.reduce((sum, { before, after }) => sum + after - before, 0);
  return (
    <section aria-labelledby="zamlar">
      <h2 id="zamlar">{t("risen.title", { amount: whole(tl(more)) })}</h2>
      <ol className="rows">
        {risen.slice(0, SHOWN).map(({ series, before, after, since }) => (
          <Line
            key={series.id}
            to={seriesAt(series.id)}
            when={monthShort(monthOf(since))}
            name={shortName(series.payee)}
            sub={t("risen.sub", { before: whole(tl(before)), after: whole(tl(after)) })}
            hint={`%${Math.round((after / before - 1) * 100)}`}
          />
        ))}
      </ol>
    </section>
  );
}
