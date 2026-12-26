// Ayarlar: every line says how it is set and one opens at a time, in its place. What a line holds is the older
// interface's own card where that does the job; what needs a page has one. The way back to the older interface stands on
// its own line, its button in sight (ADR-0027). A step that ends the service takes the lines' place with what happened.

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";

import {
  useAccounts,
  useAlertRules,
  useCategoryRules,
  useEvds,
  useLabels,
  useMemories,
  useNotifySettings,
  useOtherSenders,
  useQuestions,
  useSettings,
  useSync,
  useSystem,
  useUpdate,
} from "../../api/queries";
import type { Settings as Found } from "../../api/types";
import { DeliveryLog } from "../../components/notify/DeliveryLog";
import { TelegramCard } from "../../components/notify/TelegramCard";
import { useTheme } from "../../components/Preferences";
import { BackupEditor, BackupNow } from "../../components/settings/BackupField";
import { EvdsCard } from "../../components/settings/EvdsKey";
import { MailEditor } from "../../components/settings/MailFields";
import { BusinessNamesEditor, NamesEditor } from "../../components/settings/NameList";
import { BackupRestore, type Ending, EndingState, ServiceCard, showsCards } from "../../components/settings/ServiceLife";
import { SyncCard } from "../../components/settings/SyncCard";
import { UpdatesCard } from "../../components/settings/UpdatesCard";
import { CardPlace } from "../../components/ui/Card";
import { localDay } from "../../lib/format";
import { labelOf } from "../../lib/labels";
import { openLook, type Theme, THEMES } from "../../lib/preferences";
import { ExportsCard, OtherSendersCard } from "../../pages/SystemPage";
import { OneOf } from "../parts/OneOf";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { Alerts } from "./Alerts";
import { Channels } from "./Channels";
import { DoingLine, Group, LeadingLine, lineId, OpeningLine } from "./Lines";
import * as now from "./now";

const OPEN = "acik";
const PLACES_SHOWN = 8;

export default function Settings() {
  const { t } = useTranslation("prefs");
  const settings = useSettings();
  const [ending, setEnding] = useState<Ending | null>(null);
  return (
    <>
      <Title>{t("title")}</Title>
      <div className="field plain-head">
        <div className="say">
          <h1>{t("title")}</h1>
        </div>
      </div>
      <div className="paper">
        {ending ? <EndingState ending={ending} onChange={setEnding} /> : null}
        {showsCards(ending) ? (
          settings.data ? (
            <Lines settings={settings.data} onEnding={setEnding} />
          ) : (
            <Waiting query={settings} lines={8} />
          )
        ) : null}
      </div>
    </>
  );
}

/** The one line that is open, kept in the address; one a link names comes into view. */
function useOpen(): [open: string, line: (id: string) => { id: string; isOpen: boolean; onToggle: () => void }] {
  const [params, setParams] = useSearchParams();
  const open = params.get(OPEN) ?? "";
  const pressed = useRef(""); // the line opened by its own button, which is in view and has the focus
  const before = useRef(open); // the line open until now; the page's first one leaves the focus where a page begins
  useEffect(() => {
    if (open && open !== pressed.current) {
      const line = document.getElementById(lineId(open));
      line?.scrollIntoView({ block: "start", behavior: "instant" }); // what it opens may come later, under its name
      if (open !== before.current) {
        line?.querySelector("button")?.focus({ preventScroll: true }); // the link was in a line that closed
      }
    }
    before.current = open;
    pressed.current = "";
  }, [open]);
  const toggle = (id: string): void => {
    pressed.current = id;
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        if (id === open) {
          next.delete(OPEN);
        } else {
          next.set(OPEN, id);
        }
        return next;
      },
      { replace: true },
    );
  };
  return [open, (id) => ({ id, isOpen: id === open, onToggle: () => toggle(id) })];
}

interface LinesProps {
  settings: Found;
  onEnding: (ending: Ending) => void;
}

