// The documents as they came, the newest first: statements and lists, or receipts and the bank's messages, or what was
// not read; searched by their words. A link's other filters (an account, a bank, a way) stand as chips.

import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import { useAccounts, useDocuments, useLabels } from "../../api/queries";
import type { DocumentItem } from "../../api/types";
import { listQuery, NO_READER, onTab, tabOf } from "../../components/documents/query";
import { useTypedSearch } from "../../hooks/useTypedSearch";
import { localDay } from "../../lib/format";
import { labelOf } from "../../lib/labels";
import { edge, stretch } from "../lib/days";
import { accountName } from "../lib/names";
import { Icon, type IconName } from "../parts/Icon";
import { Line } from "../parts/Line";
import { say } from "../parts/message";
import { OneOf } from "../parts/OneOf";
import { Waiting } from "../parts/Waiting";
import { paperName } from "./names";

type Shown = "statements" | "messages" | "unread";
const KINDS: Readonly<Record<Exclude<Shown, "unread">, readonly string[]>> = {
  statements: ["card_statement", "account_statement", "invoice"],
  messages: ["receipt", "notice"],
};
const SHOWN: readonly Shown[] = ["statements", "messages", "unread"];
const CHIPS = ["account", "bank", "source"] as const;
type Way = "email" | "upload" | "inbox" | "import" | "telegram";
const WAYS: Readonly<Record<Way, IconName>> = {
  email: "mail",
  upload: "upload",
  inbox: "file",
  import: "file",
  telegram: "phone",
};
export const wayOf = (document: DocumentItem): Way | null =>
  (Object.keys(WAYS) as Way[]).find((way) => way === document.sources[0]) ?? null;

/** What the address shows: what was not read, receipts and messages, else statements and lists. */
function shownOf(params: URLSearchParams): Shown {
  if (tabOf(params) === "unread") {
    return "unread";
  }
  const kinds = params.getAll("kind").filter(Boolean);
  return kinds.length > 0 && kinds.every((kind) => KINDS.messages.includes(kind)) ? "messages" : "statements";
}

/** The address for one of the three, the search and the chips kept. */
function showing(params: URLSearchParams, shown: Shown): URLSearchParams {
  const next = onTab(params, shown === "unread" ? "unread" : "all");
  next.delete("kind");
  if (shown === "messages") {
    for (const kind of KINDS.messages) {
      next.append("kind", kind);
    }
  }
  return next;
}

/** The request: without a kind in the address the statements and lists, so that hundreds of messages do not hide them. */
function queryOf(params: URLSearchParams): string {
  const asked = new URLSearchParams(params);
  if (shownOf(params) === "statements" && params.getAll("kind").filter((kind) => kind && kind !== NO_READER).length === 0) {
    asked.delete("kind");
    for (const kind of KINDS.statements) {
      asked.append("kind", kind);
    }
  }
  return listQuery(asked);
}

export function Arrived({ today }: { today: string }) {
  const { t } = useTranslation("papers");
  const [params, setParams] = useSearchParams();
  const shown = shownOf(params);
  const list = useDocuments(queryOf(params));
  useSaid();
  const q = params.get("q") ?? "";
  const [text, setText] = useTypedSearch(q, (typed) => {
    const next = new URLSearchParams(params);
    if (typed.trim()) {
      next.set("q", typed.trim());
    } else {
      next.delete("q");
    }
    setParams(next, { replace: true });
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="list">
      <section aria-labelledby="gelenler" aria-busy={list.isPlaceholderData}>
        <div className="sum">
          <h2 id="gelenler">{t("list.title")}</h2>
          <OneOf<Shown>
            label={t("list.which")}
            value={shown}
            options={[
              ["statements", t("list.statements")],
              ["messages", t("list.messages")],
              ["unread", t("list.unread")],
            ]}
            onPick={(next) => setParams(showing(params, next))}
          />
        </div>
        <search>
          <label className="find on-paper">
            <span className="sr">{t("list.find")}</span>
            <Icon name="search" />
            <input
              type="search"
              value={text}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("list.placeholder")}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        </search>
        <Chips params={params} onChange={setParams} />
        {shown === "unread" && items.length > 0 ? <p className="small">{t("list.unreadText")}</p> : null}
        {list.data ? (
          items.length > 0 ? (
            <ol className="rows">
              {items.map((item) => (
                <Paper key={item.sha256} item={item} today={today} />
              ))}
            </ol>
          ) : q ? (
            <>
              <Nothing>{t("list.noneFound", { text: q, where: t(`list.where.${shown}`) })}</Nothing>
              <OtherTabs q={q} params={params} shown={shown} onShow={setParams} />
            </>
          ) : (
            <Nothing>{t(shown === "unread" ? "list.noneUnread" : "list.none")}</Nothing>
          )
        ) : (
          <Waiting query={list} lines={8} />
        )}
        {list.hasNextPage ? (
          <button
            type="button"
            className="button"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t("list.more")}
          </button>
        ) : null}
      </section>
    </div>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="calm" role="status">
    {children}
  </p>
);

