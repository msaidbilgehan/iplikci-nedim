// What the listed days still lack (F04, F11): a month's rows are listed as far as its documents go. A month that ended
// is over: a small line names the days its accounts' next documents add, so a row not here yet is known to be coming,
// and by when. The month that runs runs on, in a line too. Only one missing a document or wanting a check, which the
// user can do something about, stands out in a box. Each but the running month leads to its month-end page. The
// service says which months and accounts the listed days and the account filter touch (TransactionsOut.open).

import { useTranslation } from "react-i18next";

import type { OpenMonth } from "../../api/types";
import { AddedLater } from "../monthEnd/AddedLater";
import { SMALL } from "../monthEnd/parts";
import { Alert } from "../ui/Alert";
import { NextStep } from "../ui/Say";

export function OpenMonths({ months }: { months: readonly OpenMonth[] }) {
  const { t } = useTranslation("transactions");
  if (months.length === 0) {
    return null;
  }
  return (
    <section aria-label={t("unclosed.label")} className="flex flex-col gap-2">
      {months.map((month) => (
        <OpenMonthNote key={month.month} month={month} />
      ))}
    </section>
  );
}

function OpenMonthNote({ month }: { month: OpenMonth }) {
  const { t } = useTranslation("transactions");
  switch (month.status) {
    case "closed":
      return null; // the service lists no closed month; a closed one has nothing to say here
    case "running":
      return <p className={SMALL}>{t("unclosed.running", { month: month.month })}</p>;
    case "waiting":
      return <AddedLater month={month.month} link={month.link} accounts={month.accounts} />;
    default:
      return (
        <Alert
          tone={month.status === "check" ? "warning" : "neutral"}
          title={t(`unclosed.${month.status}`, { month: month.month })}
        >
          {month.accounts.length > 0 ? (
            <ul className="list-disc pl-5">
              {month.accounts.map((held) => (
                <li key={held.account.id}>
                  <span className="font-medium">{held.account.label}</span>: {held.waiting_for}
                </li>
              ))}
            </ul>
          ) : null}
          <NextStep step={{ link: month.link, label: t("unclosed.page", { month: month.month }) }} className="mt-1" />
        </Alert>
      );
  }
}
