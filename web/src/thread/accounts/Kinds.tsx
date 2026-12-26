// What belongs to an account's kind: a card's statement, limit, instalments and earlier statements; how often an
// overdraft went below zero; what a deposit earns; what a currency or gold cost and is worth; what a portfolio holds; a
// loan's next instalments. What no document tells is left out or said, never shown as nothing.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import type {
  AccountPage,
  Brokerage,
  CardPage,
  Deposit,
  Holding,
  Loan,
  Money,
  NowCard,
  Overdraft,
  Statement,
} from "../../api/types";
import { dayFull, dayName, dayShort, inMonth, monthName, monthOf, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { abs, digits, exact, tl, unitOf, whole } from "../lib/money";
import { clip, shortName } from "../lib/names";
import { Sub } from "../parts/Heading";
import { Line } from "../parts/Line";
import { percent, shareOf } from "./hints";

const SHOWN = 6; // statements; the older ones are a press away
const LONGEST = 34;

interface KindProps {
  page: AccountPage;
  today: string;
}

export function Kind({ page, today }: KindProps) {
  return (
    <>
      {page.card ? <Card card={page.card} today={today} /> : null}
      {page.overdraft ? <BelowZero overdraft={page.overdraft} /> : null}
      {page.deposit && !page.account.closed ? <Earns deposit={page.deposit} /> : null}
      {page.holding && !page.account.closed ? <Bought holding={page.holding} today={today} /> : null}
      {page.brokerage ? <Portfolio brokerage={page.brokerage} today={today} /> : null}
      {page.loan ? <Owed loan={page.loan} today={today} /> : null}
    </>
  );
}

const isSome = (money: Money | null): money is Money => money !== null && money.minor > 0;

function Card({ card, today }: { card: CardPage; today: string }) {
  return (
    <>
      {card.statement ? (
        <>
          <Newest card={card.statement} today={today} />
          <Limit card={card.statement} later={card.left} />
        </>
      ) : null}
      {card.installments.length > 0 ? <Instalments card={card} today={today} /> : null}
      {card.statements.length > 0 ? <Statements all={card.statements} today={today} /> : null}
    </>
  );
}

/** How the newest statement stands: its last day while it is owed, or that it is paid. */
function Newest({ card, today }: { card: NowCard; today: string }) {
  const { t } = useTranslation("balances");
  const { total, due, minimum, paid, debt, credit, ahead, current } = card;
  const cut = dayName(card.cut, today);
  const isOwed = isSome(debt);
  const title = isSome(credit)
    ? t("card.credit")
    : isOwed && due
      ? due >= today
        ? t("card.due", { day: dayFull(due, today) })
        : t("card.past", { amount: whole(debt) })
      : debt === null
        ? t("card.none")
        : t(isSome(total) ? "card.paid" : "card.clear");
  const statement =
    total === null
      ? ""
      : total.minor < 0
        ? t("card.statementCredit", { cut, total: exact(abs(total)) })
        : total.minor === 0
          ? t("card.statementEmpty", { cut })
          : !isOwed
            ? t("card.statementWas", { cut, total: exact(total) })
            : isSome(minimum)
              ? t("card.statement", { cut, total: exact(total), minimum: exact(minimum) })
              : t("card.statementOnly", { cut, total: exact(total) });
  const said = [
    statement,
    isOwed && isSome(paid) ? t("card.partly", { paid: exact(paid) }) : "",
    isSome(credit) && paid.minor > ahead.minor ? t("card.over") : "",
    isSome(ahead) ? t("card.ahead", { amount: exact(ahead), cut: dayName(current.end, today) }) : "",
    isSome(current.spent) ? t("card.since", { amount: whole(current.spent) }) : "",
    current.end >= today ? t("card.next", { day: onDay(current.end, today) }) : "",
  ];
  return (
    <section>
      <Sub>{title}</Sub>
      <p>{said.filter(Boolean).join(" ")}</p>
    </section>
  );
}

/** How much of the limit is taken: what is owed and the instalments to come. */
function Limit({ card, later }: { card: NowCard; later: Money }) {
  const { t } = useTranslation("balances");
  const { limit } = card;
  if (!isSome(limit)) {
    return null;
  }
  const used = (card.debt?.minor ?? 0) + later.minor;
  const full = shareOf(used, limit.minor);
  const words = { limit: whole(limit), free: whole(tl(Math.max(0, limit.minor - used))), later: whole(later) };
  if (used === 0) {
    return (
      <section>
        <Sub>{t("card.limitFree", words)}</Sub>
      </section>
    );
  }
  return (
    <section>
      <Sub>{t("card.limit", { share: withEnding(percent(full), "si") })}</Sub>
      <div className="meter" role="img" aria-label={t("card.limitPicture", { used: whole(tl(used)), limit: words.limit })}>
        <i style={{ width: `${Math.min(100, full * 100)}%` }} />
      </div>
      <p className="small">{t(later.minor > 0 ? "card.limitLater" : "card.limitText", words)}</p>
    </section>
  );
}

function Instalments({ card, today }: { card: CardPage; today: string }) {
  const { t } = useTranslation("balances");
  const list = card.schedule.map((one) => `${monthName(one.month, today)} ${whole(one.amount)}`).join(", ");
  return (
    <section>
      <Sub>{t("card.installments", { amount: whole(card.left) })}</Sub>
      <ol className="rows tight">
        {card.installments.map((one) => (
          <Line
            key={one.fingerprint}
            to={`/islemler?satir=${encodeURIComponent(one.fingerprint)}`}
            name={clip(shortName(one.title), LONGEST)}
            sub={t("card.installment", {
              count: one.left,
              of: one.count,
              month: inMonth(monthOf(one.last_day), today),
            })}
            amount={one.remaining}
            hasTally={false}
          />
        ))}
      </ol>
      {card.schedule.length > 1 ? <p className="small">{t("card.months", { list })}</p> : null}
    </section>
  );
}

function Statements({ all, today }: { all: readonly Statement[]; today: string }) {
  const { t } = useTranslation("balances");
  const [isAll, setAll] = useState(false);
  const shown = isAll ? all : all.slice(0, SHOWN);
  return (
    <section>
      <Sub>{t("card.statements")}</Sub>
      <ol className="rows tight">
        {shown.map((one) => (
          <Line
            key={`${one.cut}${one.document}`}
            to={`/belgeler/${one.document}`}
            when={dayShort(one.cut, today)}
            name={t(`card.status.${one.status ?? "none"}`)}
            amount={one.total}
            hasTally={false}
          />
        ))}
      </ol>
      {all.length > shown.length ? (
        <button type="button" className="button" onClick={() => setAll(true)}>
          {t("card.older")}
        </button>
      ) : null}
    </section>
  );
}

function BelowZero({ overdraft }: { overdraft: Overdraft }) {
  const { t } = useTranslation("balances");
  const { used, days_below: days, interest } = overdraft;
  return (
    <section>
      <Sub>
        {isSome(used)
          ? t("overdraft.used", { amount: whole(used) })
          : days > 0
            ? t("overdraft.days", { count: days })
            : t("overdraft.never")}
      </Sub>
      {days > 0 || isSome(used) ? (
        <p>
          {isSome(used) && days > 0 ? `${t("overdraft.days", { count: days })}. ` : ""}
          {isSome(interest) ? t("overdraft.interest", { amount: exact(interest) }) : t("overdraft.noInterest")}
        </p>
      ) : null}
    </section>
  );
}

function Earns({ deposit }: { deposit: Deposit }) {
  const { t } = useTranslation("balances");
  const { daily, yearly } = deposit;
  if (!isSome(daily) || yearly === null) {
    return (
      <section>
        <Sub>{t("deposit.unknown")}</Sub>
        <p>{t("deposit.unknownText")}</p>
      </section>
    );
  }
  return (
    <section>
      <Sub>{t("deposit.daily", { amount: whole(daily) })}</Sub>
      <p>{t("deposit.yearly", { share: percent(yearly) })}</p>
    </section>
  );
}

function Bought({ holding, today }: { holding: Holding; today: string }) {
  const { t } = useTranslation("balances");
  const { amount, value, cost, gain, rate } = holding;
  const priced =
    rate !== null && holding.rate_day !== null && amount !== null
      ? t("holding.rate", {
          unit: unitOf(amount.currency),
          rate: digits(tl(Math.round(Number(rate) * 100))),
          origin: t(`holding.origin.${holding.rate_source ?? "document"}`, { day: dayName(holding.rate_day, today) }),
        })
      : "";
  if (value === null || amount === null) {
    return (
      <section>
        <Sub>{t("holding.noWorth")}</Sub>
      </section>
    );
  }
  if (cost !== null && gain !== null) {
    return (
      <section>
        <Sub>{t(gain.minor >= 0 ? "holding.more" : "holding.less", { amount: whole(abs(gain)) })}</Sub>
        <p>
          {t("holding.cost", { amount: exact(amount), cost: whole(cost), value: whole(value) })} {priced}
        </p>
      </section>
    );
  }
  return (
    <section>
      <Sub>{t("holding.worth", { value: whole(value) })}</Sub>
      <p>
        {priced} {t("holding.noCost")}
      </p>
    </section>
  );
}

function Portfolio({ brokerage, today }: { brokerage: Brokerage; today: string }) {
  const { t } = useTranslation("balances");
  const { securities, cash, dividends, as_of: asOf } = brokerage;
  if (securities.length === 0 && !isSome(cash)) {
    return null;
  }
  return (
    <section>
      <Sub>{t("brokerage.title")}</Sub>
      <ol className="rows tight">
        {securities.map((one) => (
          <Line
            key={one.code}
            to={null}
            name={one.code}
            sub={`${one.name}, ${t("brokerage.pieces", { count: Number(one.quantity) })}`}
            amount={one.value}
            hasTally={false}
          />
        ))}
        {isSome(cash) ? <Line to={null} name={t("brokerage.cash")} amount={cash} hasTally={false} /> : null}
      </ol>
      <p className="small">
        {asOf ? t("brokerage.asOf", { day: dayName(asOf, today) }) : ""}{" "}
        {isSome(dividends) ? t("brokerage.dividends", { amount: whole(dividends) }) : ""}
      </p>
    </section>
  );
}

function Owed({ loan, today }: { loan: Loan; today: string }) {
  const { t } = useTranslation("balances");
  return (
    <>
      <section>
        <Sub>{t(loan.next.length > 0 ? "loan.next" : "loan.none")}</Sub>
        {loan.next.length > 0 ? (
          <ol className="rows tight">
            {loan.next.map((item) => (
              <Line key={item.day} to={null} when={dayShort(item.day, today)} name={item.title} amount={item.amount} />
            ))}
          </ol>
        ) : null}
        <p className="small">
          {t("loan.paid", { principal: whole(loan.principal_paid), interest: whole(loan.interest_paid) })}{" "}
          {t("loan.unknown")}
        </p>
      </section>
      {loan.installments.length > 0 ? (
        <section>
          <Sub>{t("loan.past")}</Sub>
          <ol className="rows tight">
            {loan.installments.slice(0, SHOWN).map((one) => (
              <Line
                key={`${one.day}${one.document}`}
                to={`/belgeler/${one.document}`}
                when={dayShort(one.day, today)}
                name={whole(one.principal)}
                sub={t("loan.cost", { amount: whole(one.cost) })}
                amount={tl(one.principal.minor + one.cost.minor)}
                hasTally={false}
              />
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