interface OtherTabsProps {
  q: string;
  params: URLSearchParams;
  shown: Shown;
  onShow: (next: URLSearchParams) => void;
}

/** The search looks in one of the three at a time: how many the others have of it, each a press away. */
function OtherTabs({ q, params, shown, onShow }: OtherTabsProps) {
  const others = SHOWN.filter((one) => one !== shown);
  return (
    <div className="buttons">
      {others.map((one) => (
        <OtherTab key={one} q={q} params={showing(params, one)} shown={one} onShow={onShow} />
      ))}
    </div>
  );
}

function OtherTab({ q, params, shown, onShow }: OtherTabsProps) {
  const { t } = useTranslation("papers");
  const found = useDocuments(queryOf(params));
  const first = found.isPlaceholderData ? undefined : found.data?.pages[0]; // not the count of the search before
  const count = first?.items.length ?? 0;
  return count > 0 ? (
    <button type="button" className="button" onClick={() => onShow(params)}>
      {t(`list.${shown}`)}: {count}
      {first?.next ? "+" : ""}
      <span className="sr">, “{q}”</span>
    </button>
  ) : null;
}

/** What the page before said: a document that went to the Trash from its own page (Paper.tsx). */
function useSaid(): void {
  const { state, pathname, search } = useLocation();
  const navigate = useNavigate();
  const [said] = useState(() =>
    typeof state === "object" && state !== null && "said" in state && typeof state.said === "string" ? state.said : "",
  );
  useEffect(() => {
    if (said) {
      say(said);
      void navigate({ pathname, search }, { replace: true, state: null });
    }
    // Said once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Paper({ item, today }: { item: DocumentItem; today: string }) {
  const { t } = useTranslation("papers");
  const way = wayOf(item);
  const { period_start: start, period_end: end } = item;
  const days = start && end ? stretch(start, end, today) : end ? stretch(end, end, today) : "";
  const isRead = item.status === "processed";
  return (
    <Line
      to={`/belgeler/${item.sha256}`}
      when={edge(localDay(item.added_at), today)}
      name={paperName(item.name)}
      sub={[isRead ? days : item.reason, item.verified === false ? t("list.unverified") : ""].filter(Boolean).join(", ")}
      after={
        way ? (
          <span className="way">
            <Icon name={WAYS[way]} size={18} />
            <span>{t(`way.${way}`)}</span>
          </span>
        ) : null
      }
    />
  );
}

interface ChipsProps {
  params: URLSearchParams;
  onChange: (next: URLSearchParams) => void;
}

/** What a link narrowed the list to, each to be taken off. */
function Chips({ params, onChange }: ChipsProps) {
  const { t } = useTranslation("papers");
  const accounts = useAccounts().data;
  const labels = useLabels().data ?? {};
  const set = CHIPS.flatMap((name) => params.getAll(name).filter(Boolean).map((value) => ({ name, value })));
  if (set.length === 0) {
    return null;
  }
  const nameOf = (name: (typeof CHIPS)[number], value: string): string => {
    if (name === "source") {
      return labelOf(labels, "SourceKind", value);
    }
    const every = [...(accounts?.groups.flatMap((group) => group.accounts) ?? []), ...(accounts?.closed ?? [])];
    const found = name === "account" ? every.find((item) => item.account.id === value) : undefined;
    return found ? accountName(found.account.label) : value;
  };
  return (
    <div className="chips">
      {set.map(({ name, value }) => {
        const what = t(`list.${name}`, { name: nameOf(name, value) });
        return (
          <button
            key={`${name}${value}`}
            type="button"
            className="set"
            aria-label={t("list.drop", { what })}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete(name, value);
              onChange(next);
            }}
          >
            {what}
            <Icon name="close" size={14} />
          </button>
        );
      })}
    </div>
  );
}
