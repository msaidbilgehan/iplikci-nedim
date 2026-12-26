// What narrows the list besides the words: the filters a link or a press brought, each taken off with a press; and all
// of them in a sheet, for who would rather choose than write.

import { useTranslation } from "react-i18next";

import { useAccounts, useCategoryRules, useLabels } from "../../api/queries";
import { accountOptions } from "../../components/filters";
import {
  FilterChoices,
  filterOptions,
  FlowChoices,
  OwnDays,
  PeriodSelect,
  useFilterChips,
  usePeriodFilter,
} from "../../components/transactions/Filters";
import { Icon } from "../parts/Icon";
import { Sheet } from "../parts/Sheet";
import { everything } from "./address";

interface NarrowProps {
  params: URLSearchParams;
  onChange: (next: URLSearchParams) => void;
}

function useFilters({ params, onChange }: NarrowProps) {
  const { t } = useTranslation("transactions");
  const labels = useLabels().data ?? {};
  const accounts = accountOptions(useAccounts().data, labels, t("filters.closed"));
  const options = filterOptions(labels, accounts, useCategoryRules().data);
  const days = usePeriodFilter(params, onChange);
  return { options, days, chips: useFilterChips(params, onChange, { labels, options, days }) };
}

/** The filters set, as chips that take themselves off. */
export function Chips(props: NarrowProps) {
  const { t } = useTranslation("moves");
  const { chips } = useFilters(props);
  return chips.map(({ key, name, value, onRemove }) => (
    <button
      key={key}
      type="button"
      aria-pressed
      className="set"
      aria-label={t("find.off", { name, value })}
      onClick={onRemove}
    >
      {value}
      <Icon name="close" size={14} />
    </button>
  ));
}

interface FilterSheetProps extends NarrowProps {
  count: number | undefined; // the movements it leaves
  onClose: () => void;
}

/** Every filter, each at work as it is chosen. */
export function FilterSheet({ params, onChange, count, onClose }: FilterSheetProps) {
  const { t } = useTranslation("moves");
  const { options, days } = useFilters({ params, onChange });
  return (
    <Sheet title={t("filter.title")} onClose={onClose} broad>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-end gap-2">
          <PeriodSelect days={days} />
          {days.isOwn ? <OwnDays days={days} /> : null}
        </div>
        <FlowChoices params={params} onChange={onChange} />
        <FilterChoices params={params} onChange={onChange} options={options} />
      </div>
      <div className="buttons end">
        <button type="button" className="button" onClick={() => onChange(everything(params))}>
          {t("filter.clear")}
        </button>
        <button type="button" className="button main" onClick={onClose}>
          {count === 0 ? t("filter.none") : t("filter.show", { count: count ?? 0 })}
        </button>
      </div>
    </Sheet>
  );
}
