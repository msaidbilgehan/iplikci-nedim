// Several accounts seen together: a box before each, and at the bottom of the window what they hold and moved between
// them, with the way to their movements.

import { type ReactNode, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { AccountItem, Accounts } from "../../api/types";
import { inMonth } from "../lib/days";
import { tl, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { movesOf } from "./address";

export interface Picking {
  chosen: ReadonlySet<string>; // by the account's id
  onPick: (id: string, isOn: boolean) => void;
}

interface Together {
  picking: Picking | null; // null until it is asked for
  start: () => void;
  bar: ReactNode;
}

export function useTogether(found: Accounts): Together {
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const start = useCallback(() => {
    setChosen(new Set());
    window.scrollTo({ top: 0, behavior: "instant" }); // the link stands under the list, the boxes are in it
  }, []);
  const onPick = (id: string, isOn: boolean): void =>
    setChosen((was) => {
      const others = [...(was ?? [])].filter((other) => other !== id);
      return new Set(isOn ? [...others, id] : others);
    });
  return {
    picking: chosen && { chosen, onPick },
    start,
    bar: chosen ? <Bar found={found} chosen={chosen} onEnd={() => setChosen(null)} /> : null,
  };
}

export function Pick({ item, picking }: { item: AccountItem; picking: Picking }) {
  const { t } = useTranslation("balances");
  return (
    <label className="pick">
      <input
        type="checkbox"
        aria-label={t("together.pick", { name: accountName(item.account.label) })}
        checked={picking.chosen.has(item.account.id)}
        onChange={(event) => picking.onPick(item.account.id, event.target.checked)}
      />
    </label>
  );
}

interface BarProps {
  found: Accounts;
  chosen: ReadonlySet<string>;
  onEnd: () => void;
}

function Bar({ found, chosen, onEnd }: BarProps) {
  const { t } = useTranslation("balances");
  const items = [...found.groups.flatMap((group) => group.accounts), ...found.closed].filter((item) =>
    chosen.has(item.account.id),
  );
  const sum = (of: (item: AccountItem) => number): string => whole(tl(items.reduce((all, item) => all + of(item), 0)));
  const month = items[0]?.month.month;
  return (
    <section className="several" aria-label={t("together.label")}>
      <p role="status">
        {items.length === 0 || month === undefined
          ? t("together.none")
          : `${t("together.sum", { count: items.length, amount: sum((item) => item.value?.minor ?? 0) })} ${t(
              "together.month",
              {
                month: inMonth(month, found.today),
                came: sum((item) => item.month.money_in.minor),
                went: sum((item) => item.month.money_out.minor),
              },
            )}`}
      </p>
      <div className="buttons">
        {items.length > 0 ? (
          <Link className="button main" to={movesOf(items.map((item) => item.account.id))}>
            {t("together.moves")}
          </Link>
        ) : null}
        <button type="button" className="button" onClick={onEnd}>
          {t("together.end")}
        </button>
      </div>
    </section>
  );
}
