// Bugün on a narrow window: the thread hangs down the left from today to the next income, or for thirty days.

import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { InHand } from "../../api/types";
import { dayShort, onDay, weekName } from "../lib/days";
import { tl, whole } from "../lib/money";
import { shortName } from "../lib/names";
import { unitFor } from "../lib/strands";
import { Hang, HANG_MOST, type HangRow } from "../parts/Hang";
import { unitKey } from "./Lying";
import { leftWith, type Step } from "./picture";

const NOW = "bugun";
const MOST = 110; // strands, the income's with those there

interface HangingProps {
  hand: InHand;
  steps: readonly Step[];
  children: ReactNode; // the headline
  aside: ReactNode; // Nedim, under the thread
}

const when = (day: string): string => `${dayShort(day)}, ${weekName(day).toLocaleLowerCase("tr")}`;

export function Hanging({ hand, steps, children, aside }: HangingProps) {
  const { t } = useTranslation("today");
  const byDay = useMemo(() => new Map(hand.days.map((one) => [one.day, one.balance.minor])), [hand]);
  const inHand = byDay.get(hand.today) ?? hand.now.minor;
  const isGuess = hand.guess_from <= hand.today;
  const { income } = hand;
  const rows = useMemo((): HangRow[] => {
    const first: HangRow = {
      key: NOW,
      amount: 0,
      after: inHand,
      body: (
        <div className="hang-now">
          <span>{isGuess ? t("thread.nowGuess") : t("thread.now")}</span>
          <b>{whole(tl(inHand))}</b>
        </div>
      ),
    };
    const said = (step: Step): string =>
      step.late ? t("ahead.late", { day: onDay(step.late, hand.today) }) : when(step.day);
    return [first, ...rowsOf(hand, steps, byDay, said)];
  }, [hand, steps, byDay, inHand, isGuess, t]);
  const left = leftWith(hand, steps);
  const unit = Math.max(unitFor((income?.amount.minor ?? 0) + Math.max(0, left), MOST), unitFor(inHand, HANG_MOST));
  return (
    <Hang
      start={inHand}
      rows={rows}
      unit={unit}
      legend={t(unitKey(hand), { unit: whole(tl(unit)) })}
      guessFrom={NOW}
      pour={
        income
          ? {
              amount: income.amount.minor,
              body: (
                <>
                  <span>{when(income.day)}</span>
                  <b>
                    {shortName(income.title)}
                    <i>+{whole(income.amount)}</i>
                  </b>
                </>
              ),
            }
          : undefined
      }
      foot={
        <div className="hang-left">
          {income ? null : (
            <p>
              {t("thread.leftOn", { day: onDay(hand.last, hand.today) })}
              <b className={left < 0 ? "lack" : "gold"}>{whole(tl(left))}</b>
            </p>
          )}
          {aside}
        </div>
      }
    >
      {children}
    </Hang>
  );
}

/**
 * What is still to be paid until the last day the money has to last, each with its day and what there is after it. The
 * income it has to last until joins under them (pour), on payday too.
 */
function rowsOf(
  hand: InHand,
  steps: readonly Step[],
  byDay: ReadonlyMap<string, number>,
  said: (step: Step) => string,
): HangRow[] {
  const coming = steps.filter(
    (step) => step.day >= hand.today && step.day <= hand.last && step.isGuess && !step.isNext,
  );
  const wished = (day: string): number =>
    steps.filter((step) => step.isWished && step.day <= day).reduce((sum, step) => sum - step.amount, 0);
  let balance = byDay.get(hand.today) ?? hand.now.minor;
  return coming.map((step, i) => {
    // At a day's end the service's own balance stands, with what a usual day takes in it; today's stands before what is
    // expected today.
    const isLast = coming[i + 1]?.day !== step.day && step.day > hand.today;
    balance = isLast ? (byDay.get(step.day) ?? balance) - wished(step.day) : balance + step.amount;
    const words = (
      <>
        <span>{said(step)}</span>
        <b>
          {shortName(step.title)}
          <i>
            {step.amount > 0 ? "+" : ""}
            {whole(tl(Math.abs(step.amount)))}
          </i>
        </b>
      </>
    );
    const className = balance < 0 ? "lack" : undefined;
    return {
      key: step.key,
      amount: Math.max(0, -step.amount),
      after: balance,
      aside: step.isAside,
      body: step.to ? (
        <Link to={step.to} className={className}>
          {words}
        </Link>
      ) : (
        <div className={className}>{words}</div>
      ),
    };
  });
}
