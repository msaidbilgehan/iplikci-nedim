// The list's first word: what the movements found come to, said as one would. With nothing searched it tells the month
// that runs.

import { Trans, useTranslation } from "react-i18next";

import type { MovesSummary, Sums } from "../../api/types";
import { inMonth, monthOf } from "../lib/days";
import { abs, whole } from "../lib/money";

interface FindingProps {
  found: MovesSummary;
  isNarrowed: boolean;
}

export function Finding({ found, isNarrowed }: FindingProps) {
  const { t } = useTranslation("moves");
  if (isNarrowed) {
    return found.all.count > 0 ? <Told sums={found.all} isAside={found.main === "aside"} /> : t("say.none");
  }
  const now = found.months.find((one) => one.month === monthOf(found.today)) ?? found.months[0];
  return now ? (
    <Trans
      t={t}
      i18nKey="say.month"
      values={{ month: inMonth(now.month, found.today) }}
      components={[<Told key="told" sums={now.sums} />]}
    />
  ) : (
    t("say.empty")
  );
}

interface ToldProps {
  sums: Sums;
  isAside?: boolean; // each of them is of the savings: an income into a currency account is no news of its own
}

function Told({ sums, isAside = false }: ToldProps) {
  const { t } = useTranslation("moves");
  const { came, went, aside } = sums;
  if (!isAside && came.minor > 0 && went.minor > 0) {
    return t("say.both", { came: whole(came), went: whole(went) });
  }
  if (!isAside && went.minor > 0) {
    return t("say.went", { count: sums.went_count, amount: whole(went) });
  }
  if (!isAside && came.minor > 0) {
    return t("say.came", { count: sums.came_count, amount: whole(came) });
  }
  if (isAside && aside.minor > 0) {
    return (
      <Trans t={t} i18nKey="say.aside" values={{ amount: whole(aside) }} components={{ gold: <em className="gold" /> }} />
    );
  }
  if (isAside && aside.minor < 0) {
    return t("say.drawn", { amount: whole(abs(aside)) });
  }
  if (went.minor < 0) {
    return t("say.back", { amount: whole(abs(went)) });
  }
  return t("say.moved", { count: sums.count, amount: whole(sums.moved) });
}
