// The first day: no document yet. One thing to do, and what happens after it; no tour and no nine steps. A single
// golden strand runs from the button into the line of Nedim's chin (on a phone, of his crown) and draws him.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";

import { hasChosenLook, saveLook } from "../../lib/preferences";
import { addDocument } from "../frame/AddSheet";
import { Icon, type IconName } from "../parts/Icon";

const TALL = 110;
const WIDE = 760; // the room a large face and its strand want
const LOOP = 60; // from a large loop's middle to the words before it
const BEFORE = 150; // and to the middle of the large face after it
const MIDDLE = 0.468; // where the drawing's chin is lowest and its crown highest, along its width
const MAIL = "/ayarlar?acik=eposta";
const STEPS: ReadonlyArray<readonly [icon: IconName, key: "reads" | "draws" | "tells"]> = [
  ["file", "reads"],
  ["today", "draws"],
  ["bell", "tells"],
];

export function Start() {
  const { t } = useTranslation("today");
  // Whoever begins here has no older interface to be told about (frame/Strips).
  useEffect(() => {
    if (!hasChosenLook()) {
      saveLook("thread");
    }
  }, []);
  return (
    <>
      <div className="field start">
        <div className="start-say">
          <h1>{t("start.title")}</h1>
          <p>{t("start.text")}</p>
          <div className="start-hand">
            <button type="button" className="button main on-field" onClick={addDocument}>
              {t("start.add")}
            </button>
            <FirstStrand />
          </div>
          <Link className="on-field-link" to={MAIL}>
            {t("start.mail")}
          </Link>
        </div>
      </div>
      <div className="paper">
        <section aria-labelledby="sonra">
          <h2 id="sonra">{t("start.then")}</h2>
          <ol className="steps">
            {STEPS.map(([icon, key]) => (
              <li key={key}>
                <Icon name={icon} />
                <span>
                  <Trans t={t} i18nKey={`start.${key}`} components={{ b: <b /> }} />
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function FirstStrand() {
  // How far it is from the button to the window's edge, and to the end of the words above it.
  const [{ room, text }, setPlace] = useState({ room: 0, text: 0 });
  const mark = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const measure = (): void => {
      const from = mark.current?.parentElement?.getBoundingClientRect().right ?? 0;
      const words = mark.current?.closest(".start-say")?.querySelector("p")?.getBoundingClientRect().right ?? 0;
      setPlace({ room: document.documentElement.clientWidth - from, text: words - from });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const isWide = room > WIDE;
  const face = isWide ? { width: 200, height: 288 } : { width: 104, height: 150 };
  const end = room - (isWide ? 96 : 16) - face.width * (1 - MIDDLE);
  return (
    <>
      <svg ref={mark} width={Math.max(0, room)} height={TALL} aria-hidden="true">
        {room ? <path d={strandTo(end, room, text)} /> : null}
      </svg>
      {room ? (
        <span
          className={`face ${isWide ? "by-chin" : "by-crown"}`}
          aria-hidden="true"
          style={{ left: `calc(100% + ${Math.round(end - face.width * MIDDLE)}px)`, ...face }}
        />
      ) : null}
    </>
  );
}

/** The strand from the button to the face, with one loop on the way: a large one beside the words above it where there
 * is room for it, else a small one that fits under them. */
function strandTo(end: number, room: number, text: number): string {
  const y = TALL - 2;
  const beside = Math.max(room * 0.45, text + LOOP);
  const isBeside = room > WIDE && beside <= end - BEFORE;
  const big = isBeside ? 1 : 0.62;
  const at = isBeside ? beside : Math.min(room * 0.42, end - 84 * big);
  const p = (x: number, up: number): string => `${Math.round(at + x * big)} ${Math.round(y - up * big)}`;
  const loop =
    `H${Math.round(at - 60 * big)}C${p(20, 0)} ${p(52, 34)} ${p(40, 66)}` +
    `C${p(30, 92)} ${p(-22, 92)} ${p(-30, 62)}C${p(-38, 30)} ${p(4, 0)} ${p(84, 0)}`;
  return `M0 ${y}${at > 60 * big ? loop : ""}H${Math.round(end)}`;
}
