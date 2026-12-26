// What a movement counts as and why, and changing it: this place from now on, or this movement alone. What was done is
// said with a way to take it back.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAskTransaction, useCorrection } from "../../api/queries";
import type { TransactionDetail } from "../../api/types";
import { shortName } from "../lib/names";
import { NoRule, useLearn, useRuleUndo } from "../lib/useRuleEdit";
import { Categories } from "../parts/Categories";
import { Sub } from "../parts/Heading";
import { Menu } from "../parts/Menu";
import { reasonOf, say } from "../parts/message";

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
  const takeBack = useRuleUndo();
  const ask = useAskTransaction();
  const fail = (error: unknown): void =>
    say(error instanceof NoRule ? t("row.noRule") : t("row.failed", { error: reasonOf(error) }));
  const setOwn = (chosen: string): Promise<unknown> => correction.mutateAsync({ category: chosen });
  const once = (chosen: string, said: string): void => {
    setOwn(chosen)
      .then(() => say(said, () => setOwn(own)))
      .catch(fail);
  };
  /** Teach the place, its own word gone; when the rules say so already, there is nothing to teach. */
  const teach = async (chosen: string): Promise<void> => {
    if (own && (await ask(row.fingerprint)).row.category === chosen) {
      say(t("row.doneBack"), () => setOwn(own));
      return;
    }
    const change = await learn.mutateAsync({ merchant: place, category: chosen });
    say(t("row.doneAlways", { place: shortName(place), category: chosen }), async () => {
      await takeBack.mutateAsync(change);
      if (own) {
        await setOwn(own);
      }
    });
  };
  const always = async (chosen: string): Promise<void> => {
    if (!own) {
      await teach(chosen).catch(fail);
      return;
    }
    try {
      await setOwn(""); // the row's own word stands above any rule, and would hide what this one moves
    } catch (error) {
      fail(error);
      return;
    }
    try {
      await teach(chosen);
    } catch (error) {
      await setOwn(own).then(
        () => fail(error),
        () => say(t("row.failedOwn", { category: own })),
      );
    }
  };
  const choose = (chosen: string): void => {
    if (isOnce || !place) {
      once(chosen, t("row.doneOnce", { category: chosen }));
    } else if (own || chosen !== category) {
      void always(chosen);
    }
  };
  const name = shortName(place || row.title);
  const asked = t("row.ask", { place: name });
  return (
    <Menu label={asked} text={t("row.change")} className="link" wide>
      {(close) => (
        <>
          <p>
            <b>{asked}</b>
          </p>
          <Categories
            label={asked}
            value={category}
            isBusy={correction.isPending || learn.isPending}
            onPick={(chosen) => {
              close();
              choose(chosen);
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
