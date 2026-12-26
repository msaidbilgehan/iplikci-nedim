// Düzenli: what every month is bound to before it begins, falling from what usually comes; when each payment comes,
// what rose, and saying that one ended. What is chosen (?seri=) opens beside the list; on a phone it is a page.

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";

import { useAccounts, useMovesSummary, useSubscriptions } from "../../api/queries";
import type { Accounts, Subscriptions } from "../../api/types";
import { SERIES } from "../../components/subscriptions/series";
import { addDocument } from "../frame/AddSheet";
import { withEnding } from "../lib/endings";
import type { Fall } from "../lib/falls";
import { gathered } from "../lib/falls";
import { tl, whole } from "../lib/money";
import { unitFor } from "../lib/strands";
import { FallRow, Falls } from "../parts/Falls";
import { Hang, HANG_MOST } from "../parts/Hang";
import { useShown, useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { List } from "./List";
import { One } from "./One";
import { Risen } from "./Risen";
import { type Bound, boundOf, fallsOf, monthOfBound, reachOf, sumOf } from "./series";

const NAMED = 8; // the payments named beside the thread; the rest falls together
const LEAST = 0.2; // of a strand: a payment too small to draw is still named, there is room for it
const INCOME = "kind=income";

export default function Regular() {
  const { t } = useTranslation("regular");
  const [params] = useSearchParams();
  const isWide = useWide();
  const chosen = params.get(SERIES) ?? "";
  const found = useSubscriptions();
  const accounts = useAccounts().data;
  const today = accounts?.today ?? found.data?.as_of ?? "";
  if (chosen && !isWide) {
    return (
      <div className="paper">
        <p className="back">
          <Link to="/abonelikler">
            <Icon name="left" />
            {t("one.back")}
          </Link>
        </p>
        {found.data ? <One id={chosen} found={found.data} today={today} /> : <Waiting query={found} />}
      </div>
    );
  }
  return (
    <>
      <Title>{t("title")}</Title>
      {found.data ? (
        <Page found={found.data} accounts={accounts} chosen={chosen} today={today} />
      ) : (
        <div className="field plain-head">
          <Waiting query={found} />
        </div>
      )}
    </>
  );
}

interface PageProps {
  found: Subscriptions;
  accounts: Accounts | undefined;
  chosen: string;
  today: string;
}

function Page({ found, accounts, chosen, today }: PageProps) {
  const { t } = useTranslation("regular");
  const isWide = useWide();
  const bound = useMemo(() => boundOf(found), [found]);
  const reach = useMemo(() => reachOf(accounts), [accounts]);
  const summary = useMovesSummary(INCOME);
  useShown(chosen, true);
  const usual = summary.data?.main === "came" ? (summary.data.usual?.amount.minor ?? 0) : 0;
  const isEmpty = Object.values(bound).every((list) => list.length === 0) && found.income_candidates.length === 0;
  if (isEmpty) {
    return <Empty />;
  }
  return (
    <>
      <div className="field regular">
        <Picture bound={bound} income={usual || sumOf(bound.income)} />
      </div>
      <div className={chosen ? "paper list-and-detail open" : "paper list-and-detail"}>
        <List bound={bound} found={found} reach={reach} chosen={chosen} today={today} />
        {isWide ? (
          <aside className="detail" aria-label={chosen ? undefined : t("risen.label")}>
            {chosen ? (
              <One key={chosen} id={chosen} found={found} today={today} />
            ) : (
              <Risen bound={bound} today={today} />
            )}
          </aside>
        ) : null}
      </div>
    </>
  );
}

function Empty() {
  const { t } = useTranslation("regular");
  return (
    <>
      <div className="field plain-head">
        <div className="say">
          <h1>{t("say.empty")}</h1>
        </div>
      </div>
      <div className="paper">
        <div className="nothing">
          <p>{t("say.emptyText")}</p>
          <button type="button" className="button main" onClick={addDocument}>
            {t("say.add")}
          </button>
        </div>
      </div>
    </>
  );
}

/** What is bound, taken off what usually comes: what goes on to the right is nobody's yet. */
function Picture({ bound, income }: { bound: Bound; income: number }) {
  const { t } = useTranslation("regular");
  const isWide = useWide();
  const total = monthOfBound(bound);
  const falls = useMemo(
    () =>
      fallsOf(bound, {
        day: (date) => t("falls.day", { day: withEnding(date, "si") }),
        count: (count) => t("falls.count", { count }),
        installments: t("falls.installments"),
      }),
    [bound, t],
  );
  const rest = useMemo(
    () =>
      (others: readonly Fall[]): Fall => ({
        key: "rest",
        title: t("falls.rest", { count: others.length }),
        amount: others.reduce((sum, one) => sum + one.amount, 0),
      }),
    [t],
  );
  const say = <Say total={total} income={income} />;
  if (total === 0) {
    return <div className="plain-head">{say}</div>;
  }
  const start = Math.max(income, total);
  const free = start - total;
  const left =
    free > 0 ? (
      <>
        {t("falls.free")}
        <b>{whole(tl(free))}</b>
      </>
    ) : null;
  if (isWide) {
    const unit = unitFor(start);
    return (
      <Falls
        start={start}
        stay={0}
        falls={falls}
        rest={rest}
        most={NAMED}
        least={unit * LEAST}
        unit={unit}
        legend={t("falls.unit", { unit: whole(tl(unit)) })}
        begin={
          income > 0 ? (
            <>
              {t("falls.income")}
              <b>{whole(tl(income))}</b>
            </>
          ) : null
        }
        end={left}
      >
        {say}
      </Falls>
    );
  }
  const unit = unitFor(start, HANG_MOST);
  let balance = start;
  const rows = gathered(falls, NAMED, 0, rest).map((one) => {
    balance -= one.amount;
    return {
      key: one.key,
      amount: one.amount,
      after: balance,
      aside: one.aside ?? false,
      body: <FallRow fall={one} />,
    };
  });
  return (
    <Hang
      start={start}
      unit={unit}
      rows={rows}
      isKept={false}
      foot={left ? <p className="hang-left">{left}</p> : null}
      legend={t("falls.unit", { unit: whole(tl(unit)) })}
    >
      {say}
    </Hang>
  );
}

function Say({ total, income }: { total: number; income: number }) {
  const { t } = useTranslation("regular");
  if (total === 0) {
    return (
      <div className="say">
        <h1>{t("say.none")}</h1>
        <p>{t("say.noneText")}</p>
      </div>
    );
  }
  const text =
    income === 0
      ? t("say.noIncome")
      : total > income
        ? t("say.over", { amount: whole(tl(total - income)) })
        : t("say.share", {
            income: withEnding(whole(tl(income)), "in"),
            share: withEnding(`%${Math.round((total / income) * 100)}`, "si"),
          });
  return (
    <div className="say">
      <h1>{t("say.bound", { amount: withEnding(whole(tl(total)), "si") })}</h1>
      <p>{text}</p>
    </div>
  );
}
