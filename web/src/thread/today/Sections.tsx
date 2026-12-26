// Under the thread: what is paid next, what happened last, and how this month goes beside the usual one.

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useDashboard, useMonthEnd, useTransactions } from "../../api/queries";
import type { HandMove, InHand, Pace } from "../../api/types";
import { hrefOf } from "../../lib/links";
import { dayShort, edge, inMonth, monthName, nearBeside, onDay } from "../lib/days";
import { withEnding } from "../lib/endings";
import { sum, tl, whole } from "../lib/money";
import { accountName } from "../lib/names";
import { Amount, Tally } from "../parts/Amount";
import { useMedia } from "../parts/hooks";
import { Line } from "../parts/Line";
import { Waiting } from "../parts/Waiting";

const LATEST = 6;
// Money that only moves between the user's own accounts and cards is no news here.
const TOLD = [
  "purchase",
  "refund",
  "interest_fee",
  "p2p_transfer",
  "loan_principal",
  "cash_advance",
  "investment",
  "income",
] as const;
const LATEST_QUERY = new URLSearchParams([
  ["limit", String(LATEST)],
  ...TOLD.map((kind): [string, string] => ["kind", kind]),
]).toString();
const NEAR_USUAL = 0.04; // a month within this share of the usual one is as always
const LEAST_GROWN = 50_000; // 500 TL: a category that grew by less is no news
const CALENDAR = "/takvim";
const MOVES = "/islemler";

/** What is expected until the next income, or for thirty days: each on its day. */
export function Ahead({ hand }: { hand: InHand }) {
  const { t } = useTranslation("today");
  const coming = hand.moves.filter((move) => move.expected && move.day >= hand.today && move.direction === "out");
  const before = coming.filter((move) => move.day <= hand.last);
  const span = hand.income ? "untilIncome" : "days";
  const total = whole(sum(before.map((move) => move.amount)));
  const shown: readonly HandMove[] = hand.income ? [...before, hand.income] : before;
  return (
    <section aria-labelledby="sirada">
      <h2 id="sirada">
        {before.length > 0
          ? t(`ahead.${span}`, { count: before.length, amount: total })
          : t(hand.on_cards.count > 0 ? `ahead.${span}Cards` : `ahead.${span}_zero`)}
      </h2>
      {shown.length > 0 ? (
        <ol className="rows">
          {shown.map((move) => (
            <Line
              key={`${move.day}${move.title}${move.amount.minor}`}
              to={move.link ? hrefOf(move.link) : null}
              when={dayShort(move.day)}
              name={move.title}
              sub={subOf(move, hand.today, t)}
              hint={hintOf(move, hand.today, t)}
              amount={move.amount}
              incoming={move.direction === "in"}
              tone={move.kind === "saving" ? "gold" : "guess"}
            />
          ))}
        </ol>
      ) : hand.on_cards.count === 0 ? (
        <p className="calm">{t("ahead.none")}</p>
      ) : null}
      {hand.on_cards.count > 0 ? (
        <p className="calm">{t("ahead.onCards", { count: hand.on_cards.count, amount: whole(hand.on_cards.amount) })}</p>
      ) : null}
      <p className="after">
        <Link to={CALENDAR}>{t("ahead.all")}</Link>
      </p>
    </section>
  );
}

/** Under an expected payment what its line alone would mislead about: the day it was due on, what is asked in all. */
function subOf(move: HandMove, today: string, t: Translate): string | undefined {
  const said = [
    move.late ? t("ahead.late", { day: onDay(move.late, today) }) : "",
    move.whole ? t("ahead.whole", { amount: whole(move.whole) }) : "",
  ].filter(Boolean);
  return said.length > 0 ? said.join(", ") : undefined;
}

/** Beside it, where there is room: the least to be paid, or how near it is. */
const hintOf = (move: HandMove, today: string, t: Translate): string =>
  move.minimum ? t("ahead.least", { amount: whole(move.minimum) }) : move.late ? "" : nearBeside(move.day, today);

