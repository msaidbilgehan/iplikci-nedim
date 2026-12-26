// The addresses of the thread (ADR-0027). Every address of the older interface opens the same subject here, so the links
// in notifications, Telegram messages, the browser extension, Claude's answers and bookmarks go on working in both
// (routes.test.tsx walks them all).

import { lazy, type ReactNode } from "react";
import type { RouteObject } from "react-router";

import { Frame } from "./frame/Frame";
import { Kept } from "./frame/Kept";
import { AddHere, Parts } from "./frame/Moved";
import { NotFound } from "./frame/NotFound";
import { type Place, PLACES, type PlaceKey, SETTINGS } from "./places";

const Today = lazy(() => import("./today/Today"));
const Moves = lazy(() => import("./moves/Moves"));
const Months = lazy(() => import("./months/Months"));
const Accounts = lazy(() => import("./accounts/Accounts"));
const Regular = lazy(() => import("./regular/Regular"));
const Papers = lazy(() => import("./papers/Papers"));
const Paper = lazy(() => import("./papers/Paper"));
const Settings = lazy(() => import("./settings/Settings"));
const News = lazy(() => import("./news/News"));
const Log = lazy(() => import("./news/Log"));

const SystemPage = lazy(() => import("../pages/SystemPage"));
const CalendarPage = lazy(() => import("../pages/CalendarPage"));
const InsightsPage = lazy(() => import("../pages/InsightsPage"));
const FxPage = lazy(() => import("../pages/FxPage"));
const InvoicesPage = lazy(() => import("../pages/InvoicesPage"));
const ExtensionPage = lazy(() => import("../pages/ExtensionPage"));
const ClaudePage = lazy(() => import("../pages/ClaudePage"));
const RulesPage = lazy(() => import("../pages/RulesPage"));
const TodoPage = lazy(() => import("../pages/TodoPage"));
const SetupPage = lazy(() => import("../pages/SetupPage"));

/** The tabs of the older pages that are elsewhere here. */
const FEED_PARTS = { "su-an": "/hesaplar", yaklasanlar: "/takvim" };
const NEWS_PARTS = {
  kanallar: "/ayarlar?acik=bildirim",
  kurallar: "/ayarlar?acik=uyari",
  gecmis: "/ayarlar?acik=gonderilen",
};

const SYSTEM_PARTS = { gonderen: "/ayarlar?acik=gonderen" };

const placeOf = (key: PlaceKey): Place => PLACES.find((place) => place.key === key) ?? SETTINGS;

/** A page of the older interface under one of the thread's places. */
function kept(path: string, key: PlaceKey, page: ReactNode): RouteObject {
  return { path, element: <Kept place={placeOf(key)}>{page}</Kept> };
}

export const routes: RouteObject[] = [
  {
    element: <Frame />,
    children: [
      { index: true, element: <Today /> },
      {
        path: "akis",
        element: (
          <Parts now={FEED_PARTS}>
            <Log />
          </Parts>
        ),
      },
      { path: "hesaplar", element: <Accounts /> },
      { path: "hesaplar/:id", element: <Accounts /> },
      { path: "islemler", element: <Moves /> },
      {
        path: "sistem",
        element: (
          <Parts now={SYSTEM_PARTS}>
            <Kept place={SETTINGS}>
              <SystemPage />
            </Kept>
          </Parts>
        ),
      },
      { path: "belge-ekle", element: <AddHere /> },
      { path: "belgeler", element: <Papers /> },
      { path: "belgeler/:id", element: <Paper /> },
      { path: "abonelikler", element: <Regular /> },
      kept("takvim", "moves", <CalendarPage />),
      kept("degerlendirme", "months", <InsightsPage />),
      kept("doviz", "accounts", <FxPage />),
      kept("faturalar", "papers", <InvoicesPage />),
      {
        path: "bildirimler",
        element: (
          <Parts now={NEWS_PARTS}>
            <News />
          </Parts>
        ),
      },
      kept("kurulum/eklenti", "settings", <ExtensionPage />),
      kept("kurulum/claude", "settings", <ClaudePage />),
      { path: "ay-sonu", element: <Months /> },
      { path: "ay-sonu/:ay", element: <Months /> },
      kept("kurallar", "settings", <RulesPage />),
      kept("yapilacaklar", "today", <TodoPage />),
      kept("kurulum", "settings", <SetupPage />),
      { path: "ayarlar", element: <Settings /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
