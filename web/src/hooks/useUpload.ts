// Adding documents by hand (F02), the steps both interfaces show their own way: the files go up into a batch the
// service keeps aside, the plan says what would happen to each, and only the plan the user confirms is applied. A file
// that changed since the plan makes the service refuse; the plan is then made again. A folder comes whole, chosen or
// dropped, its hidden files (.DS_Store and the like) left out; what each file is the service reads from its content,
// never its name (K24).

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, api } from "../api/client";
import { keys } from "../api/queries";
import type { Applied, Plan, Uploaded } from "../api/types";

/** A file to send, with its place in the folder it came in (or its name alone). */
export interface Picked {
  file: File;
  path: string;
}

export type UploadStep =
  | { kind: "idle" }
  | { kind: "uploading"; done: number; total: number }
  | { kind: "reading"; total: number } // the service reads every file to tell what it is: a folder takes a while
  | { kind: "planned"; batch: string; plan: Plan; refused: Uploaded[]; renewed: boolean }
  | { kind: "applying"; batch: string; plan: Plan; refused: Uploaded[] }
  | { kind: "applied"; applied: Applied; refused: Uploaded[] }
  | { kind: "failed"; message: string };

export interface Upload {
  step: UploadStep;
  isBusy: boolean;
  send: (picked: Picked[]) => Promise<void>;
  drop: (dropped: DataTransfer) => void; // files, or folders with everything in them
  apply: (batch: string, plan: Plan, refused: Uploaded[]) => Promise<void>;
  reset: () => void;
}

export function useUpload(): Upload {
  const { t } = useTranslation("documents");
  const { t: tc } = useTranslation();
  const [step, setStep] = useState<UploadStep>({ kind: "idle" });
  const client = useQueryClient();
  // Each upload has its number, and reset takes the next: one the person left is not told of any more, and sends no
  // further file.
  const run = useRef(0);
  const begin = (): ((step: UploadStep) => boolean) => {
    run.current += 1;
    const mine = run.current;
    return (next) => {
      if (mine === run.current) {
        setStep(next);
      }
      return mine === run.current;
    };
  };
  const failure = (error: unknown): UploadStep => ({
    kind: "failed",
    message: error instanceof Error ? error.message : tc("unexpected"),
  });

  async function send(picked: Picked[]): Promise<void> {
    const chosen = picked.filter(({ path }) => !path.split("/").some((part) => part.startsWith(".")));
    if (chosen.length === 0) {
      if (picked.length > 0) {
        setStep({ kind: "failed", message: t("upload.empty") });
      }
      return;
    }
    const tell = begin();
    try {
      tell({ kind: "uploading", done: 0, total: chosen.length });
      const sent = await uploadAll(chosen, (done) => tell({ kind: "uploading", done, total: chosen.length }));
      if (!sent || !tell({ kind: "reading", total: chosen.length - sent.refused.length })) {
        return;
      }
      const plan = await api.post<Plan>("/api/inbox/plan", { upload: sent.batch });
      tell({ kind: "planned", batch: sent.batch, plan, refused: sent.refused, renewed: false });
    } catch (error) {
      tell(failure(error));
    }
  }

  async function apply(batch: string, plan: Plan, refused: Uploaded[]): Promise<void> {
    const tell = begin();
    tell({ kind: "applying", batch, plan, refused });
    try {
      const applied = await api.post<Applied>("/api/inbox/apply", { plan_id: plan.plan_id });
      tell({ kind: "applied", applied, refused });
      void client.invalidateQueries({ queryKey: keys.allDocuments });
      void client.invalidateQueries({ queryKey: keys.system });
    } catch (error) {
      if (error instanceof ApiError && error.code === "plan_stale") {
        try {
          const again = await api.post<Plan>("/api/inbox/plan", { upload: batch });
          tell({ kind: "planned", batch, plan: again, refused, renewed: true });
        } catch (renewing) {
          tell(failure(renewing));
        }
        return;
      }
      tell(failure(error));
    }
  }

  function drop(dropped: DataTransfer): void {
    // A dropped folder is an entry, not a file: its files are read from it. The entries are taken while the event
    // lasts; the browser empties the dropped items after it.
    const entries = Array.from(dropped.items ?? [])
      .map((item) => item.webkitGetAsEntry?.() ?? null)
      .filter((entry): entry is FileSystemEntry => entry !== null);
    if (entries.length === 0) {
      void send(fromList(dropped.files));
      return;
    }
    void filesOf(entries)
      .then(send)
      .catch((error: unknown) => setStep(failure(error)));
  }

  return {
    step,
    isBusy: step.kind === "uploading" || step.kind === "reading" || step.kind === "applying",
    send,
    drop,
    apply,
    reset: () => begin()({ kind: "idle" }),
  };
}

/** The files a file picker gave, each with its place in the folder chosen (the browser keeps it beside the file). */
export function fromList(list: FileList | null): Picked[] {
  return Array.from(list ?? []).map((file) => ({ file, path: file.webkitRelativePath || file.name }));
}

/** Every file in the dropped entries, the folders' files with their places in them. */
async function filesOf(entries: FileSystemEntry[]): Promise<Picked[]> {
  const found: Picked[] = [];
  for (const entry of entries) {
    await collect(entry, found);
  }
  return found;
}

async function collect(entry: FileSystemEntry, found: Picked[]): Promise<void> {
  if (isFileEntry(entry)) {
    const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
    found.push({ file, path: entry.fullPath.replace(/^\//, "") });
    return;
  }
  if (!isFolderEntry(entry)) {
    return;
  }
  const reader = entry.createReader();
  // A folder's entries come a part at a time: read until a part is empty.
  for (;;) {
    const part = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (part.length === 0) {
      return;
    }
    for (const child of part) {
      await collect(child, found);
    }
  }
}

function isFileEntry(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

function isFolderEntry(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
}

/** The files sent one by one into one batch; null when the person left meanwhile (progress says so). */
async function uploadAll(
  chosen: Picked[],
  progress: (done: number) => boolean,
): Promise<{ batch: string; refused: Uploaded[] } | null> {
  let batch = "";
  const refused: Uploaded[] = [];
  for (const [i, { file, path }] of chosen.entries()) {
    const where = batch ? `/api/uploads?batch=${encodeURIComponent(batch)}` : "/api/uploads";
    const result = await api.send<Uploaded>(where, file, {
      "Content-Type": "application/octet-stream",
      "X-Filename": encodeURIComponent(path),
    });
    batch = result.batch;
    if (result.status === "reddedildi") {
      refused.push(result);
    }
    if (!progress(i + 1)) {
      return null;
    }
  }
  return { batch, refused };
}
