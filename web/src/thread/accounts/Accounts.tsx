// Hesaplar: how much is where. A sentence with what is the user's once the debts are out, the accounts as bundles of
// strands, and the list by side — for every day, put aside, cards and loans. What is chosen (/hesaplar/:id) opens beside
// the list; on a phone it is a page. The way of the money between the accounts is the same address's ?bolum=akis.

import { useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, Navigate, useParams, useSearchParams } from "react-router";

import { useAccounts, useLabels, useNow } from "../../api/queries";
import type { AccountItem, Accounts as Found, NowCard } from "../../api/types";
import { FlowsSection } from "../../components/accounts/Flows";
import { ROW } from "../../components/transactions/query";
import { PageHeader } from "../../components/ui/PageHeader";
import { addDocument } from "../frame/AddSheet";
import { Kept } from "../frame/Kept";
import { bareName } from "../lib/names";
import { type Bundle, Fringe } from "../parts/Fringe";
import { useShown, useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { PLACES, SETTINGS } from "../places";
import { accountAt } from "./address";
import { Beside } from "./Beside";
import { List } from "./List";
import { One } from "./One";
import { Say } from "./Say";
import { isMoneyTold, type SideOf, sidesOf } from "./sides";
import { useTogether } from "./Together";

const TALL = 132;
const LOW = 72;
const FLOWS = "akis";
const HERE = PLACES.find((place) => place.key === "accounts") ?? SETTINGS;

export default function Accounts() {
  const { t } = useTranslation("balances");
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const isWide = useWide();
  const accounts = useAccounts();
  const row = params.get(ROW);
  if (row) {
    const query = new URLSearchParams({ ...(id ? { account: id } : {}), [ROW]: row });
    return <Navigate replace to={`/islemler?${query.toString()}`} />; // a row the older page had open
  }
  if (params.get("bolum") === FLOWS || params.has("from") || params.has("to")) {
    return <FlowsPage />;
  }
  if (id && !isWide) {
    return (
      <div className="paper">
        <p className="back">
          <Link to="/hesaplar">
            <Icon name="left" />
            {t("one.back")}
          </Link>
        </p>
        {accounts.data ? <One id={id} today={accounts.data.today} /> : <Waiting query={accounts} />}
      </div>
    );
  }
  const found = accounts.data;
  return (
    <>
      <Title>{t("title")}</Title>
      {found ? (
        <Where found={found} chosen={id} />
      ) : (
        <div className="field accounts">
          <Waiting query={accounts} />
        </div>
      )}
    </>
  );
}

/** Where the money went between the accounts, as the older interface draws it. */
function FlowsPage() {
  const { t } = useTranslation("balances");
  const labels = useLabels().data ?? {};
  return (
    <Kept place={HERE}>
      <PageHeader title={t("flows.title")} />
      <FlowsSection labels={labels} />
    </Kept>
  );
}

const cardsOf = (cards: readonly NowCard[]): ReadonlyMap<string, NowCard> =>
  new Map(cards.map((card) => [card.account.id, card]));

function Where({ found, chosen }: { found: Found; chosen: string }) {
  const { t } = useTranslation("balances");
  const isWide = useWide();
  const now = useNow().data;
  const cards = useMemo(() => cardsOf(now?.cards ?? []), [now]);
  const sides = useMemo(() => sidesOf(found), [found]);
  const together = useTogether(found);
  useShown(chosen, true);
  if (sides.length === 0 && found.closed.length === 0) {
    return <Nothing />;
  }
  const hasDebt = sides.some((side) => side.sum.owes > 0);
  const hasGold = sides.some((side) => side.side === "aside" && side.sum.has > 0);
  const bundles = isWide ? bundlesOf(sides, chosen) : bySide(sides, t);
  return (
    <>
      <div className="field accounts">
        <Say found={found} hasDebt={hasDebt} isKnown={isMoneyTold(found)} />
        {bundles.some((bundle) => bundle.amount > 0) ? (
          <Fringe bundles={bundles} tall={isWide ? TALL : LOW}>
            {(unit, isWhole) => (
              <>
                {t("picture.unit", { unit })}{" "}
                {hasGold ? (
                  <Trans
                    t={t}
                    i18nKey={hasDebt ? "picture.tones" : "picture.gold"}
                    components={{ gold: <i className="gold" />, guess: <i className="guess" /> }}
                  />
                ) : null}{" "}
                {isWhole ? "" : t("picture.rest")}
              </>
            )}
          </Fringe>
        ) : null}
      </div>
      <div className={chosen ? "paper list-and-detail open" : "paper list-and-detail"}>
        <List
          found={found}
          sides={sides}
          cards={cards}
          chosen={chosen}
          picking={together.picking}
          onTogether={together.start}
        />
        {isWide ? (
          <aside className="detail" aria-label={chosen ? undefined : t("beside.label")}>
            {chosen ? (
              <One key={chosen} id={chosen} today={found.today} />
            ) : (
              <Beside cards={now?.cards ?? null} today={found.today} />
            )}
          </aside>
        ) : null}
      </div>
      {together.bar}
    </>
  );
}

const toneOf = (side: SideOf["side"], value: number): Bundle["tone"] =>
  value < 0 ? "owed" : side === "aside" ? "stay" : "pass";

/** A bundle for every account with something on it, by side. */
function bundlesOf(sides: readonly SideOf[], chosen: string): Bundle[] {
  return sides.flatMap(({ side, items }) =>
    items
      .filter((item): item is AccountItem & { value: { minor: number } } => (item.value?.minor ?? 0) !== 0)
      .map((item, i) => ({
        key: item.account.id,
        name: item.alias || bareName(item.account.label),
        amount: Math.abs(item.value.minor),
        tone: toneOf(side, item.value.minor),
        to: accountAt(item.account.id),
        isOn: item.account.id === chosen,
        isFirst: i === 0,
      })),
  );
}

type Translate = ReturnType<typeof useTranslation<"balances">>["t"];

/** On a phone a bundle for every side. */
function bySide(sides: readonly SideOf[], t: Translate): Bundle[] {
  return sides.flatMap(({ side, sum }) => [
    ...(sum.has > 0
      ? [{ key: side, name: t(side === "credit" ? "side.credited" : `side.${side}`), amount: sum.has, tone: toneOf(side, 1) }]
      : []),
    ...(sum.owes > 0 ? [{ key: `${side}-`, name: t("side.credit"), amount: sum.owes, tone: "owed" as const }] : []),
  ]);
}

function Nothing() {
  const { t } = useTranslation("balances");
  return (
    <>
      <div className="field plain-head">
        <div className="say">
          <h1>{t("say.empty")}</h1>
        </div>
      </div>
      <div className="paper">
        <div className="nothing">
          <p>{t("nothing.text")}</p>
          <button type="button" className="button main" onClick={addDocument}>
            {t("nothing.add")}
          </button>
        </div>
      </div>
    </>
  );
}
