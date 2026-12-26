// "Bir şey alsam yeter mi?": an amount, a day and a way to pay; the thread is drawn again with it at once.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { parseLira } from "../../lib/amount";
import type { InHand } from "../../api/types";
import { addDays, daysBetween, onDay } from "../lib/days";
import { tl, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { useGiveBack } from "../parts/hooks";
import { type CardTerms, monthsLater, type Wish, wishSteps } from "./wish";

const PARTS = [3, 6, 12] as const;

interface WishLineProps {
  hand: InHand;
  terms: CardTerms | null; // the card a purchase would go on
  wish: Wish | null;
  onWish: (wish: Wish | null) => void;
}

export function WishLine({ hand, terms, wish, onWish }: WishLineProps) {
  const { t } = useTranslation("today");
  const [isOpen, setOpen] = useState(false);
  const back = useGiveBack<HTMLButtonElement>(isOpen);
  if (!isOpen) {
    return (
      <button ref={back} type="button" className="on-field-link" onClick={() => setOpen(true)}>
        {t("wish.ask")}
      </button>
    );
  }
  return (
    <WishForm
      hand={hand}
      terms={terms}
      wish={wish}
      onWish={onWish}
      onClose={() => {
        onWish(null);
        setOpen(false);
      }}
    />
  );
}

function WishForm({ hand, terms, wish, onWish, onClose }: WishLineProps & { onClose: () => void }) {
  const { t } = useTranslation("today");
  const [text, setText] = useState("");
  const [day, setDay] = useState(hand.today);
  const [parts, setParts] = useState(0);
  const set = (value: string, when: string, count: number): void => {
    setText(value);
    setDay(when);
    setParts(count);
    const amount = parseLira(value) ?? 0;
    onWish(amount > 0 ? { amount, day: when, parts: count } : null);
  };
  return (
    <form className="wish" aria-label={t("wish.ask")} onSubmit={(event) => event.preventDefault()}>
      <label>
        {t("wish.amount")}
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          size={8}
          value={text}
          onChange={(event) => set(event.target.value, day, parts)}
        />
      </label>
      <label>
        {t("wish.when")}
        <select value={day} onChange={(event) => set(text, event.target.value, parts)}>
          <option value={hand.today}>{t("wish.today")}</option>
          <option value={addDays(hand.today, 7)}>{t("wish.week")}</option>
          {hand.income ? (
            <option value={addDays(hand.income.day, 1)}>{t("wish.afterIncome")}</option>
          ) : (
            <option value={monthsLater(hand.today, 1)}>{t("wish.month")}</option>
          )}
        </select>
      </label>
      {terms ? (
        <label>
          {t("wish.how")}
          <select value={parts} onChange={(event) => set(text, day, Number(event.target.value))}>
            <option value={0}>{t("wish.account")}</option>
            <option value={1}>{t("wish.card")}</option>
            {PARTS.map((count) => (
              <option key={count} value={count}>
                {t("wish.parts", { count })}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button type="button" className="on-field-link" onClick={onClose}>
        {t("wish.cancel")}
      </button>
      <p role="status">{wish ? <Told hand={hand} terms={terms} wish={wish} /> : null}</p>
    </form>
  );
}

/** When the card asks for it, and whether the days looked at are touched at all. */
function Told({ hand, terms, wish }: { hand: InHand; terms: CardTerms | null; wish: Wish }) {
  const { t } = useTranslation("today");
  const steps = wishSteps(wish, terms);
  const first = steps[0];
  if (!first) {
    return null;
  }
  const isLater = daysBetween(hand.last, first.day) > 0;
  const said =
    wish.parts > 0 && terms
      ? t("wish.cardSay", {
          count: wish.parts,
          card: accountName(terms.label),
          day: onDay(first.day, hand.today),
          amount: whole(tl(first.amount)),
        })
      : "";
  return <>{[said, isLater ? t("wish.untouched") : ""].filter(Boolean).join(" ")}</>;
}
