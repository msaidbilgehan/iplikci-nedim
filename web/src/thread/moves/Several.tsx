// Several movements changed at once: each line gets a box, and a bar at the bottom says what to do with those chosen.

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { useBulkCorrection, useTakeBack } from "../../api/queries";
import type { Row } from "../../api/types";
import { dayShort } from "../lib/days";
import { Categories } from "../parts/Categories";
import { Menu } from "../parts/Menu";
import { reasonOf, say } from "../parts/message";
import { nameOf } from "./names";

export interface Picking {
  chosen: ReadonlySet<string>; // by fingerprint
  onPick: (fingerprints: readonly string[], isOn: boolean) => void;
}

/** A row a correction can go on: one the statements leave out carries none. */
export const canPick = (row: Row): boolean => row.counted;

export function Pick({ row, picking }: { row: Row; picking: Picking }) {
  const { t } = useTranslation("moves");
  return (
    <label className="pick">
      <input
        type="checkbox"
        aria-label={t("several.pick", { name: nameOf(row, t), day: dayShort(row.day) })}
        checked={picking.chosen.has(row.fingerprint)}
        disabled={!canPick(row)}
        onChange={(event) => picking.onPick([row.fingerprint], event.target.checked)}
      />
    </label>
  );
}

interface SeveralProps {
  rows: readonly Row[];
  picking: Picking;
  onEnd: () => void;
}

export function Several({ rows, picking, onEnd }: SeveralProps) {
  const { t } = useTranslation("moves");
  const change = useBulkCorrection();
  const takeBack = useTakeBack();
  const [tag, setTag] = useState("");
  const fingerprints = [...picking.chosen];
  const count = fingerprints.length;
  const run = (what: { category?: string; tags?: string[] }, said: (count: number) => string): void => {
    void change
      .mutateAsync({ fingerprints, ...what })
      .then((done) => {
        const skipped = done.skipped.length > 0 ? ` ${t("several.skipped", { count: done.skipped.length })}` : "";
        // Each as it was: a kind the user had given one of them is theirs again.
        say(said(done.changed) + skipped, done.changed > 0 ? () => takeBack.mutateAsync(done.was) : undefined);
        onEnd();
      })
      .catch((error: unknown) => say(t("several.failed", { error: reasonOf(error) })));
  };
  const addTag = (event: FormEvent): void => {
    event.preventDefault();
    const name = tag.trim();
    if (name) {
      run({ tags: [name] }, (changed) => t("several.tagged", { count: changed, tag: name }));
    }
  };
  const pickable = rows.filter(canPick).map((row) => row.fingerprint);
  return (
    <section className="several" aria-label={t("several.label")}>
      <p role="status">{count > 0 ? t("several.count", { count }) : t("several.none")}</p>
      <div className="buttons">
        {count > 0 ? (
          <>
            <Menu label={t("several.category")} text={t("several.category")} className="button main" wide>
              <Categories
                label={t("several.category")}
                isBusy={change.isPending}
                onPick={(category) => run({ category }, (changed) => t("several.done", { count: changed, category }))}
              />
            </Menu>
            <Menu label={t("several.tag")} text={t("several.tag")} className="button" wide>
              <form className="form" onSubmit={addTag}>
                <label>
                  {t("several.tagName")}
                  <input autoFocus value={tag} maxLength={40} onChange={(event) => setTag(event.target.value)} />
                </label>
                <button type="submit" className="button main" disabled={!tag.trim() || change.isPending}>
                  {t("several.tagAdd")}
                </button>
              </form>
            </Menu>
          </>
        ) : (
          <button type="button" className="button" onClick={() => picking.onPick(pickable, true)}>
            {t("several.all")}
          </button>
        )}
        <button type="button" className="button" onClick={onEnd}>
          {t("several.cancel")}
        </button>
      </div>
    </section>
  );
}