function Lines({ settings, onEnding }: LinesProps) {
  const { t } = useTranslation("prefs");
  const labels = useLabels().data ?? {};
  const today = useAccounts().data?.today ?? localDay(new Date().toISOString());
  const system = useSystem().data;
  const notify = useNotifySettings().data;
  const alerts = useAlertRules().data;
  const senders = useOtherSenders().data;
  const rules = useCategoryRules().data;
  const evds = useEvds().data;
  const sync = useSync().data;
  const memories = useMemories().data;
  const update = useUpdate().data;
  const questions = useQuestions().data;
  const { theme, setTheme } = useTheme();
  const [, line] = useOpen();
  const wait = t("now.waiting");
  const themes: [Theme, string][] = THEMES.map((one) => [one, t(`look.${one}`)]);
  return (
    <div className="settings">
      <Group name={t("groups.you")}>
        <OpeningLine {...line("ad")} name={t("names.ad")} now={now.namesNow(settings, t)}>
          <p>{t("you.names")}</p>
          <NamesEditor settings={settings} />
          <h4>{t("you.companies")}</h4>
          <p>{t("you.companiesText")}</p>
          <BusinessNamesEditor settings={settings} />
        </OpeningLine>
        <OpeningLine {...line("eposta")} name={t("names.eposta")} now={system ? now.mailNow(system, today, t) : wait}>
          <MailEditor settings={settings} pairing="link" />
          <p>
            <Link to="/sistem">{t("mail.messages")}</Link>
          </p>
        </OpeningLine>
        <OpeningLine {...line("telegram")} name={t("names.telegram")} now={notify ? now.telegramNow(notify, t) : wait}>
          <Alone>
            <TelegramCard />
          </Alone>
        </OpeningLine>
        <OpeningLine {...line("gonderen")} name={t("names.gonderen")} now={senders ? now.sendersNow(senders, t) : wait}>
          <Alone>
            <OtherSendersCard />
          </Alone>
        </OpeningLine>
      </Group>
      <Group name={t("groups.news")}>
        <OpeningLine
          {...line("bildirim")}
          name={t("names.bildirim")}
          now={notify ? now.channelsNow(notify, (channel) => labelOf(labels, "Channel", channel), t) : wait}
        >
          <Channels />
        </OpeningLine>
        <OpeningLine {...line("uyari")} name={t("names.uyari")} now={alerts ? now.alertsNow(alerts, t) : wait}>
          <Alerts />
        </OpeningLine>
        <OpeningLine {...line("gonderilen")} name={t("names.gonderilen")} now={t("now.sent")}>
          <Alone>
            <DeliveryLog />
          </Alone>
        </OpeningLine>
      </Group>
      <Group name={t("groups.rules")}>
        <OpeningLine {...line("kurallar")} name={t("names.kurallar")} now={rules ? now.rulesNow(rules, t) : wait}>
          {rules && rules.places.length > 0 ? (
            <ul className="rows tight">
              {rules.places.slice(-PLACES_SHOWN).map((place) => (
                <li key={`${place.merchant}${place.category}`} className="row">
                  <span className="who">{place.merchant}</span>
                  <span className="hint">{place.category}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p>{t("rules.text")}</p>
          <p>
            <Link to="/kurallar">{t("rules.open")}</Link>
          </p>
        </OpeningLine>
        <OpeningLine {...line("tufe")} name={t("names.tufe")} now={evds ? now.evdsNow(evds, today, t) : wait}>
          <Alone>
            <EvdsCard />
          </Alone>
        </OpeningLine>
      </Group>
      <Group name={t("groups.data")}>
        <OpeningLine {...line("yedek")} name={t("names.yedek")} now={system ? now.backupNow(system, today, t) : wait}>
          <BackupEditor settings={settings} />
          <BackupNow />
          <BackupRestore onEnding={onEnding} />
        </OpeningLine>
        <OpeningLine {...line("esitleme")} name={t("names.esitleme")} now={sync ? now.syncNow(sync, t) : wait}>
          <Alone>
            <SyncCard />
          </Alone>
        </OpeningLine>
        <OpeningLine {...line("claude")} name={t("names.claude")} now={memories ? now.claudeNow(memories, t) : wait}>
          <p>{t("claude.text")}</p>
          <p>
            <Link to="/kurulum/claude">{t("claude.open")}</Link>
          </p>
        </OpeningLine>
        <OpeningLine {...line("dosya")} name={t("names.dosya")} now={t("now.files")}>
          <Alone>
            <ExportsCard />
          </Alone>
        </OpeningLine>
      </Group>
      <Group name={t("groups.program")}>
        <DoingLine id="arayuz" name={t("names.arayuz")} now={t("now.thread")}>
          <button type="button" className="button" onClick={() => openLook("classic")}>
            {t("look.back")}
          </button>
        </DoingLine>
        <OpeningLine {...line("gorunum")} name={t("names.gorunum")} now={now.themeNow(theme, t)}>
          <OneOf<Theme> label={t("look.legend")} value={theme} options={themes} onPick={setTheme} />
        </OpeningLine>
        <OpeningLine {...line("surum")} name={t("names.surum")} now={update ? now.updateNow(update, t) : wait}>
          <Alone>
            <UpdatesCard />
          </Alone>
        </OpeningLine>
        <OpeningLine
          {...line("durum")}
          name={t("names.durum")}
          now={system && questions ? now.healthNow(system, questions, today, t) : wait}
        >
          <Alone>
            <ServiceCard home={settings.home} onEnding={onEnding} />
          </Alone>
          <p>
            <Link to="/sistem">{t("health.more")}</Link>
          </p>
        </OpeningLine>
        <LeadingLine id="kurulum" name={t("names.kurulum")} now={t("now.setup")} to="/kurulum" />
      </Group>
    </div>
  );
}

/** A card of the older interface in a line, which has said its name already. */
const Alone = ({ children }: { children: ReactNode }) => <CardPlace value="alone">{children}</CardPlace>;
