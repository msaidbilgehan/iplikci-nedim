// What is the user's once the debts are out, in lira or in what they would rather think in.

import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useHoldings } from "../../api/queries";
import type { Accounts, Money } from "../../api/types";
import { abs, whole } from "../lib/money";
import { OneOf } from "../parts/OneOf";

type Unit = "TRY" | "EUR" | "USD" | "GR";
const FOREIGN = [
  ["EUR", "euro"],
  ["USD", "dollar"],
  ["GR", "gram"],
] as const;

interface SayProps {
  found: Accounts;
  hasDebt: boolean;
  isKnown: boolean; // a document tells what is on an account; a card's statement alone tells only a debt
}

export function Say({ found, hasDebt, isKnown }: SayProps) {
  const { t } = useTranslation("balances");
  const currencies = useHoldings().data?.worth.currencies ?? [];
  const [chosen, setChosen] = useState<Unit>("TRY");
  const inUnit = new Map<Unit, Money>([["TRY", found.total]]);
  const options: [Unit, string][] = [["TRY", "TL"]];
  for (const [unit, name] of FOREIGN) {
    const amount = currencies.find((one) => one.currency === unit)?.amount;
    if (amount) {
      inUnit.set(unit, amount);
      options.push([unit, t(`say.${name}`)]);
    }
  }
  if (!isKnown) {
    return (
      <div className="say">
        <div>
          <h1>{hasDebt ? t("say.owed", { amount: whole(abs(found.total)) }) : t("say.unknown")}</h1>
          <p>{t(hasDebt ? "say.owedText" : "say.unknownText")}</p>
        </div>
      </div>
    );
  }
  const unit = inUnit.has(chosen) ? chosen : "TRY";
  const amount = inUnit.get(unit) ?? found.total;
  const isGold = unit === "GR"; // so many grams "make": nobody has them
  const key =
    found.total.minor < 0
      ? "under"
      : hasDebt
        ? isGold
          ? "netGold"
          : "net"
        : isGold
          ? "clearGold"
          : "clear";
  return (
    <div className="say">
      <h1>
        <Trans
          t={t}
          i18nKey={`say.${key}`}
          values={{ amount: whole(abs(amount)) }}
          components={{ gold: <em className="gold" />, lack: <em className="lack" /> }}
        />
      </h1>
      {options.length > 1 ? <OneOf label={t("say.unit")} value={unit} options={options} onPick={setChosen} /> : null}
    </div>
  );
}
