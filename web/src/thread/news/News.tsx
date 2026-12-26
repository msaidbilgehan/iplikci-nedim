// Haberler: what the alert rules told (F13), day by day, the newest first; each leads to what it is about. News that has
// stood on the screen for a moment is seen, and keeps its mark until the page is left.

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAccounts, useMarkNotificationsRead, useNotificationBox } from "../../api/queries";
import type { NotificationItem } from "../../api/types";
import { formatTime, localDay } from "../../lib/format";
import { dayFull, near } from "../lib/days";
import { Title } from "../parts/Title";
import { Waiting } from "../parts/Waiting";
import { leadOf } from "./leads";

const SEEN_MS = 1_500;
const NONE: ReadonlySet<number> = new Set();

export default function News() {
  const { t } = useTranslation("news");
  const box = useNotificationBox();
  const items = box.data?.pages.flatMap((page) => page.items) ?? [];
  const fresh = useFresh(items);
  const count = fresh.size;
  return (
    <>
      <Title>{t("title")}</Title>
      <div className="field plain-head">
        <div className="say">
          <h1>{!box.data ? t("title") : count > 0 ? t("fresh", { count }) : t(items.length ? "nothing" : "none")}</h1>
        </div>
      </div>
      <div className="paper news">
        {!box.data ? <Waiting query={box} lines={6} /> : null}
        {box.data && items.length === 0 ? <p>{t("noneText")}</p> : null}
        <Days items={items} fresh={fresh} />
        {box.hasNextPage ? (
          <div className="buttons">
            <button
              type="button"
              className="button"
              disabled={box.isFetchingNextPage}
              onClick={() => void box.fetchNextPage()}
            >
              {t("older")}
            </button>
          </div>
        ) : null}
        <p className="after">
          <Link to="/ayarlar?acik=uyari">{t("when")}</Link>
          <Link to="/akis">{t("log")}</Link>
        </p>
      </div>
    </>
  );
}

/** Which of them were new on this visit. */
function useFresh(items: readonly NotificationItem[]): ReadonlySet<number> {
  const { mutate } = useMarkNotificationsRead();
  const [fresh, setFresh] = useState(NONE);
  const newest = items[0]?.id;
  const unseen = items
    .filter((item) => !item.read)
    .map((item) => item.id)
    .join();
  useEffect(() => {
    if (!unseen || newest === undefined) {
      return undefined;
    }
    setFresh((was) => new Set([...was, ...unseen.split(",").map(Number)]));
    const wait = window.setTimeout(() => mutate(newest), SEEN_MS);
    return () => window.clearTimeout(wait);
  }, [unseen, newest, mutate]);
  return fresh;
}

interface DaysProps {
  items: readonly NotificationItem[];
  fresh: ReadonlySet<number>;
}

/** The news of each day together; they come newest first. */
function byDay(items: readonly NotificationItem[]): [day: string, told: NotificationItem[]][] {
  const days: [string, NotificationItem[]][] = [];
  for (const item of items) {
    const day = localDay(item.created_at);
    const last = days.at(-1);
    if (last?.[0] === day) {
      last[1].push(item);
    } else {
      days.push([day, [item]]);
    }
  }
  return days;
}

function Days({ items, fresh }: DaysProps) {
  const today = useAccounts().data?.today ?? localDay(new Date().toISOString());
  return byDay(items).map(([day, told]) => (
    <section key={day} aria-labelledby={`gun-${day}`}>
      <h2 id={`gun-${day}`}>{said(day, today)}</h2>
      <ul>
        {told.map((item) => (
          <OneNews key={item.id} item={item} isFresh={fresh.has(item.id)} />
        ))}
      </ul>
    </section>
  ));
}

/** "Bugün", "Dün", else "24 Aralık Perşembe". */
function said(day: string, today: string): string {
  const word = near(day, today);
  return /^\p{Ll}/u.test(word) ? word.charAt(0).toLocaleUpperCase("tr") + word.slice(1) : dayFull(day, today);
}

function OneNews({ item, isFresh }: { item: NotificationItem; isFresh: boolean }) {
  const { t } = useTranslation("news");
  const to = leadOf(item);
  return (
    <li className={isFresh ? "fresh" : undefined}>
      <time dateTime={item.created_at}>{formatTime(item.created_at).slice(-5).replace(":", ".")}</time>
      <div>
        <h3>
          {to ? <Link to={to}>{item.title}</Link> : item.title} {isFresh ? <i>{t("new")}</i> : null}
        </h3>
        <p>{item.body}</p>
      </div>
    </li>
  );
}