export function Latest({ today }: { today: string }) {
  const { t } = useTranslation("today");
  const latest = useTransactions(LATEST_QUERY);
  const rows = latest.data?.rows ?? [];
  return (
    <section className="latest" aria-labelledby="son">
      <h2 id="son">{t("latest.title")}</h2>
      {latest.data ? (
        rows.length > 0 ? (
          <ol className="rows">
            {rows.map((row) => (
              <Line
                key={row.fingerprint}
                to={`${MOVES}?satir=${encodeURIComponent(row.fingerprint)}`}
                when={edge(row.day, today)}
                name={row.title}
                hint={accountName(row.account.label)}
                amount={row.amount}
                incoming={row.direction === "in"}
                tone={row.kind === "investment" ? "gold" : ""}
              />
            ))}
          </ol>
        ) : (
          <p className="calm">{t("latest.none")}</p>
        )
      ) : (
        <Waiting query={latest} />
      )}
      <p className="after">
        <Link to={MOVES}>{t("latest.all")}</Link>
      </p>
    </section>
  );
}

/** The month so far beside the same days of the usual one: a sentence, both amounts as strands, and what grew most. */
export function ThisMonth() {
  const { t } = useTranslation("today");
  const dashboard = useDashboard();
  const pace = dashboard.data?.month.pace;
  const today = dashboard.data?.today;
  if (!pace || !today) {
    return (
      <section>
        <Waiting query={dashboard} lines={3} />
      </section>
    );
  }
  return (
    <section aria-labelledby="buay">
      <h2 id="buay">{saidOf(pace, today, t)}</h2>
      {pace.comparable && pace.by_day ? (
        <Beside pace={pace} />
      ) : (
        <p>{pace.by_day ? t("month.tooEarly") : t("month.tooFew")}</p>
      )}
      <p className="after">
        <Link to={`/ay-sonu/${pace.month}`}>
          {t("month.whole", { month: withEnding(monthName(pace.month, today), "in") })}
        </Link>
      </p>
    </section>
  );
}

type Translate = ReturnType<typeof useTranslation<"today">>["t"];

function saidOf(pace: Pace, today: string, t: Translate): string {
  const month = inMonth(pace.month, today);
  if (pace.spent.minor === 0) {
    return t("month.none", { month: monthName(pace.month, today) });
  }
  if (!pace.comparable || !pace.by_day) {
    return t("month.early", { month, amount: whole(pace.spent) });
  }
  const over = pace.spent.minor - pace.by_day.minor;
  if (Math.abs(over) < pace.by_day.minor * NEAR_USUAL) {
    return t("month.same", { month });
  }
  return t(over > 0 ? "month.more" : "month.less", { month, amount: whole(tl(Math.abs(over))) });
}

function Beside({ pace }: { pace: Pace }) {
  const { t } = useTranslation("today");
  const room = useMedia("(min-width: 37.5em)") ? 270 : 210;
  const detail = useMonthEnd(pace.month).data;
  const grown = (detail?.lines ?? [])
    .map((line) => ({ name: line.name, by: line.amount.minor - (line.usual?.minor ?? line.amount.minor) }))
    .sort((a, b) => b.by - a.by)[0];
  const unit = Math.max(pace.spent.minor, pace.by_day?.minor ?? 0) > 9_000_000 ? 250_000 : 100_000;
  return (
    <>
      <dl className="pair">
        <div>
          <dt>{t("month.far")}</dt>
          <dd>
            <Tally minor={pace.spent.minor} room={room} unit={unit} />
            <Amount value={pace.spent} round />
          </dd>
        </div>
        {pace.by_day ? (
          <div>
            <dt>{t("month.usual")}</dt>
            <dd>
              <Tally minor={pace.by_day.minor} room={room} unit={unit} />
              <Amount value={pace.by_day} round />
            </dd>
          </div>
        ) : null}
      </dl>
      {grown && grown.by >= LEAST_GROWN ? (
        <p>{t("month.grown", { category: grown.name, amount: whole(tl(grown.by)) })}</p>
      ) : null}
    </>
  );
}
