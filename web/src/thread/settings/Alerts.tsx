// When a notification comes (F13, architecture §14): each rule with its switch and, in plain words, what makes it speak.
// Changing one opens the older interface's editor in its place; one that is taken away can be brought back.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAlertRules, useLabels, useNewestAlertRules, useSetAlertRules } from "../../api/queries";
import type { AlertRule, AlertRules } from "../../api/types";
import { RuleEditor } from "../../components/notify/RuleEditor";
import { conditionWords } from "../../components/notify/rules";
import { labelOf } from "../../lib/labels";
import { useGiveBack } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { Menu } from "../parts/Menu";
import { say } from "../parts/message";
import { Waiting } from "../parts/Waiting";

const USUAL: readonly string[] = ["desktop", "telegram"]; // the channels a rule has unless it says others
const NEW = ""; // no rule has this name

export function Alerts() {
  const rules = useAlertRules();
  return rules.data ? <AlertList found={rules.data} /> : <Waiting query={rules} lines={6} />;
}

function AlertList({ found }: { found: AlertRules }) {
  const { t } = useTranslation("prefs");
  const newest = useNewestAlertRules();
  const save = useSetAlertRules();
  const [edited, setEdited] = useState<string | null>(null); // the name of the rule being changed
  const rules = save.isPending ? save.variables : found.rules;
  const adding = useGiveBack<HTMLButtonElement>(edited === NEW);

  const open = (name: string): void => {
    save.reset();
    setEdited(name);
  };
  const keep = (rule: AlertRule): void => {
    const next = edited === NEW ? [...rules, rule] : rules.map((one) => (one.name === edited ? rule : one));
    save.mutate(next, { onSuccess: () => setEdited(null) });
  };
  const drop = (rule: AlertRule): void => {
    const at = rules.indexOf(rule);
    // The whole list is written at once: it goes back among those there are now, which the service is asked for.
    const back = async (): Promise<unknown> => {
      const now = (await newest()).rules.filter((one) => one.name !== rule.name);
      return save.mutateAsync([...now.slice(0, at), rule, ...now.slice(at)]);
    };
    // A promise, not the mutation's own callback: the line may have closed by the time the service answers.
    void save
      .mutateAsync(rules.filter((one) => one !== rule))
      .then(() => say(t("alerts.dropped", { name: rule.name }), back))
      .catch(() => undefined); // told under the list
  };
  const editor = (rule: AlertRule | null) => (
    <EditorOf found={found} rule={rule} save={save} onSave={keep} onClose={() => setEdited(null)} />
  );
  return (
    <>
      {found.problem ? <p className="wrong">{t("alerts.problem", { why: found.problem })}</p> : null}
      <ul className="alerts" aria-label={t("names.uyari")}>
        {rules.map((rule) =>
          rule.name === edited ? (
            <li key={rule.name}>{editor(rule)}</li>
          ) : (
            <OneAlert
              key={rule.name}
              rule={rule}
              onSwitch={(enabled) => save.mutate(rules.map((one) => (one === rule ? { ...one, enabled } : one)))}
              onEdit={() => open(rule.name)}
              onDrop={() => drop(rule)}
            />
          ),
        )}
      </ul>
      {rules.length === 0 ? <p>{t("alerts.none")}</p> : null}
      {save.isError && edited === null ? (
        <p role="alert" className="wrong">
          {t("notSaved", { why: save.error.message })}
        </p>
      ) : null}
      {edited === NEW ? (
        editor(null)
      ) : (
        <div className="buttons">
          <button ref={adding} type="button" className="button" onClick={() => open(NEW)}>
            <Icon name="plus" size={18} />
            {t("alerts.add")}
          </button>
        </div>
      )}
    </>
  );
}

interface EditorOfProps {
  found: AlertRules;
  rule: AlertRule | null; // null: a new one
  save: ReturnType<typeof useSetAlertRules>;
  onSave: (rule: AlertRule) => void;
  onClose: () => void;
}

function EditorOf({ found, rule, save, onSave, onClose }: EditorOfProps) {
  const labels = useLabels().data ?? {};
  return (
    <RuleEditor
      rule={rule}
      events={found.events}
      labels={labels}
      saving={save.isPending}
      refusal={save.isError ? save.error.message : ""}
      onSave={onSave}
      onCancel={onClose}
    />
  );
}

interface OneAlertProps {
  rule: AlertRule;
  onSwitch: (isOn: boolean) => void;
  onEdit: () => void;
  onDrop: () => void;
}

function OneAlert({ rule, onSwitch, onEdit, onDrop }: OneAlertProps) {
  const { t } = useTranslation("prefs");
  const hint = useHint(rule);
  return (
    <li>
      <label className="switch">
        <span>
          {rule.name}
          <small>{hint}</small>
          {rule.note ? <small>{t("alerts.note", { note: rule.note })}</small> : null}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={rule.enabled ?? true}
          onChange={(event) => onSwitch(event.target.checked)}
        />
      </label>
      <Menu label={t("alerts.menu", { name: rule.name })}>
        <button type="button" data-done onClick={onEdit}>
          {t("alerts.edit")}
        </button>
        <button type="button" data-done onClick={onDrop}>
          {t("alerts.drop")}
        </button>
      </Menu>
    </li>
  );
}

/** What makes the rule speak, on what condition, and where it goes when that is not as usual. */
function useHint(rule: AlertRule): string {
  const { t } = useTranslation("prefs");
  const { t: words } = useTranslation("notifications");
  const labels = useLabels().data ?? {};
  const channels = rule.channels.filter((channel) => channel !== "in_app");
  const isUsual = channels.length === USUAL.length && USUAL.every((one) => channels.some((other) => other === one));
  const names = channels.map((channel) => labelOf(labels, "Channel", channel)).join(", ");
  const parts = [
    t(`events.${rule.event}`),
    conditionWords(rule, words),
    isUsual ? "" : channels.length > 0 ? t("alerts.only", { channels: names }) : t("alerts.boxOnly"),
    rule.quiet === false ? t("alerts.atNight") : "",
  ];
  return parts.filter(Boolean).join(", ");
}
