// Adding documents (F02), from anywhere: by a button, or by dropping files or a folder on the window. The sheet says
// what each one is before anything is kept; the steps are hooks/useUpload's.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useCalendar, useNotifySettings, useSetup } from "../../api/queries";
import type { Plan, Uploaded } from "../../api/types";
import { fromList, type Upload, useUpload } from "../../hooks/useUpload";
import { stretch } from "../lib/days";
import { useTouch } from "../parts/hooks";
import { Icon, type IconName } from "../parts/Icon";
import { say } from "../parts/message";
import { Sheet } from "../parts/Sheet";

const SHOWN = 12; // a folder of years would fill the sheet; the rest are counted

let isAsked = false;
const listeners = new Set<() => void>();

function ask(next: boolean): void {
  isAsked = next;
  for (const listener of listeners) {
    listener();
  }
}

/** Open the sheet, from any page. */
export const addDocument = (): void => ask(true);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function AddSheet() {
  const { t } = useTranslation("add");
  const isOpen = useSyncExternalStore(subscribe, () => isAsked);
  const upload = useUpload();
  const isOver = useDrop(upload);
  const { step } = upload;
  const close = (): void => {
    if (step.kind === "applying") {
      return; // what was confirmed goes on; the sheet waits for it
    }
    upload.reset();
    ask(false);
  };
  useEffect(() => {
    if (step.kind === "applied") {
      say(t("applied", { count: step.applied.stored }));
      upload.reset();
      ask(false);
    }
  }, [step, t, upload]);
  const plan = step.kind === "planned" || step.kind === "applying" ? step.plan : null;
  const title = plan === null ? t("title") : newOf(plan) > 0 ? t("titlePlan") : t("titleNothing");
  return (
    <>
      {isOver ? (
        <div className="drop-here" aria-hidden="true">
          <p>{t("here")}</p>
        </div>
      ) : null}
      {isOpen || step.kind !== "idle" ? (
        <Sheet title={title} onClose={close}>
          <Steps upload={upload} onClose={close} />
        </Sheet>
      ) : null}
    </>
  );
}

const KEPT: readonly string[] = ["processed", "copy", "unreadable", "unprocessed"];

/** How many documents the plan would keep; one that is already there comes again only as a note of how it came. */
const newOf = (plan: Plan): number => KEPT.reduce((sum, action) => sum + (plan.counts[action] ?? 0), 0);

