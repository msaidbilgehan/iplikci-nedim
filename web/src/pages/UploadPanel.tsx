// Adding documents by hand (F02) as a card: the box to drop them on, the plan of what would happen to each, and what
// was done with the plan the user confirmed. The steps themselves are hooks/useUpload's.

import { type DragEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Plan, Uploaded } from "../api/types";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { UploadIcon } from "../components/ui/Icons";
import { AddressStep } from "../components/ui/Say";
import { Table, Td, Th } from "../components/ui/Table";
import { fromList, type UploadStep, useUpload } from "../hooks/useUpload";
import { cn } from "../lib/cn";
import { formatPeriod } from "../lib/format";

interface UploadPanelProps {
  title?: string; // the card's title where the screen's own already says "Belge ekle"
}

export function UploadPanel({ title }: UploadPanelProps) {
  const { t } = useTranslation("documents");
  const [over, setOver] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const { step, isBusy, send, drop, apply, reset } = useUpload();

  function dropped(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    drop(event.dataTransfer);
  }

  return (
    <Card title={title ?? t("upload.title")}>
      <div className="flex flex-col gap-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={dropped}
          className={cn(
            // A row on a wide screen: the words beside the buttons, so the list below starts higher.
            "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-4 text-center",
            "sm:flex-row sm:text-left",
            over ? "border-teal-600 bg-teal-50 dark:bg-teal-950" : "border-zinc-300 dark:border-zinc-600",
          )}
        >
          <UploadIcon className="size-6 shrink-0 text-zinc-500" />
          <p className="flex-1 text-sm">{t("upload.text")}</p>
          <div className="flex shrink-0 flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => files.current?.click()} disabled={isBusy}>
              {t("upload.files")}
            </Button>
            <Button variant="secondary" onClick={() => folder.current?.click()} disabled={isBusy}>
              {t("upload.folder")}
            </Button>
          </div>
          <input
            ref={files}
            type="file"
            multiple
            // Any file: what a document is comes from its content, never its name or extension (the service tells).
            className="hidden"
            aria-label={t("upload.files")}
            onChange={(e) => void send(fromList(e.target.files))}
          />
          <input
            ref={folder}
            type="file"
            multiple
            // A whole folder: the browser hands over every file in it with its path.
            {...{ webkitdirectory: "" }}
            className="hidden"
            aria-label={t("upload.folder")}
            onChange={(e) => void send(fromList(e.target.files))}
          />
        </div>
        <StepView step={step} onApply={apply} onReset={reset} />
      </div>
    </Card>
  );
}

function StepView({
  step,
  onApply,
  onReset,
}: {
  step: UploadStep;
  onApply: (batch: string, plan: Plan, refused: Uploaded[]) => Promise<void>;
  onReset: () => void;
}) {
  const { t } = useTranslation("documents");
  switch (step.kind) {
    case "idle":
      return null;
    case "uploading":
      return (
        <p role="status" className="text-sm">
          {t("upload.uploading", { done: step.done, total: step.total })}
        </p>
      );
    case "reading":
      return (
        <p role="status" className="text-sm">
          {t("upload.reading", { count: step.total })}
        </p>
      );
    case "failed":
      return (
        <Alert tone="critical" title={t("upload.failed")} live>
          <p>{step.message}</p>
          <Button variant="secondary" className="mt-2" onClick={onReset}>
            {t("upload.restart")}
          </Button>
        </Alert>
      );
    case "applied": {
      const known = step.applied.counts.known ?? 0;
      return (
        <div className="flex flex-col gap-2">
          <Alert tone="good" title={t("upload.applied", { count: step.applied.stored })} live>
            {known > 0 ? <p>{t("upload.known", { count: known })}</p> : null}
            {step.applied.trash ? <p>{t("upload.trash")}</p> : null}
          </Alert>
          <Refused refused={step.refused} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="secondary" onClick={onReset}>
              {t("upload.another")}
            </Button>
            <AddressStep to="/belgeler" label={t("upload.documents")} />
            <AddressStep to="/" label={t("upload.home")} />
          </div>
        </div>
      );
    }
    case "planned":
    case "applying":
      return (
        <PlanView
          plan={step.plan}
          refused={step.refused}
          renewed={step.kind === "planned" && step.renewed}
          applying={step.kind === "applying"}
          onApply={() => onApply(step.batch, step.plan, step.refused)}
          onReset={onReset}
        />
      );
  }
}

interface PlanViewProps {
  plan: Plan;
  refused: Uploaded[];
  renewed: boolean;
  applying: boolean;
  onApply: () => Promise<void>;
  onReset: () => void;
}

function PlanView({ plan, refused, renewed, applying, onApply, onReset }: PlanViewProps) {
  const { t } = useTranslation("documents");
  const actions = Object.entries(plan.by_action)
    .map(([label, count]) => t("upload.planAction", { label, count }))
    .join(" · ");
  return (
    <div className="flex flex-col gap-3">
      {renewed ? (
        <Alert tone="warning" title={t("upload.renewed")} live>
          <p>{t("upload.renewedText")}</p>
        </Alert>
      ) : null}
      <Refused refused={refused} />
      {plan.changes === 0 ? (
        <Alert tone="neutral" title={t("upload.nothing")} />
      ) : (
        <>
          <p className="text-sm font-medium">{t("upload.plan", { actions })}</p>
          <Table>
            <caption className="sr-only">{t("upload.caption")}</caption>
            <thead>
              <tr>
                <Th>{t("upload.file")}</Th>
                <Th>{t("upload.action")}</Th>
                <Th>{t("upload.document")}</Th>
              </tr>
            </thead>
            <tbody>
              {plan.items.map((item) => (
                <tr key={`${item.source}/${item.name}`}>
                  <Td>{item.target && item.target !== item.name ? `${item.name} → ${item.target}` : item.name}</Td>
                  <Td>
                    {item.label}
                    {item.reason ? <span className="block text-xs">{item.reason}</span> : null}
                  </Td>
                  <Td>
                    {item.document
                      ? `${item.document.account} · ${formatPeriod(item.document.start ?? "", item.document.end)}`
                      : "—"}
                    {item.document?.check ? <span className="block text-xs">{item.document.check}</span> : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
      {plan.awaited.length > 0 ? (
        // A card statement sent again: the user is after a later one, so what the card waits for is said here too.
        <Alert tone="neutral" title={t("upload.awaited", { count: plan.awaited.length })}>
          <ul className="flex flex-col gap-1">
            {plan.awaited.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {plan.changes > 0 ? (
          <Button onClick={() => void onApply()} disabled={applying}>
            {applying ? t("upload.applying") : t("upload.apply")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onReset} disabled={applying}>
          {t("upload.cancel")}
        </Button>
      </div>
    </div>
  );
}

function Refused({ refused }: { refused: Uploaded[] }) {
  const { t } = useTranslation("documents");
  if (refused.length === 0) {
    return null;
  }
  return (
    <Alert tone="warning" title={t("upload.refused", { count: refused.length })}>
      <ul>
        {refused.map((r) => (
          <li key={r.name}>{t("upload.refusedItem", { name: r.name, reason: r.reason })}</li>
        ))}
      </ul>
    </Alert>
  );
}
