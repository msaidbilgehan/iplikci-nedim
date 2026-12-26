// Beside the list with no account chosen: which card is to be paid first, and what the money is kept in.

import { useTranslation } from "react-i18next";

import { useHoldings } from "../../api/queries";
import type { Money, NowCard } from "../../api/types";
import { dayShort, nearBeside } from "../lib/days";
import { whole } from "../lib/money";
import { accountName } from "../lib/names";
import { unitFor } from "../lib/strands";
import { Amount, Tally } from "../parts/Amount";
import { Line } from "../parts/Line";
import { accountAt } from "./address";
import { percent } from "./hints";

const LIRA = "TRY";
const STRANDS = 40; // the most strands beside an amount

interface BesideProps {
  cards: readonly NowCard[] | null; // null until they are read
  today: string;
}

export function Beside({ cards, today }: BesideProps) {
  return (
    <div className="besides">
      {cards ? <Soon cards={cards} today={today} /> : null}
      <MadeOf />
    </div>
  );
}

type Due = NowCard & { due: string; debt: Money };

/** The cards with something to pay, the earliest due day first. */
function Soon({ cards, today }: { cards: readonly NowCard[]; today: string }) {
  const { t } = useTranslation("balances");
  const due = cards
    .filter((card): card is Due => card.due !== null && (card.debt?.minor ?? 0) > 0)
    .sort((a, b) => a.due.localeCompare(b.due));
  if (due.length === 0) {
    return <p className="calm">{t("beside.nothingDue")}</p>;
  }
  return (
    <section aria-labelledby="odenecek">
      <h2 id="odenecek">{t("beside.due")}</h2>
      <ol className="rows">
        {due.map((card) => (
          <Line
            key={card.account.id}
            to={accountAt(card.account.id)}
            when={dayShort(card.due, today)}
            name={accountName(card.account.label)}
            sub={
              card.due < today
                ? t("beside.duePast")
                : [
                    nearBeside(card.due, today),
                    card.minimum && card.minimum.minor > 0 ? t("beside.least", { minimum: whole(card.minimum) }) : "",
                  ]
                    .filter(Boolean)
                    .join(", ")
            }
            amount={card.debt}
            hasTally={false}
          />
        ))}
      </ol>
    </section>
  );
}

/** How much of the money is in lira, how much in euros, dollars or gold; nothing when it is all in lira. */
export function MadeOf() {
  const { t } = useTranslation("balances");
  const spread = (useHoldings().data?.spread ?? []).filter((one) => (one.value?.minor ?? 0) > 0);
  if (!spread.some((one) => one.currency !== LIRA)) {
    return null;
  }
  const unit = unitFor(spread[0]?.value?.minor ?? 0, STRANDS);
  return (
    <section aria-labelledby="ne-olarak">
      <h2 id="ne-olarak">{t("beside.kinds")}</h2>
      <ul className="rows">
        {spread.map((one) => (
          <li key={one.currency} className="row">
            <span className="who">
              {one.currency === LIRA ? t("beside.tl") : whole(one.amount)}
              {one.share === null ? null : <span className="times">{percent(one.share)}</span>}
            </span>
            {one.value ? (
              <>
                <Tally minor={one.value.minor} unit={unit} />
                <Amount value={one.value} round />
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
