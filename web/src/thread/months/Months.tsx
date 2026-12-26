// Aylar: what came in a month falls to where it went, and what is left stays golden. The address names the month
// (/ay-sonu/2026-11); without one it is the newest that has ended.

import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams, useSearchParams } from "react-router";

import { useMonthEnd, useMonthEnds } from "../../api/queries";
import type { MonthEndDetail } from "../../api/types";
import { ROW } from "../../components/transactions/query";
import { hrefOf } from "../../lib/links";
import { monthIncome } from "../../lib/rows";
import { addDocument } from "../frame/AddSheet";
import { addMonths, monthName, monthOf } from "../lib/days";
import { gathered } from "../lib/falls";
import { tl, whole } from "../lib/money";
import { unitFor } from "../lib/strands";
import { FallRow, Falls } from "../parts/Falls";
import { Hang, HANG_MOST } from "../parts/Hang";
import { useWide } from "../parts/hooks";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { fallsOf, restOf } from "./month";
import { Say } from "./Say";
import { Changes, Largest, Papers, Regular, Steps, Unseen } from "./Sections";
import { Strip } from "./Strip";

const NAMED = 7; // the places named beside the thread; the rest falls together
const isMonth = (text: string): boolean => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(text);

export default function Months() {
  const { t } = useTranslation("months");
  const { ay = "" } = useParams();
  const [params] = useSearchParams();
  const list = useMonthEnds();
  const today = list.data?.today ?? "";
  const now = monthOf(today);
  const last = today ? addMonths(now, -1) : "";
  const month = isMonth(ay) && (today === "" || ay <= now) ? ay : last;
  const detail = useMonthEnd(month, month !== "");
  const row = params.get(ROW);
  if (row) {
    return <Navigate replace to={`/islemler?${ROW}=${encodeURIComponent(row)}`} />; // a row the older page had open
  }
  return (
    <>
      <Title>{month ? monthName(month, today || undefined) : t("title")}</Title>
      <Kept found={detail.data} isError={detail.isError}>
        {(shown) =>
          shown && today ? (
            <Month detail={shown} chosen={month} today={today} isNewest={shown.month.month === last} />
          ) : (
            <div className="field months plain-head">
              <Waiting query={list.isError ? list : detail} />
            </div>
          )
        }
      </Kept>
    </>
  );
}

interface KeptProps {
  found: MonthEndDetail | undefined;
  isError: boolean;
  children: (shown: MonthEndDetail | undefined) => ReactNode;
}

/** The month before stays, busy, until the one chosen is read: the strip under the hand does not move. */
function Kept({ found, isError, children }: KeptProps) {
  const [last, setLast] = useState(found);
  if (found && found !== last) {
    setLast(found);
  }
  return (
    <div aria-busy={!found && !isError} className={found || isError ? undefined : "is-busy"}>
      {children(isError ? undefined : (found ?? last))}
    </div>
  );
}

interface MonthProps {
  detail: MonthEndDetail;
  chosen: string; // the month the address names: this one, or the one being read
  today: string;
  isNewest: boolean; // the newest ended month: what could be done from now on belongs beside it
}

function Month({ detail, chosen, today, isNewest }: MonthProps) {
  const { t } = useTranslation("months");
  const isNothing = detail.count === 0 && detail.accounts.length === 0;
  return (
    <>
      <div className="field months">
        <Picture detail={detail} chosen={chosen} today={today} />
      </div>
      {isNothing ? (
        <div className="paper">
          <div className="nothing">
            <p>{t("nothing.text")}</p>
            <button type="button" className="button main" onClick={addDocument}>
              {t("nothing.add")}
            </button>
          </div>
        </div>
      ) : (
        <div className="paper two">
          <div className="column">
            <Changes detail={detail} />
            <Regular detail={detail} today={today} />
          </div>
          <div className="column">
            {isNewest ? <Steps /> : null}
            <Largest detail={detail} />
          </div>
          <Unseen detail={detail} />
          <Papers detail={detail} today={today} />
        </div>
      )}
    </>
  );
}

function Picture({ detail, chosen, today }: Omit<MonthProps, "isNewest">) {
  const { t } = useTranslation("months");
  const isWide = useWide();
  const { month, totals } = detail.month;
  const falls = useMemo(
    () =>
      fallsOf(detail, {
        people: t("falls.people"),
        debt: t("falls.debt"),
        note: (by) => t(by > 0 ? "falls.more" : "falls.less", { amount: whole(tl(Math.abs(by))) }),
      }),
    [detail, t],
  );
  const rest = useMemo(() => restOf(month, (count) => t("falls.rest", { count })), [month, t]);
  const went = falls.reduce((total, one) => total + one.amount, 0);
  const came = totals.income?.minor ?? 0;
  const start = Math.max(came, went);
  const stay = Math.max(0, totals.left?.minor ?? 0);
  const say = <Say detail={detail} today={today} />;
  const strip = <Strip chosen={chosen} />;
  const left = (
    <>
      {t("falls.left")}
      <b className="gold">{whole(tl(stay))}</b>
    </>
  );
  if (isWide) {
    const unit = unitFor(start);
    return (
      <Falls
        start={start}
        stay={stay}
        falls={falls}
        rest={rest}
        most={NAMED}
        unit={unit}
        legend={t("falls.unit", { unit: whole(tl(unit)) })}
        begin={
          totals.income && came > 0 ? (
            <Link className="pull" to={hrefOf(monthIncome(month)) ?? "/islemler"}>
              {t("falls.came")}
              <b>{whole(totals.income)}</b>
              {came < went ? t("falls.cameLess") : null}
            </Link>
          ) : null
        }
        end={stay > 0 ? left : null}
      >
        {say}
        {strip}
      </Falls>
    );
  }
  const unit = unitFor(start, HANG_MOST);
  let balance = start;
  const rows = gathered(falls, NAMED, 0, rest).map((one) => {
    balance -= one.amount;
    return { key: one.key, amount: one.amount, after: balance, body: <FallRow fall={one} /> };
  });
  return (
    <>
      {strip}
      <Hang
        start={start}
        unit={unit}
        rows={rows}
        isKept={stay > 0}
        foot={stay > 0 ? <p className="hang-left">{left}</p> : null}
        legend={t("falls.unit", { unit: whole(tl(unit)) })}
      >
        {say}
      </Hang>
    </>
  );
}
