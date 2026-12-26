// Everything the program saw as it came, newest first (F05's event log): behind Haberler, for one who asks what happened
// and when.

import { useTranslation } from "react-i18next";

import { useAccounts, useLabels } from "../../api/queries";
import { EventsSection } from "../../components/feed/Events";
import { accountOptions } from "../../components/filters";
import { PageHeader } from "../../components/ui/PageHeader";
import { Kept } from "../frame/Kept";
import { PLACES } from "../places";

const [TODAY] = PLACES;

export default function Log() {
  const { t } = useTranslation("news");
  const labels = useLabels().data ?? {};
  const accounts = useAccounts().data;
  return TODAY ? (
    <Kept place={TODAY} back={{ to: "/bildirimler", name: t("title") }}>
      <PageHeader title={t("logTitle")} description={t("logText")} />
      <EventsSection labels={labels} accounts={accountOptions(accounts, labels, t("closed"))} />
    </Kept>
  ) : null;
}
