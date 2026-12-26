// The accounts by side, each side with what it adds up to; those with next to nothing on them and the closed ones are
// folded. Under the list what the sums rest on, and what else there is to look at.

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useHoldings } from "../../api/queries";
import type { AccountItem, Accounts, Holdings, NowCard } from "../../api/types";
import { onDay } from "../lib/days";
import { abs, digits, tl, unitOf, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { Fold } from "../parts/Fold";
import { useWide } from "../parts/hooks";
import { Line } from "../parts/Line";
import { accountAt } from "./address";
import { MadeOf } from "./Beside";
import { hintOf } from "./hints";
import { type SideOf, sumOf } from "./sides";
import { Pick, type Picking } from "./Together";

interface ListProps {
  found: Accounts;
  sides: readonly SideOf[];
  cards: ReadonlyMap<string, NowCard>;
  chosen: string;
  picking: Picking | null;
  onTogether: () => void;
}

export function List({ found, sides, cards, chosen, picking, onTogether }: ListProps) {
  const { t } = useTranslation("balances");
  const isWide = useWide();
  const { today } = found;
  const line = (item: AccountItem, hint: string) => (
    <Line
      key={item.account.id}
      to={accountAt(item.account.id)}
      before={picking ? <Pick item={item} picking={picking} /> : undefined}
      name={accountName(item.account.label)}
      sub={hint}
      amount={item.value ? abs(item.value) : null}
      hasTally={false}
      isCurrent={item.account.id === chosen}
    />
  );
  const known = (item: AccountItem): string => hintOf(item, cards.get(item.account.id), today, t);
  const closed = (item: AccountItem): string =>
    item.closed_on ? t("closed.on", { day: onDay(item.closed_on, today) }) : t("closed.old");
  return (
    <div className="list" role="region" aria-label={t("title")}>
      {sides.map(({ side, items, idle, sum }) => (
        <section key={side} aria-labelledby={`taraf-${side}`}>
          <h2 id={`taraf-${side}`} className="sum">
            <span>
              {t(`side.${side}`)}
              {side === "credit" ? null : <small>{t(side === "daily" ? "side.dailyHint" : "side.asideHint")}</small>}
            </span>
            {side === "credit" ? (
              <CreditSum sum={sum} isWhole={sum.told === items.length + idle.length} />
            ) : sum.told > 0 ? (
              <b>{whole(tl(sum.has))}</b>
            ) : null}
          </h2>
          <ol className="rows">{items.map((item) => line(item, known(item)))}</ol>
          {idle.length > 0 ? (
            <Fold
              said={`${t("idle", { count: idle.length })}, ${whole(tl(sumOf(idle).has))}`}
              isOpen={idle.some((item) => item.account.id === chosen)}
            >
              <ol className="rows">{idle.map((item) => line(item, known(item)))}</ol>
            </Fold>
          ) : null}
        </section>
      ))}
      <Untold found={found} />
      {found.closed.length > 0 ? (
        <Fold
          said={`${t("closed.title", { count: found.closed.length })}, ${t("closed.out")}`}
          isOpen={found.closed.some((item) => item.account.id === chosen)}
        >
          <ol className="rows">{found.closed.map((item) => line({ ...item, value: null }, closed(item)))}</ol>
        </Fold>
      ) : null}
      {isWide ? null : <MadeOf />}
      <Rates />
      <More onTogether={onTogether} note={found.note} />
    </div>
  );
}

/** What is owed and what a card holds; that nothing is owed only when a document tells it of every one of them. */
function CreditSum({ sum, isWhole }: { sum: SideOf["sum"]; isWhole: boolean }) {
  const { t } = useTranslation("balances");
  const said = [
    sum.owes > 0 ? t("side.owes", { amount: whole(tl(sum.owes)) }) : "",
    sum.has > 0 ? t("side.has", { amount: whole(tl(sum.has)) }) : "",
  ].filter(Boolean);
  if (said.length === 0) {
    return isWhole ? <b>{t("side.clear")}</b> : null;
  }
  return <b>{said.join(", ")}</b>;
}

/** Money that came into an account from where no document tells yet: the total takes it off, so it is told. */
function Untold({ found }: { found: Accounts }) {
  const { t } = useTranslation("balances");
  if (found.untold.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="belirsiz">
      <h2 id="belirsiz" className="sum">
        <span>{t("untold.title")}</span>
        <b>{whole(tl(-found.untold.reduce((sum, one) => sum + one.value.minor, 0)))}</b>
      </h2>
      {found.untold.map((one) => (
        <p key={one.account.id} className="small">
          {t("untold.text", { account: accountName(one.account.label), amount: whole(one.value) })}
        </p>
      ))}
    </section>
  );
}

/** "25 Aralık’ta 1 € 55,07 TL, 1 $ 51,46 TL; 23 Aralık’ta 1 gram altın 5.900,60 TL": the rates by their days. */
function ratesSaid(found: Holdings): string {
  const byDay = new Map<string, Map<string, string>>();
  for (const { amount, rate, rate_day: day } of found.holdings) {
    if (rate !== null && day !== null && amount.currency !== "TRY") {
      const units = byDay.get(day) ?? new Map<string, string>();
      units.set(amount.currency, `1 ${unitOf(amount.currency)} ${digits(tl(Math.round(Number(rate) * 100)))} TL`);
      byDay.set(day, units);
    }
  }
  return [...byDay]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, units]) => `${onDay(day, found.today)} ${[...units.values()].join(", ")}`)
    .join("; ");
}

function Rates() {
  const { t } = useTranslation("balances");
  const holdings = useHoldings().data;
  const rates = holdings ? ratesSaid(holdings) : "";
  return rates ? <p className="small">{t("rates", { rates })}</p> : null;
}

/** What else the accounts tell, and what the sums rest on. */
function More({ onTogether, note }: { onTogether: () => void; note: string }) {
  const { t } = useTranslation("balances");
  return (
    <section aria-labelledby="baska">
      <h2 id="baska">{t("more.title")}</h2>
      <ul className="plain leads">
        <li>
          <Link to="/doviz">{t("more.fx")}</Link>
        </li>
        <li>
          <Link to="/hesaplar?bolum=akis">{t("more.flows")}</Link>
        </li>
        <li>
          <button type="button" className="link" onClick={onTogether}>
            {t("more.together")}
          </button>
        </li>
      </ul>
      {note ? (
        <Fold said={t("how")}>
          <p className="small">{note}</p>
        </Fold>
      ) : null}
    </section>
  );
}
