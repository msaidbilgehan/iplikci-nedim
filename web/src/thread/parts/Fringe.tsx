// Strands hanging side by side in bundles, a bundle for every account: how much is where. What is put aside is golden,
// what is owed is dashed. What is not worth half a strand is not drawn; the list under the picture has it.

import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { tl, whole } from "../lib/money";
import { unitFor } from "../lib/strands";
import { useBox, useTypeface, wordWidth } from "./hooks";

export interface Bundle {
  key: string;
  name: string;
  amount: number; // in kuruş, above zero
  tone: "pass" | "stay" | "owed";
  to?: string; // where it opens; words alone without one
  isOn?: boolean;
  isFirst?: boolean; // of its side: a little apart from the one before
}

interface FringeProps {
  bundles: readonly Bundle[];
  tall: number;
  children: (unit: string, isWhole: boolean) => ReactNode; // the legend, given a strand's worth and whether all is drawn
}

/** The class each tone has in strands.css. */
const LOOKS: Readonly<Record<Bundle["tone"], string>> = { pass: "s-pass", stay: "s-stay", owed: "s-owed" };
const WORDS = 13; // the names' size in pixels
const NARROWEST = 120;
const LINES = 0.45; // a long name stands on two lines and a little

export function Fringe({ bundles, tall, children }: FringeProps) {
  const { t } = useTranslation("balances");
  const [ref, width] = useBox<HTMLUListElement>();
  const hasType = useTypeface();
  const { unit, pitch } = useMemo(() => {
    const total = bundles.reduce((sum, bundle) => sum + bundle.amount, 0);
    const words = hasType ? bundles.reduce((sum, bundle) => sum + wordWidth(bundle.name, WORDS, 400) * LINES, 0) : 0;
    const room = Math.max(NARROWEST, width - words - bundles.length * 20);
    const worth = unitFor(total, room / 2);
    return { unit: worth, pitch: total / worth < room / 3 ? 3 : 2 };
  }, [bundles, width, hasType]);
  const drawn = bundles.filter((bundle) => bundle.amount >= unit / 2);
  return (
    <>
      <ul ref={ref} className="fringe" aria-label={t("picture.label")}>
        {drawn.map((bundle) => {
          const count = Math.round(bundle.amount / unit);
          const words = (
            <>
              <svg width={count * pitch} height={tall} aria-hidden="true">
                <path
                  className={LOOKS[bundle.tone]}
                  d={Array.from({ length: count }, (_, i) => `M${i * pitch + 0.5} 0V${tall}`).join("")}
                />
              </svg>
              {bundle.name} <b>{whole(tl(bundle.amount))}</b>
            </>
          );
          return (
            <li
              key={bundle.key}
              className={bundle.isFirst ? "first" : undefined}
              style={{ minWidth: count * pitch }}
            >
              {bundle.to ? (
                <Link to={bundle.to} preventScrollReset aria-current={bundle.isOn ? "true" : undefined}>
                  {words}
                </Link>
              ) : (
                <span>{words}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="unit">{children(whole(tl(unit)), drawn.length === bundles.length)}</p>
    </>
  );
}
