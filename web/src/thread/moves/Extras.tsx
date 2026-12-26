// What is asked of a movement now and then, folded: the bank's own words, its tags, how necessary it was, and splitting
// it into parts of their own kinds.

import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useCategoryRules, useCorrection, useLabels } from "../../api/queries";
import type { Correction, Necessity, TransactionDetail } from "../../api/types";
import { SplitEditor } from "../../components/transactions/SplitEditor";
import { formatRate } from "../../lib/format";
import { labelOf } from "../../lib/labels";
import { hrefOf } from "../../lib/links";
import { dayName } from "../lib/days";
import { accountName } from "../lib/names";
import { Fold } from "../parts/Fold";
import { reasonOf, say } from "../parts/message";

const NEEDS: readonly Necessity[] = ["required", "optional", "unnecessary", "unknown"];

interface ExtrasProps {
  found: TransactionDetail;
  fingerprint: string;
}

export function Extras({ found, fingerprint }: ExtrasProps) {
  const { t } = useTranslation("moves");
  return (
    <Fold said={t("row.more")}>
      <Facts found={found} />
      {found.correctable ? <Corrections found={found} fingerprint={fingerprint} /> : null}
    </Fold>
  );
}

function Facts({ found }: { found: TransactionDetail }) {
  const { t } = useTranslation("moves");
  const labels = useLabels().data ?? {};
  const { row, why, bill } = found;
  const billAt = bill ? hrefOf({ screen: "invoice", id: bill.key, query: {} }) : null;
  return (
    <dl className="facts">
      <dt>{t("row.facts.description")}</dt>
      <dd>{row.description}</dd>
      <dt>{t("row.facts.kind")}</dt>
      <dd>{labelOf(labels, "TransactionKind", row.kind)}</dd>
      <dt>{t("row.facts.account")}</dt>
      <dd>{accountName(row.account.label)}</dd>
      {why.rate ? (
        <>
          <dt>{t("row.facts.rate")}</dt>
          <dd>{t("row.rateText", { rate: formatRate(why.rate) })}</dd>
        </>
      ) : null}
      {bill && billAt ? (
        <>
          <dt>{t("row.facts.bill")}</dt>
          <dd>
            <Link to={billAt}>{t("row.billText", { seller: bill.seller, day: dayName(bill.issued) })}</Link>
          </dd>
        </>
      ) : null}
      <dt>{t("row.facts.fingerprint")}</dt>
      <dd className="code">{row.fingerprint}</dd>
    </dl>
  );
}

/** Tags, necessity and parts: each saved as it is given, with a way back. */
function Corrections({ found, fingerprint }: ExtrasProps) {
  const { t } = useTranslation("moves");
  const labels = useLabels().data ?? {};
  const categories = useCategoryRules().data?.categories ?? [];
  const correction = useCorrection(fingerprint);
  const [isSplitting, setSplitting] = useState(false);
  const { row, annotation, parts, splittable, split_dropped: isDropped } = found;
  const kept = annotation?.tags ?? [];
  const [draft, setDraft] = useState<string | null>(null); // what is being written; the kept ones otherwise
  const text = draft ?? kept.join(", ");
  const need = annotation?.necessity ?? "";
  const fail = (error: unknown): void => say(t("row.failed", { error: reasonOf(error) }));
  const save = (change: Correction, back: Correction, said: string): void => {
    void correction
      .mutateAsync(change)
      .then(() => {
        if (change.tags) {
          setDraft(null); // written now; while anything else is saved, what is being typed stays
        }
        say(said, () => correction.mutateAsync(back));
      })
      .catch(fail);
  };
  const saveTags = (event: FormEvent): void => {
    event.preventDefault();
    const tags = [...new Set(text.split(",").map((tag) => tag.trim()).filter(Boolean))];
    save({ tags }, { tags: kept }, t("row.tagsSaved"));
  };
  return (
    <>
      <form className="form inline" onSubmit={saveTags}>
        <label>
          {t("row.tagsLabel")}
          <input value={text} maxLength={200} onChange={(event) => setDraft(event.target.value)} />
        </label>
        <button
          type="submit"
          className="button"
          aria-label={`${t("row.save")}: ${t("row.tags")}`}
          disabled={correction.isPending || text.trim() === kept.join(", ")}
        >
          {t("row.save")}
        </button>
      </form>
      {row.necessity !== null && parts.length === 0 ? (
        <div className="form">
          <label>
            {t("row.need")}
            <select
              value={need}
              disabled={correction.isPending}
              onChange={(event) =>
                save({ necessity: event.target.value as Necessity | "" }, { necessity: need }, t("row.needSaved"))
              }
            >
              <option value="">{`${t("row.needRule")}: ${labelOf(labels, "Necessity", row.necessity)}`}</option>
              {NEEDS.map((code) => (
                <option key={code} value={code}>
                  {labelOf(labels, "Necessity", code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {isDropped ? (
        <div className="gap">
          <p>{t("row.splitDropped")}</p>
          <button type="button" className="link" onClick={() => void correction.mutateAsync({ parts: [] }).catch(fail)}>
            {t("row.splitGone")}
          </button>
        </div>
      ) : null}
      {parts.length > 0 || isSplitting ? (
        <SplitEditor
          fingerprint={fingerprint}
          row={row}
          parts={parts}
          categories={categories}
          labels={labels}
          {...(parts.length > 0 ? {} : { onCancel: () => setSplitting(false) })}
        />
      ) : splittable ? (
        <div>
          <button type="button" className="button" onClick={() => setSplitting(true)}>
            {t("row.split")}
          </button>
          <p className="small">{t("row.splitText")}</p>
        </div>
      ) : null}
    </>
  );
}
