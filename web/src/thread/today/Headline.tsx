// How the money stands, in a sentence: what is left when everything expected is paid, or what is missing; what it
// rests on; and the two things one may ask of it, a purchase and the TL accounts alone.

import { Trans, useTranslation } from "react-i18next";

import type { InHand } from "../../api/types";
import { addDocument } from "../frame/AddSheet";
import { addDays, dayName, daysBetween, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { tl, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";

const WAITING = "bekleyen"; // the questions' heading (Questions.tsx)

interface HeadlineProps {
  hand: InHand;
  left: number; // in kuruş, the wish taken off
  isWished: boolean; // the wish takes something within the days looked at
  waiting: number; // the questions
  onCount: (() => void) | null; // count the TL accounts alone, or everything; none without other money
  wish: React.ReactNode;
}

export function Headline({ hand, left, isWished, waiting, onCount, wish }: HeadlineProps) {
  const { t } = useTranslation("today");
  const isWide = useWide();
  const isShort = left < 0;
  const key = isShort ? (isWished ? "shortWished" : "short") : isWished ? "leftWished" : "left";
  const until = withEnding(dayName(hand.income?.day ?? hand.last, hand.today), "e");
  return (
    <div className="say">
      <h1>
        <Trans
          t={t}
          i18nKey={key}
          values={{ amount: whole(tl(Math.abs(left))), until }}
          components={{ gold: <em className="gold" />, lack: <em className="lack" /> }}
        />
      </h1>
      <p>{restsOn(hand, t)}</p>
      {hand.short && !isWished ? <Short hand={hand} /> : null}
      <div className="also">
        {wish}
        {onCount ? (
          <button type="button" className="on-field-link" onClick={onCount}>
            {hand.counted === "all" ? t("onlyTl") : t("all")}
          </button>
        ) : null}
      </div>
      {!isWide && waiting > 0 ? (
        <a className="waiting" href={`#${WAITING}`} onClick={goToWaiting}>
          {t("waiting", { count: waiting })}
          <Icon name="down" size={18} />
        </a>
      ) : null}
    </div>
  );
}

interface UnknownProps {
  isTl: boolean; // only the TL accounts are counted, and there are none
  onCount: () => void;
}

/** No account's balance is in the documents yet (a card's statement came first): what is left cannot be told. */
export function Unknown({ isTl, onCount }: UnknownProps) {
  const { t } = useTranslation("today");
  return (
    <div className="say">
      <h1>{t(isTl ? "unknown.titleTl" : "unknown.title")}</h1>
      <p>{t(isTl ? "unknown.textTl" : "unknown.text")}</p>
      <div className="also">
        {isTl ? (
          <button type="button" className="on-field-link" onClick={onCount}>
            {t("all")}
          </button>
        ) : (
          <button type="button" className="button main on-field" onClick={addDocument}>
            {t("unknown.add")}
          </button>
        )}
      </div>
    </div>
  );
}

function goToWaiting(event: React.MouseEvent): void {
  event.preventDefault();
  const place = document.getElementById(WAITING);
  place?.scrollIntoView({ block: "start" });
  place?.focus({ preventScroll: true });
}

type Translate = ReturnType<typeof useTranslation<"today">>["t"];

/** When the next income comes, what was taken off, and from when it is an estimate. */
function restsOn(hand: InHand, t: Translate): string {
  const { income, came, today, last } = hand;
  const days = income ? daysBetween(today, income.day) : daysBetween(today, last) + 1;
  const when = !income
    ? t("days", { count: days })
    : came?.day === today
      ? t("cameToday", { count: days })
      : t("untilIncome", { count: days });
  // The documents tell the days before the first one that is an estimate.
  const told = withEnding(dayName(addDays(hand.guess_from, -1), today), "e");
  const rest = hand.guess_from <= today ? t("guessed", { day: told }) : t("deducted");
  return `${when} ${rest}`;
}

/** The TL accounts run short while other money covers it: when, and what to sell. */
function Short({ hand }: { hand: InHand }) {
  const { t } = useTranslation("today");
  const { short } = hand;
  if (!short) {
    return null;
  }
  return (
    <p>
      <b className="on">{t("tlShort", { day: onDay(short.day, hand.today) })}</b>{" "}
      {short.sale
        ? t("sale", { account: accountName(short.sale.account.label), amount: whole(short.sale.amount) })
        : t("noSale", { amount: whole(short.missing) })}
    </p>
  );
}
