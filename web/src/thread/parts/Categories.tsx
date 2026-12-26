// What a place or a movement counts as: the kinds the user meets most as buttons, the rest one press away in a list.

import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useCategoryRules, useMonthEnd, useMonthEnds } from "../../api/queries";
import type { Category } from "../../api/types";
import { Waiting } from "./Waiting";

const FIRST = 11;
// The kinds the program keeps for itself or that no purchase has.
const NOT_CHOSEN = new Set(["Banka & Finans", "Birikim & Yatırım"]);

/**
 * The categories, the most spent in the last month first; the rest in the rule file's order. None until that month is
 * known: buttons that change places while one is being pressed are pressed wrong.
 */
function useOrdered(): { first: Category[]; rest: Category[] } | null {
  const rules = useCategoryRules().data;
  const months = useMonthEnds();
  const last = months.data?.months.find((month) => month.status !== "running")?.month ?? "";
  const end = useMonthEnd(last, last !== "");
  const lines = end.data?.lines;
  const isSettled = !months.isPending && (last === "" || !end.isPending); // one that failed leaves the file's order
  return useMemo(() => {
    if (!rules || !isSettled) {
      return null;
    }
    const known = new Map(rules.categories.map((category) => [category.name, category]));
    const used = (lines ?? [])
      .map((line) => known.get(line.name))
      .filter((category): category is Category => category !== undefined && !NOT_CHOSEN.has(category.group));
    const usual = rules.categories.filter((category) => !NOT_CHOSEN.has(category.group));
    const first = [...new Set([...used, ...usual])].slice(0, FIRST);
    return { first, rest: rules.categories.filter((category) => !first.includes(category)) };
  }, [rules, lines, isSettled]);
}

interface CategoriesProps {
  label: string;
  value?: string; // what it counts as now
  isBusy?: boolean;
  onPick: (category: string) => void;
}

export function Categories({ label, value = "", isBusy = false, onPick }: CategoriesProps) {
  const { t } = useTranslation("asks");
  const rules = useCategoryRules();
  const ordered = useOrdered();
  if (!ordered) {
    return <Waiting query={rules} lines={2} />;
  }
  const groups = [...new Set(ordered.rest.map((category) => category.group))];
  return (
    <div className="chips" role="group" aria-label={label}>
      {ordered.first.map((category) => (
        <button
          key={category.name}
          type="button"
          data-done
          disabled={isBusy}
          aria-pressed={category.name === value}
          onClick={() => onPick(category.name)}
        >
          {category.name}
        </button>
      ))}
      <select
        className="chip-select"
        aria-label={t("what.other")}
        disabled={isBusy}
        value=""
        onChange={(event) => onPick(event.target.value)}
      >
        <option value="" disabled>
          {t("what.other")}
        </option>
        {groups.map((group) => (
          <optgroup key={group} label={group}>
            {ordered.rest
              .filter((category) => category.group === group)
              .map((category) => (
                <option key={category.name}>{category.name}</option>
              ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
