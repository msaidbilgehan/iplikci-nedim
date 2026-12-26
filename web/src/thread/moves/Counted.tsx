// What a movement counts as and why, and changing it: this place from now on, or this movement alone. What was done is
// said with a way to take it back.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useCorrection } from "../../api/queries";
import type { TransactionDetail } from "../../api/types";
import { shortName } from "../lib/names";
import { NoRule, useLearn, useRuleUndo } from "../lib/useRuleEdit";
import { Categories } from "../parts/Categories";
import { Sub } from "../parts/Heading";
import { Menu } from "../parts/Menu";
import { say } from "../parts/message";

type Translate = ReturnType<typeof useTranslation<"moves">>["t"];

/** The words a rule looks for, as one would say them; none for a pattern written for the program ("re:…"). */
const wordsOf = (rule: string): string => (rule.startsWith("re:") ? "" : rule);

/** Why it counts so, in a sentence. */
function whyOf({ row, why, annotation, parts }: TransactionDetail, t: Translate): string {
  if (parts.length > 0) {
    return t("row.why.split");
  }
  if (annotation?.category) {
    return t("row.why.user");
  }
  if (row.kind === "card_payment" || row.kind === "card_payment_no_statement") {
    return t("row.why.card");
  }
  if (row.kind === "investment") {
    return t("row.why.aside");
  }
  const rule = wordsOf(why.rule);
  switch (why.category) {
    case "rule":
    case "weak_rule":
    case "transfer_rule":
      return rule
        ? t(`row.why.${why.category}`, { rule })
        : t(why.layer === "own" ? "row.why.ruleOwn" : "row.why.ruleNone");
    default:
      return t(`row.why.${why.category}`);
  }
}

export function Counted({ found }: { found: TransactionDetail }) {
  const { t } = useTranslation("moves");
  const { row, annotation, correctable, parts } = found;
  const category = annotation?.category || row.category;
  if (!correctable) {
    return (
      <section>
        <Sub>{t("row.counted")}</Sub>
        <p>{t("row.notCounted")}</p>
      </section>
    );
  }
  return (
    <section>
      <Sub>{t("row.counted")}</Sub>
      <p className="counted">
        {parts.length === 0 ? <b>{category}</b> : null}
        {parts.length === 0 ? <Change found={found} category={category} /> : null}
      </p>
      <p className="small">{whyOf(found, t)}</p>
    </section>
  );
}

function Change({ found, category }: { found: TransactionDetail; category: string }) {
  const { t } = useTranslation("moves");
  const { row, annotation } = found;
  const own = annotation?.category ?? "";
  const place = row.merchant;
  const [isOnce, setOnce] = useState(false);
  const correction = useCorrection(row.fingerprint);
  const learn = useLearn();
  const write = useRuleUndo();
  const fail = (error: unknown): void =>
    say(
      error instanceof NoRule
        ? t("row.noRule")
        : t("row.failed", { error: error instanceof Error ? error.message : String(error) }),
    );
  const once = (chosen: string, said: string): void => {
    void correction
      .mutateAsync({ category: chosen })
      .then(() => say(said, () => void correction.mutateAsync({ category: own }).catch(fail)))
      .catch(fail);
  };
  const always = (chosen: string): void => {
    void learn
      .mutateAsync({ merchant: place, category: chosen })
      .then(async ({ before }) => {
        if (own) {
          await correction.mutateAsync({ category: "" }); // the row's own word would stand above the rule
        }
        say(t("row.doneAlways", { place: shortName(place), category: chosen }), () => {
          void Promise.all([write.mutateAsync(before), own ? correction.mutateAsync({ category: own }) : null]).catch(
            fail,
          );
        });
      })
      .catch(fail);
  };
  const name = shortName(place || row.title);
  const ask = t("row.ask", { place: name });
  return (
    <Menu label={ask} text={t("row.change")} className="link" wide>
      {(close) => (
        <>
          <p>
            <b>{ask}</b>
          </p>
          <Categories
            label={ask}
            value={category}
            isBusy={correction.isPending || learn.isPending}
            onPick={(chosen) => {
              close();
              if (isOnce || !place) {
                once(chosen, t("row.doneOnce", { category: chosen }));
              } else {
                always(chosen);
              }
            }}
          />
          {place ? (
            <label className="tick">
              <input type="checkbox" checked={isOnce} onChange={(event) => setOnce(event.target.checked)} />
              {t("row.once")}
            </label>
          ) : (
            <p className="small">{t("row.once")}.</p>
          )}
          {own ? (
            <button type="button" className="link" data-done onClick={() => once("", t("row.doneBack"))}>
              {t("row.backToRules")}
            </button>
          ) : null}
        </>
      )}
    </Menu>
  );
}
