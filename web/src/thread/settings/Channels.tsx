// Where the notifications go besides the bell (F13, ADR-0010): a switch a channel, how much it says, and the quiet
// hours. Every choice is written at once with all the others; what waits to be written is what is shown. A channel that
// cannot carry anything says what it needs, in the service's words.

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useLabels, useNotifySettings, useSetNotifySettings, useTestNotification } from "../../api/queries";
import type { ChannelState, DetailLevel, NotifyPreferences, NotifySettings } from "../../api/types";
import { DETAIL_LEVELS, perChannel, PUSH_CHANNELS, type PushChannel } from "../../components/notify/common";
import { labelOf } from "../../lib/labels";
import { say } from "../parts/message";
import { Waiting } from "../parts/Waiting";

const NIGHT = "23:00-08:00"; // the quiet hours offered when they are turned on
/** Telegram is not set up to its end: nothing to turn on or off yet. */
const HALF_WAY = ["no_bot", "not_paired", "token_lost"] as const;

export function Channels() {
  const settings = useNotifySettings();
  return settings.data ? <Choices settings={settings.data} /> : <Waiting query={settings} lines={4} />;
}

const chosenIn = (settings: NotifySettings): NotifyPreferences => ({
  quiet_hours: settings.quiet_hours,
  detail: perChannel((channel) => settings.detail[channel] ?? "summary"),
  channels: PUSH_CHANNELS.filter((channel) => settings.channels.some((one) => one.channel === channel && one.on)),
});

function Choices({ settings }: { settings: NotifySettings }) {
  const { t } = useTranslation("prefs");
  const save = useSetNotifySettings();
  const chosen = save.isPending ? save.variables : chosenIn(settings);
  const write = (next: Partial<NotifyPreferences>): void => save.mutate({ ...chosen, ...next });
  return (
    <>
      <p>
        {t("channels.box")} <Link to="/bildirimler">{t("channels.openBox")}</Link>
      </p>
      {PUSH_CHANNELS.map((channel) => (
        <OneChannel
          key={channel}
          channel={channel}
          state={settings.channels.find((one) => one.channel === channel)}
          isOn={chosen.channels.includes(channel)}
          level={chosen.detail[channel] ?? "summary"}
          onSwitch={(isOn) =>
            write({ channels: PUSH_CHANNELS.filter((one) => (one === channel ? isOn : chosen.channels.includes(one))) })
          }
          onLevel={(level) => write({ detail: { ...chosen.detail, [channel]: level } })}
        />
      ))}
      <label className="switch">
        <span>
          {t("channels.quiet")}
          <small>{t("channels.quietHint")}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={chosen.quiet_hours !== ""}
          onChange={(event) => write({ quiet_hours: event.target.checked ? NIGHT : "" })}
        />
      </label>
      {chosen.quiet_hours ? (
        <Hours hours={chosen.quiet_hours} onPick={(hours) => write({ quiet_hours: hours })} />
      ) : null}
      {save.isError ? (
        <p role="alert" className="wrong">
          {t("notSaved", { why: save.error.message })}
        </p>
      ) : null}
    </>
  );
}

interface OneChannelProps {
  channel: PushChannel;
  state: ChannelState | undefined;
  isOn: boolean;
  level: DetailLevel;
  onSwitch: (isOn: boolean) => void;
  onLevel: (level: DetailLevel) => void;
}

function OneChannel({ channel, state, isOn, level, onSwitch, onLevel }: OneChannelProps) {
  const { t } = useTranslation("prefs");
  const labels = useLabels().data ?? {};
  const test = useTestNotification();
  const name = t(`channels.${channel}`);
  const isHeld = state !== undefined && state.stage !== "ready"; // something stands in its way
  const missing = HALF_WAY.find((stage) => stage === state?.stage);
  if (missing || (isHeld && !isOn)) {
    return (
      <div className="switch">
        <span>
          {name}
          <small>{missing ? t(`channels.${missing}`) : state?.note}</small>
        </span>
        {missing ? (
          <Link className="link" to="/ayarlar?acik=telegram">
            {t("channels.setUp")}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <>
      <label className="switch">
        <span>
          {name}
          {isHeld ? <small className="wrong">{state.note}</small> : null}
        </span>
        <input type="checkbox" role="switch" checked={isOn} onChange={(event) => onSwitch(event.target.checked)} />
      </label>
      {isOn ? (
        <div className="under">
          <label className="choice">
            {t("channels.detail")}
            <select
              value={level}
              onChange={(event) => onLevel(DETAIL_LEVELS.find((one) => one === event.target.value) ?? level)}
            >
              {DETAIL_LEVELS.map((one) => (
                <option key={one} value={one}>
                  {t(`channels.levels.${one}`)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="link"
            disabled={test.isPending}
            onClick={() =>
              void test
                .mutateAsync(channel)
                .then(() => say(t("channels.tested", { name: labelOf(labels, "Channel", channel) })))
                .catch(() => undefined) // told under it
            }
          >
            {t("channels.test")}
          </button>
          {test.isError ? (
            <p role="alert" className="wrong">
              {test.error.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

interface HoursProps {
  hours: string; // "23:00-08:00"
  onPick: (hours: string) => void;
}

/** When it is quiet, written once a field is left: a time is typed a part at a time. */
function Hours({ hours, onPick }: HoursProps) {
  const { t } = useTranslation("prefs");
  const [draft, setDraft] = useState<[from: string, to: string] | null>(null); // while a time is typed
  const [from = "", to = ""] = draft ?? hours.split("-");
  const problem = useId();
  const isSame = from !== "" && from === to;
  const leave = (): void => {
    const next = `${from}-${to}`;
    if (!from || !to || isSame) {
      return;
    }
    setDraft(null);
    if (next !== hours) {
      onPick(next);
    }
  };
  const wrong = isSame ? { "aria-invalid": true, "aria-describedby": problem } : {};
  return (
    <div className="under form hours">
      <label>
        {t("channels.from")}
        <input
          type="time"
          value={from}
          onChange={(event) => setDraft([event.target.value.slice(0, 5), to])}
          onBlur={leave}
          {...wrong}
        />
      </label>
      <label>
        {t("channels.to")}
        <input
          type="time"
          value={to}
          onChange={(event) => setDraft([from, event.target.value.slice(0, 5)])}
          onBlur={leave}
          {...wrong}
        />
      </label>
      {isSame ? (
        <p id={problem} className="wrong">
          {t("channels.same")}
        </p>
      ) : null}
    </div>
  );
}
