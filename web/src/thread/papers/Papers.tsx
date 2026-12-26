// Belgeler: whether the documents of every account are here, a thread for each that breaks where a document is missing;
// what comes next and who brings it; and the documents as they came. The address keeps the older interface's filters.

import { useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAccounts, useCoverage, useNotifySettings, useSystem } from "../../api/queries";
import type { SystemStatus } from "../../api/types";
import { formatTime, localDay } from "../../lib/format";
import { addDocument } from "../frame/AddSheet";
import { onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { accountName } from "../lib/names";
import { useWide } from "../parts/hooks";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { Arrived } from "./Arrived";
import { type Cover, comingOf, coverOf, daysSaid, isBroken, isMonth } from "./cover";
import { Next } from "./Next";
import { Threads } from "./Threads";

const MAIL = "/ayarlar?acik=eposta";

export default function Papers() {
  const { t } = useTranslation("papers");
  const isWide = useWide();
  const accounts = useAccounts();
  const coverage = useCoverage();
  const system = useSystem().data;
  const cover = useMemo(
    () => (coverage.data && accounts.data ? coverOf(coverage.data, accounts.data) : null),
    [coverage.data, accounts.data],
  );
  const kept = system ? Object.values(system.documents).reduce((sum, count) => sum + count, 0) : null;
  return (
    <>
      <Title>{t("title")}</Title>
      <div className="field documents">
        {cover ? (
          <>
            <div className="say">
              <h1>{kept === 0 ? t("say.none") : <Finding cover={cover} />}</h1>
              {kept === 0 ? (
                <p>{t("say.noneText")}</p>
              ) : system && accounts.data ? (
                <Ways mail={system.mail} today={accounts.data.today} />
              ) : null}
              <button type="button" className="button main on-field small-main narrow-only" onClick={addDocument}>
                {t("add")}
              </button>
            </div>
            {cover.lines.length > 0 && accounts.data ? <Threads cover={cover} today={accounts.data.today} /> : null}
          </>
        ) : (
          <Waiting query={coverage.isError ? coverage : accounts} />
        )}
      </div>
      <div className="paper list-and-detail">
        <Arrived today={accounts.data?.today ?? ""} />
        {accounts.data ? (
          isWide ? (
            <aside className="detail" aria-label={t("next.label")}>
              <Next coming={comingOf(accounts.data)} today={accounts.data.today} />
            </aside>
          ) : (
            <Next coming={comingOf(accounts.data)} today={accounts.data.today} />
          )
        ) : null}
      </div>
    </>
  );
}

/** Whether something is missing: which days of which account, or of how many. */
function Finding({ cover }: { cover: Cover }) {
  const { t } = useTranslation("papers");
  const broken = cover.lines.filter(isBroken);
  const [first] = broken;
  if (!first) {
    return <>{t("say.whole")}</>;
  }
  const [gap] = first.gaps;
  const account = withEnding(accountName(first.name), "in");
  const key = broken.length > 1 ? "many" : first.gaps.length > 1 ? "oneMany" : gap ? "one" : "late";
  return (
    <Trans
      t={t}
      i18nKey={`say.${key}`}
      values={{
        account,
        days: gap ? t(isMonth(gap) ? "say.month" : "say.days", { days: daysSaid(gap, cover.window.to) }) : "",
        count: broken.length > 1 ? broken.length : first.gaps.length,
      }}
      components={{ lack: <em className="lack" /> }}
    />
  );
}

/** How the documents come by themselves, and what stands in the way. */
function Ways({ mail, today }: { mail: SystemStatus["mail"]; today: string }) {
  const { t } = useTranslation("papers");
  const settings = useNotifySettings().data;
  const hasTelegram =
    settings?.telegram_documents === true && settings.channels.some((one) => one.channel === "telegram" && one.ready);
  const isStopped = mail.stopped || mail.last_error !== "";
  const when = mail.last_run ? lookOf(mail.last_run, today, (time) => t("ways.today", { time })) : "";
  return (
    <p>
      {!mail.configured
        ? t("ways.mailOff")
        : isStopped
          ? t("ways.mailStopped")
          : when
            ? t("ways.mail", { when })
            : t("ways.mailWaits")}{" "}
      {!mail.configured || isStopped ? (
        <Link className="on-field-link" to={MAIL}>
          {t(mail.configured ? "ways.fix" : "ways.connect")}
        </Link>
      ) : hasTelegram ? (
        t("ways.telegram")
      ) : null}
    </p>
  );
}

/** "bugün 10.32’de" or "24 Aralık’ta". */
function lookOf(instant: string, today: string, asToday: (time: string) => string): string {
  const day = localDay(instant);
  if (day !== today) {
    return onDay(day, today);
  }
  const time = formatTime(instant).slice(-5).replace(":", ".");
  return asToday(withEnding(time, "de"));
}
