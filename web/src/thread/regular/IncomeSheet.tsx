// An income that comes every month although its documents do not tell so yet: a salary that just started. Its payer, how
// much and on which day, taken from its newest month; written at once and taken back from the message.

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import type { IncomeCandidate } from "../../api/types";
import { liraInput, parseLira } from "../../lib/amount";
import { inMonth } from "../lib/days";
import { exact, unitOf } from "../lib/money";
import { shortName } from "../lib/names";
import { useRuleEdit, useRuleUndo } from "../lib/useRuleEdit";
import { say } from "../parts/message";
import { Sheet } from "../parts/Sheet";

interface IncomeSheetProps {
  candidates: readonly IncomeCandidate[];
  onClose: () => void;
}

const isDay = (text: string): boolean => /^\d{1,2}$/.test(text) && Number(text) >= 1 && Number(text) <= 31;

export function IncomeSheet({ candidates, onClose }: IncomeSheetProps) {
  const { t } = useTranslation("regular");
  const edit = useRuleEdit();
  const undo = useRuleUndo();
  const [payee, setPayee] = useState(candidates[0]?.payee ?? "");
  const chosen = candidates.find((one) => one.payee === payee) ?? candidates[0];
  const [amount, setAmount] = useState(chosen ? liraInput(chosen.amount.minor) : "");
  const [day, setDay] = useState(String(chosen?.day ?? 1));
  const [isTried, setTried] = useState(false);
  if (!chosen) {
    return null;
  }
  const { currency } = chosen.amount;
  const minor = parseLira(amount) ?? 0;
  const choose = (name: string): void => {
    const next = candidates.find((one) => one.payee === name);
    setPayee(name);
    if (next) {
      setAmount(liraInput(next.amount.minor));
      setDay(String(next.day));
    }
  };
  const save = (event: FormEvent): void => {
    event.preventDefault();
    setTried(true);
    if (minor <= 0 || !isDay(day)) {
      return;
    }
    const said = t("income.saved", { payee: shortName(chosen.payee), amount: exact({ minor, currency }) });
    void edit
      .mutateAsync({
        action: "income",
        merchant: chosen.payee,
        amount: (minor / 100).toFixed(2),
        currency,
        day: Number(day),
      })
      .then((change) => {
        onClose();
        say(said, () => undo.mutateAsync(change));
      })
      .catch(() => undefined); // told in the sheet
  };
  return (
    <Sheet title={t("income.title")} onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        {candidates.length > 1 ? (
          <label>
            {t("income.payee")}
            <select value={chosen.payee} onChange={(event) => choose(event.target.value)}>
              {candidates.map((one) => (
                <option key={one.payee} value={one.payee}>
                  {shortName(one.payee)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>{shortName(chosen.payee)}</p>
        )}
        <label>
          {t("income.amount", { unit: unitOf(currency) })}
          <input
            inputMode="decimal"
            value={amount}
            aria-invalid={isTried && minor <= 0 ? true : undefined}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        {isTried && minor <= 0 ? <p className="wrong">{t("income.wrongAmount")}</p> : null}
        {chosen.parts.length > 0 ? (
          <p className="small">
            {t("income.parts", {
              month: inMonth(chosen.month),
              parts: chosen.parts.map((part) => exact(part)).join(" + "),
            })}
          </p>
        ) : null}
        <label>
          {t("income.day")}
          <input
            inputMode="numeric"
            value={day}
            aria-invalid={isTried && !isDay(day) ? true : undefined}
            onChange={(event) => setDay(event.target.value.trim())}
          />
        </label>
        {isTried && !isDay(day) ? <p className="wrong">{t("income.wrongDay")}</p> : null}
        {edit.isError ? (
          <p role="alert" className="wrong">
            {edit.error.message}
          </p>
        ) : null}
        <div className="buttons end">
          <button type="submit" className="button main" disabled={edit.isPending}>
            {t("income.save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
