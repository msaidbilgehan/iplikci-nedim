// Beside the list, with no movement chosen: where what was found went, a category a press away; beside one category the
// places behind it; and how often and how much a month.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { MovesSummary } from "../../api/types";
import { filtered } from "../../components/transactions/query";
import { inMonth, monthName } from "../lib/days";
import { tl, whole } from "../lib/money";
import { clip, shortName } from "../lib/names";
import { unitFor } from "../lib/strands";
import { Amount, Tally } from "../parts/Amount";
import { withCategory } from "./address";

const FEW = 9;
const STRANDS = 40; // the most strands beside an amount
const MONTHS = 12;
const LONGEST = 36; // the letters of a name beside its strands; the list has it whole

interface BesideProps {
  found: MovesSummary;
  isNarrowed: boolean;
  params: URLSearchParams;
}

export function Beside(props: BesideProps) {
  const { found } = props;
  if (found.where.length > 1 && found.main !== "aside") {
    return <Went {...props} />;
  }
  return (
    <div className="besides">
      {found.places.length > 1 ? <Places {...props} /> : null}
      <Pace found={found} />
    </div>
  );
}

function Went({ found, isNarrowed, params }: BesideProps) {
  const { t } = useTranslation("moves");
  const [isAll, setAll] = useState(false);
  const shown = isAll ? found.where : found.where.slice(0, FEW);
  const unit = unitFor(found.where[0]?.amount.minor ?? 0, STRANDS);
  return (
    <section aria-labelledby="nereye">
      <h2 id="nereye">{t(isNarrowed ? "beside.where" : "beside.whereAll")}</h2>
      <ul className="rows">
        {shown.map(({ category, amount }) => (
          <li key={category} className="row">
            <Link to={`?${withCategory(params, category).toString()}`}>{category}</Link>
            <Tally minor={amount.minor} unit={unit} />
            <Amount value={amount} round />
          </li>
        ))}
      </ul>
      {found.where.length > FEW && !isAll ? (
        <button type="button" className="button" onClick={() => setAll(true)}>
          {t("beside.more")}
        </button>
      ) : null}
      <p className="small">{t("beside.unit", { unit: whole(tl(unit)) })}</p>
    </section>
  );
}

/** Whom one category's money was paid to, or who paid what came. */
function Places({ found, params }: BesideProps) {
  const { t } = useTranslation("moves");
  const shown = found.places.slice(0, FEW);
  const unit = unitFor(shown[0]?.amount.minor ?? 0, STRANDS);
  const came = found.main === "came";
  const to = (name: string, isMerchant: boolean): string =>
    `?${filtered(params, (next) => (isMerchant ? next.set("merchant", name) : next.set("q", `"${name.replaceAll('"', "")}"`))).toString()}`;
  return (
    <section aria-labelledby="yerler">
      <h2 id="yerler">{t(came ? "beside.payers" : "beside.places")}</h2>
      <ul className="rows tight">
        {shown.map(({ name, is_merchant: isMerchant, amount, count }) => (
          <li key={name} className="row">
            <Link to={to(name, isMerchant)}>
              {clip(shortName(name), LONGEST)}
              <span className="times">{t("beside.times", { count })}</span>
            </Link>
            <Tally minor={amount.minor} unit={unit} />
            <Amount value={amount} incoming={came} round />
          </li>
        ))}
      </ul>
      <p className="small">{t("beside.unit", { unit: whole(tl(unit)) })}</p>
    </section>
  );
}

/** One place's or category's months: a line each, and what a usual one is. */
function Pace({ found }: { found: MovesSummary }) {
  const { t } = useTranslation("moves");
  const side = found.main ?? "went";
  const months = found.months.filter(({ sums }) => sums[side].minor !== 0).slice(0, MONTHS);
  if (months.length === 0) {
    return null;
  }
  const unit = unitFor(Math.max(...months.map(({ sums }) => Math.abs(sums[side].minor))), STRANDS);
  return (
    <section aria-labelledby="aylar">
      <h2 id="aylar">
        {found.usual ? t("beside.usual", { amount: whole(found.usual.amount) }) : t("beside.months")}
      </h2>
      <ul className="rows tight">
        {months.map(({ month, sums }) => (
          <li key={month} className="row">
            <span className="who">
              <span className="sr">{inMonth(month, found.today)}</span>
              <span aria-hidden="true">{monthName(month, found.today)}</span>
              <span className="times">{t("beside.times", { count: sums.count })}</span>
            </span>
            <Tally minor={sums[side].minor} unit={unit} tone={side === "aside" ? "gold" : ""} />
            <Amount value={sums[side]} incoming={side === "came"} round />
          </li>
        ))}
      </ul>
      <p className="small">
        {found.usual ? `${t("beside.usualOver", { months: found.usual.months })} ` : ""}
        {t("beside.unit", { unit: whole(tl(unit)) })}
      </p>
    </section>
  );
}