/** Files may be dropped anywhere on the window; whether some are over it now. */
function useDrop(upload: Upload): boolean {
  const [isOver, setOver] = useState(false);
  const latest = useRef(upload);
  useEffect(() => {
    latest.current = upload;
  });
  useEffect(() => {
    const hasFiles = (event: DragEvent): boolean => [...(event.dataTransfer?.types ?? [])].includes("Files");
    const over = (event: DragEvent): void => {
      if (!hasFiles(event)) {
        return;
      }
      const isTaken = event.defaultPrevented; // over a box of the page's own (the wizard's), which takes them itself
      event.preventDefault();
      setOver(!isTaken && !latest.current.isBusy);
    };
    const leave = (event: DragEvent): void => {
      if (!event.relatedTarget) {
        setOver(false);
      }
    };
    const drop = (event: DragEvent): void => {
      if (!hasFiles(event)) {
        return;
      }
      const isTaken = event.defaultPrevented;
      event.preventDefault();
      setOver(false);
      if (event.dataTransfer && !isTaken && !latest.current.isBusy) {
        latest.current.drop(event.dataTransfer);
      }
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return isOver;
}

interface StepsProps {
  upload: Upload;
  onClose: () => void;
}

function Steps({ upload, onClose }: StepsProps) {
  const { t } = useTranslation("add");
  const { step } = upload;
  switch (step.kind) {
    case "idle":
      return <Ask upload={upload} onClose={onClose} />;
    case "uploading":
      return <p role="status">{t("uploading", { count: step.total, done: step.done })}</p>;
    case "reading":
      return <p role="status">{t("reading", { count: step.total })}</p>;
    case "failed":
      return (
        <>
          <p role="alert">{t("failed", { error: step.message })}</p>
          <div className="buttons end">
            <button type="button" className="button main" onClick={upload.reset}>
              {t("again")}
            </button>
          </div>
        </>
      );
    case "planned":
    case "applying":
      return <Planned upload={upload} onClose={onClose} />;
    case "applied":
      return null;
  }
}

function Ask({ upload, onClose }: StepsProps) {
  const { t } = useTranslation("add");
  const isTouch = useTouch();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="drop">
        <Icon name="upload" size={28} />
        <p>{isTouch ? t("touch") : t("drop")}</p>
        <div className="buttons">
          <button type="button" className="button main" onClick={() => files.current?.click()}>
            {t("files")}
          </button>
          {isTouch ? null : (
            <button type="button" className="button" onClick={() => folder.current?.click()}>
              {t("folder")}
            </button>
          )}
        </div>
        <input
          ref={files}
          type="file"
          multiple
          hidden
          aria-label={t("files")}
          onChange={(event) => void upload.send(fromList(event.target.files))}
        />
        <input
          ref={folder}
          type="file"
          multiple
          hidden
          {...{ webkitdirectory: "" }}
          aria-label={t("folder")}
          onChange={(event) => void upload.send(fromList(event.target.files))}
        />
      </div>
      <Ways onClose={onClose} />
    </>
  );
}

/** What comes without a hand: whether it is set up, or the way to set it up. */
function Ways({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("add");
  const setup = useSetup().data;
  const settings = useNotifySettings().data;
  const mail = setup?.steps.find((step) => step.step === "mail")?.done ?? null;
  const telegram = settings
    ? settings.telegram_documents && settings.channels.some((one) => one.channel === "telegram" && one.ready)
    : null;
  const ways: readonly { key: string; icon: IconName; name: string; isOn: boolean | null; on: string; off: string }[] = [
    { key: "eposta", icon: "mail", name: t("mail"), isOn: mail, on: t("mailOn"), off: t("mailOff") },
    { key: "telegram", icon: "phone", name: t("telegram"), isOn: telegram, on: t("telegramOn"), off: t("telegramOff") },
  ];
  return (
    <section>
      <h3>{t("byItself")}</h3>
      <ul className="ways">
        {ways.map(({ key, icon, name, isOn, on, off }) => (
          <li key={key}>
            <Icon name={icon} />
            {name}
            <small>
              {isOn === false ? (
                <Link className="link" to={`/ayarlar?acik=${key}`} onClick={onClose}>
                  {off}
                </Link>
              ) : (
                on
              )}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Planned({ upload, onClose }: StepsProps) {
  const { t } = useTranslation("add");
  const { step } = upload;
  if (step.kind !== "planned" && step.kind !== "applying") {
    return null;
  }
  const { batch, plan, refused } = step;
  const isApplying = step.kind === "applying";
  return (
    <>
      {step.kind === "planned" && step.renewed ? <p role="status">{t("renewed")}</p> : null}
      <Verdicts plan={plan} refused={refused} />
      {plan.awaited.length > 0 ? (
        <section>
          <h3>{t("awaited", { count: plan.awaited.length })}</h3>
          {plan.awaited.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      ) : null}
      <div className="buttons end">
        {newOf(plan) > 0 ? (
          <>
            <button type="button" className="button" disabled={isApplying} onClick={onClose}>
              {t("cancel")}
            </button>
            <button
              type="button"
              className="button main"
              disabled={isApplying}
              onClick={() => void upload.apply(batch, plan, refused)}
            >
              {isApplying ? t("applying") : t("apply")}
            </button>
          </>
        ) : (
          <button type="button" className="button main" onClick={onClose}>
            {t("ok")}
          </button>
        )}
      </div>
    </>
  );
}

/** What each file is, the new documents one by one, what is already there or is not taken counted. */
function Verdicts({ plan, refused }: { plan: Plan; refused: readonly Uploaded[] }) {
  const { t } = useTranslation("add");
  const today = useCalendar().data?.today;
  const told = plan.items.filter((item) => KEPT.includes(item.action)).slice(0, SHOWN);
  const count = (action: string): number => plan.counts[action] ?? 0;
  const counted = [
    { key: "known", count: count("known"), text: t("known", { count: count("known") }) },
    { key: "business", count: count("business"), text: t("business", { count: count("business") }) },
    { key: "not_document", count: count("not_document"), text: t("notDocument", { count: count("not_document") }) },
  ].filter((line) => line.count > 0);
  return (
    <>
      {told.length > 0 ? (
        <ul className="ways">
          {told.map((item) => (
            <li key={`${item.source}/${item.name}`}>
              <Icon name="file" />
              <PlanLine item={item} today={today} />
            </li>
          ))}
        </ul>
      ) : null}
      {newOf(plan) > told.length ? <p>{t("more", { count: newOf(plan) - told.length })}</p> : null}
      {counted.map((line) => (
        <p key={line.key}>{line.text}</p>
      ))}
      {refused.map((file) => (
        <p key={file.name}>{t("refused", { name: file.name, reason: file.reason })}</p>
      ))}
    </>
  );
}

function PlanLine({ item, today }: { item: Plan["items"][number]; today: string | undefined }) {
  const { t } = useTranslation("add");
  const { document } = item;
  const name = document
    ? `${document.account}, ${stretch(document.start || document.end, document.end, today)}`
    : item.name;
  const said: Readonly<Record<string, string>> = {
    copy: t("copy"),
    unreadable: t("unreadable"),
    unprocessed: t("unprocessed"),
  };
  const told = [document && document.rows > 0 ? t("rows", { count: document.rows }) : "", document?.check ?? ""];
  return (
    <>
      <span>{name}</span>
      <small>{said[item.action] ?? told.filter(Boolean).join(", ")}</small>
    </>
  );
}
