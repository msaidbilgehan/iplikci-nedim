// Hareketler: everything that came and went, and what will. One box that understands what one writes ("kasım market",
// "2000 üstü"), twelve months as a line, the list, and what is chosen beside it; on a phone what is chosen is a page.
// The address holds the search in the API's names, the row open under `satir`.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";

import { useCalendar, useMoves, useMovesSummary } from "../../api/queries";
import { destination } from "../../components/calendar/Agenda";
import { choosesNone, filtersOf, isFiltered, orderingOf, ROW, withRow } from "../../components/transactions/query";
import { useTypedSearch } from "../../hooks/useTypedSearch";
import { hrefOf } from "../../lib/links";
import { addDays, dayName, dayShort } from "../lib/days";
import { shortName } from "../lib/names";
import { useShown, useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { Line } from "../parts/Line";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { everything, searching, WRITE } from "./address";
import { Beside } from "./Beside";
import { Detail } from "./Detail";
import { Finding } from "./Finding";
import { ListMenu } from "./ListMenu";
import { Chips, FilterSheet } from "./Narrow";
import { Rows } from "./Rows";
import { type Picking, Several } from "./Several";
import { Year } from "./Year";

const AHEAD_DAYS = 30; // today the first
const NONE: ReadonlySet<string> = new Set();

export default function Moves() {
  const { t } = useTranslation("moves");
  const [params, setParams] = useSearchParams();
  const isWide = useWide();
  const chosen = params.get(ROW) ?? "";
  const today = useCalendar().data?.today ?? "";
  if (chosen && !isWide) {
    return (
      <div className="paper">
        <Title>{t("title")}</Title>
        <p className="back">
          <Link to={`?${withRow(params, null).toString()}`}>
            <Icon name="left" />
            {t("row.back")}
          </Link>
        </p>
        <Detail fingerprint={chosen} params={params} today={today} />
      </div>
    );
  }
  return (
    <>
      <Title>{t("title")}</Title>
      <List params={params} onGo={setParams} chosen={chosen} />
    </>
  );
}

interface ListProps {
  params: URLSearchParams;
  onGo: (next: URLSearchParams, options?: { replace: boolean }) => void;
  chosen: string;
}

function List({ params, onGo, chosen }: ListProps) {
  const { t } = useTranslation("moves");
  const isWide = useWide();
  const query = filtersOf(params, true).toString();
  const within = filtersOf(params, false).toString(); // the same rows, however they are ordered
  const [first] = useState({ query, at: chosen }); // who comes from another page finds the row itself, wherever it is
  const isNone = choosesNone(params); // a filter with nothing chosen keeps no row: the service is not asked
  const moves = useMoves(query, query === first.query ? first.at : "", !isNone);
  const summary = useMovesSummary(within, !isNone);
  const [isFiltering, setFiltering] = useState(false);
  const [picks, setPicking] = useState<{ within: string; chosen: ReadonlySet<string> } | null>(null);
  // What is chosen is chosen from the rows one sees: another search begins with none.
  const picked = picks && (picks.within === within ? picks.chosen : NONE);
  const isNarrowed = isFiltered(params) || isNone;
  const isByDay = orderingOf(params).sort === "day";
  const found = summary.data;
  const pages = moves.data?.pages ?? [];
  const page = pages[0];
  const rows = pages.flatMap((one) => one.rows);
  const asked = page?.asked ?? null;
  const picking: Picking | null = picked && {
    chosen: picked,
    onPick: (fingerprints, isOn) => {
      const others = [...picked].filter((one) => !fingerprints.includes(one));
      setPicking({ within, chosen: new Set(isOn ? [...others, ...fingerprints] : others) });
    },
  };
  useShown(chosen, page !== undefined);
  const sort = (): void => {
    const next = new URLSearchParams(params);
    if (isByDay) {
      next.set("sort", "amount");
      next.set("order", "desc");
    } else {
      next.delete("sort");
      next.delete("order");
    }
    onGo(next);
  };
  return (
    <>
      <div className="field moves">
        <div className="moves-say">
          <h1>{found ? <Finding found={found} isNarrowed={isNarrowed} /> : t(isNone ? "say.none" : "title")}</h1>
          <Search params={params} onGo={onGo} isWriting={params.has(WRITE)} />
        </div>
        {found ? (
          <Year found={found} isNarrowed={isNarrowed} asked={asked} params={params} onGo={onGo} />
        ) : (
          <div className="year" />
        )}
      </div>
      <div className={chosen ? "paper list-and-detail open" : "paper list-and-detail"}>
        <div className="list" role="region" aria-label={t("list.label")} aria-busy={moves.isPlaceholderData}>
          {page ? (
            <>
              <div className="list-head">
                <p className="small" role="status">
                  {asked
                    ? t("list.asked", { said: asked.said, count: page.totals.count })
                    : t("list.count", { count: page.totals.count })}
                  {page.search_parts
                    .filter((part) => part.count === 0)
                    .map((part) => ` ${t("list.partNone", { part: part.text })}`)}
                </p>
                {asked ? (
                  <button type="button" className="link small" onClick={() => onGo(searching(params, asked.literal))}>
                    {t("list.literal")}
                  </button>
                ) : null}
                {isNarrowed ? (
                  <button type="button" className="link small" onClick={() => onGo(everything(params))}>
                    {t("list.clear")}
                  </button>
                ) : null}
                <ListMenu
                  params={params}
                  isNarrowed={isNarrowed}
                  isByDay={isByDay}
                  onSort={sort}
                  onFilter={() => setFiltering(true)}
                  onChoose={() => setPicking({ within, chosen: NONE })}
                />
              </div>
              {isNarrowed || !isByDay ? null : <Ahead />}
              {moves.hasPreviousPage ? (
                <button type="button" className="button" onClick={() => void moves.fetchPreviousPage()}>
                  {t("list.newer")}
                </button>
              ) : null}
              {rows.length > 0 ? (
                <Rows
                  rows={rows}
                  found={found}
                  open={page.open}
                  params={params}
                  chosen={chosen}
                  isByDay={isByDay}
                  picking={picking}
                />
              ) : (
                <Nothing
                  params={params}
                  said={asked?.said ?? ""}
                  isNarrowed={isNarrowed}
                  onAll={() => onGo(everything(params))}
                />
              )}
              {moves.hasNextPage ? (
                <button
                  type="button"
                  className="button"
                  disabled={moves.isFetchingNextPage}
                  onClick={() => void moves.fetchNextPage()}
                >
                  {t("list.older")}
                </button>
              ) : rows.length > 0 && isByDay ? (
                <p className="small end">
                  {isNarrowed || !found?.first
                    ? t("list.end")
                    : t("list.first", { day: `${dayName(found.first)} ${found.first.slice(0, 4)}` })}
                </p>
              ) : null}
            </>
          ) : isNone ? (
            <Nothing params={params} said="" isNarrowed onAll={() => onGo(everything(params))} />
          ) : (
            <Waiting query={moves} lines={8} />
          )}
        </div>
        {isWide && found && (chosen || found.all.count > 0) ? (
          <aside className="detail" aria-label={chosen ? undefined : t("beside.label")}>
            {chosen ? (
              <Detail key={chosen} fingerprint={chosen} params={params} today={found.today} />
            ) : (
              <Beside found={found} isNarrowed={isNarrowed} params={params} />
            )}
          </aside>
        ) : null}
      </div>
      {picking ? <Several rows={rows} picking={picking} onEnd={() => setPicking(null)} /> : null}
      {isFiltering ? (
        <FilterSheet
          params={params}
          onChange={onGo}
          count={isNone ? 0 : page?.totals.count}
          onClose={() => setFiltering(false)}
        />
      ) : null}
    </>
  );
}

interface SearchProps {
  params: URLSearchParams;
  onGo: ListProps["onGo"];
  isWriting: boolean; // the head's search button brought here
}

/** The one box, what is set besides it, and a few searches to try. */
function Search({ params, onGo, isWriting }: SearchProps) {
  const { t } = useTranslation("moves");
  const box = useRef<HTMLInputElement>(null);
  const q = params.get("q") ?? "";
  const [text, setText] = useTypedSearch(q, (typed) => onGo(searching(params, typed), { replace: true }));
  useEffect(() => {
    if (isWriting) {
      box.current?.focus();
      box.current?.select();
      const next = new URLSearchParams(params);
      next.delete(WRITE);
      onGo(next, { replace: true });
    }
    // Only as the button is pressed: the address loses the parameter at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWriting]);
  // What a link or a press set takes the place of the searches to try.
  const isSet = [...filtersOf(params, false).keys()].some((name) => name !== "q");
  const tries = isSet
    ? []
    : ([t("find.words.thisMonth"), t("find.words.lastMonth"), t("find.words.came"), t("find.words.large"), t("find.words.aside")] as const);
  return (
    <search>
      <label className="find">
        <span className="sr">{t("find.label")}</span>
        <Icon name="search" />
        <input
          ref={box}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("find.placeholder")}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="chips tries" role="group" aria-label={isSet ? undefined : t("find.tries")}>
        <Chips params={params} onChange={onGo} />
        {tries.map((one) => (
          <button
            key={one}
            type="button"
            aria-pressed={q === one}
            onClick={() => onGo(searching(params, q === one ? "" : one))}
          >
            {one}
          </button>
        ))}
      </div>
    </search>
  );
}

/** What the coming thirty days are expected to bring, asked for with a press. */
function Ahead() {
  const { t } = useTranslation("moves");
  const [isOpen, setOpen] = useState(false);
  const calendar = useCalendar().data;
  if (!calendar) {
    return null;
  }
  const items = calendar.items.filter((item) => item.day < addDays(calendar.today, AHEAD_DAYS));
  if (items.length === 0) {
    return null;
  }
  return (
    <section className="ahead">
      <button type="button" className="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
        {isOpen ? t("ahead.close") : t("ahead.open", { count: items.length })}
      </button>
      {isOpen ? (
        <>
          <ol className="rows dense">
            {items.map((item, i) => (
              <Line
                key={`${item.day}${item.title}${i}`}
                to={hrefOf(destination(item))}
                when={dayShort(item.day, calendar.today)}
                isWhenSaid={items[i - 1]?.day === item.day}
                name={shortName(item.title)}
                extra={t("ahead.guess")}
                amount={item.amount}
                incoming={item.direction === "in"}
                tone="guess"
              />
            ))}
          </ol>
          <p>
            <Link to="/takvim">{t("ahead.all")}</Link>
          </p>
        </>
      ) : null}
    </section>
  );
}

interface NothingProps {
  params: URLSearchParams;
  said: string; // how the search was understood; "" for words alone
  isNarrowed: boolean;
  onAll: () => void;
}

function Nothing({ params, said, isNarrowed, onAll }: NothingProps) {
  const { t } = useTranslation("moves");
  const text = params.get("q");
  if (!isNarrowed) {
    return <p className="calm">{t("list.empty")}</p>;
  }
  return (
    <div className="nothing">
      <p>
        {choosesNone(params)
          ? t("list.noneChosen")
          : said
            ? t("list.noneAsked", { said })
            : text
              ? t("list.none", { text: text.replaceAll('"', "") })
              : t("list.noneFiltered")}
      </p>
      <button type="button" className="button" onClick={onAll}>
        {t("list.all")}
      </button>
    </div>
  );
}
