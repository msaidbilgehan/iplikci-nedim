// What the whole app has to say, above every page: the service cannot be reached, the session ended, a new version of
// the program waits, installs or is out (ADR-0022, F21), or, once, that the interface is new (ADR-0027).

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import { useInstallUpdate, useSetup, useUpdate } from "../../api/queries";
import type { UpdateRelease, UpdateState } from "../../api/types";
import { ReleaseNotes } from "../../components/settings/UpdatesCard";
import { formatClock, formatSize } from "../../lib/format";
import { hasChosenLook, saveLook } from "../../lib/preferences";
import { isFirstDay } from "../today/firstDay";
import { useReach } from "./useReach";

const SETTINGS = "/ayarlar";

export function Strips() {
  const { reach, since } = useReach();
  if (reach === "away") {
    return <Away since={since} />;
  }
  if (reach === "out") {
    return <Out />;
  }
  return (
    <>
      <Update />
      <Renewed />
    </>
  );
}

function Away({ since }: { since: number }) {
  const { t } = useTranslation("frame");
  const client = useQueryClient();
  return (
    <div className="strip-news" role="alert">
      <p>
        <b>{t("away.title")}</b> {since > 0 ? `${t("away.since", { time: formatClock(new Date(since).toISOString()) })} ` : ""}
        {t("away.text")}
      </p>
      <button type="button" className="button" onClick={() => void client.refetchQueries({ type: "active" })}>
        {t("away.retry")}
      </button>
    </div>
  );
}

function Out() {
  const { t } = useTranslation("frame");
  return (
    <div className="strip-news" role="alert">
      <p>
        <b>{t("out.title")}</b> {t("out.text")}
      </p>
    </div>
  );
}

/** Settings has the same in full, so the strip leaves that page alone. */
function Update() {
  const { t } = useTranslation("frame");
  const { pathname } = useLocation();
  const found = useUpdate().data;
  if (!found || pathname === SETTINGS) {
    return null;
  }
  if (found.installing) {
    return (
      <div className="strip-news calm-news" role="status">
        <p>
          <b>{t("update.installing", { version: found.installing })}</b> {t("update.installingText")}
        </p>
      </div>
    );
  }
  if (!found.available) {
    return null;
  }
  return found.automatic && found.available.size > 0 ? (
    <Ready state={found} release={found.available} />
  ) : (
    <ByHand release={found.available} />
  );
}

interface ReadyProps {
  state: UpdateState;
  release: UpdateRelease;
}

/** The version found, to install with one button: in "ask" mode, or after an install by itself that failed. */
function Ready({ state, release }: ReadyProps) {
  const { t } = useTranslation("frame");
  const install = useInstallUpdate();
  const failed = state.last !== null && !state.last.ok && state.last.to_version === release.version;
  return (
    <section className="strip-news calm-news" aria-label={t("update.ready", { version: release.version })}>
      <p>
        <b>{t("update.ready", { version: release.version })}</b>{" "}
        {failed ? (
          <>
            {t("update.failedText")} <Link to={`${SETTINGS}?acik=surum`}>{t("update.why")}</Link>
          </>
        ) : (
          t("update.readyText")
        )}
      </p>
      <button
        type="button"
        className="button"
        disabled={install.isPending || install.isSuccess}
        onClick={() => install.mutate()}
      >
        {t("update.install", { size: formatSize(release.size) })}
      </button>
      {release.notes ? (
        <details>
          <summary>{t("update.notes")}</summary>
          <ReleaseNotes text={release.notes} />
        </details>
      ) : null}
      {install.isError ? <p role="alert">{t("update.refused", { error: install.error.message })}</p> : null}
    </section>
  );
}

/** A copy installed by hand cannot install itself: the release's page has its installer. */
function ByHand({ release }: { release: UpdateRelease }) {
  const { t } = useTranslation("frame");
  return (
    <section className="strip-news calm-news" aria-label={t("update.released", { version: release.version })}>
      <p>
        <b>{t("update.released", { version: release.version })}</b> {t("update.byHandText")}{" "}
        <a
          href={release.page}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t("update.page")} ${t("update.newTab")}`}
        >
          {t("update.page")}
        </a>
      </p>
    </section>
  );
}

/** Said until it is read, in a browser that has not chosen an interface: this one is new, and the one before it is a
 * press away. */
function Renewed() {
  const [isRead, setRead] = useState(false);
  if (isRead || hasChosenLook()) {
    return null;
  }
  return (
    <News
      onRead={() => {
        saveLook("thread");
        setRead(true);
      }}
    />
  );
}

/** Not for whoever begins with this interface: the first day chooses it (today/Start), and there is no way back to tell. */
function News({ onRead }: { onRead: () => void }) {
  const { t } = useTranslation("frame");
  const setup = useSetup().data;
  if (!setup || isFirstDay(setup) || hasChosenLook()) {
    return null;
  }
  return (
    <section className="strip-news calm-news" aria-label={t("renewed.title")}>
      <p>
        <b>{t("renewed.title")}</b>{" "}
        <Trans t={t} i18nKey="renewed.text" components={{ settings: <Link to={`${SETTINGS}?acik=arayuz`} /> }} />
      </p>
      <button type="button" className="button" onClick={onRead}>
        {t("renewed.ok")}
      </button>
    </section>
  );
}
