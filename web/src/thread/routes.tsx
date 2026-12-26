// The addresses of the thread (ADR-0027). Every address of the older interface opens the same subject here, so the links
// in notifications, Telegram messages, the browser extension, Claude's answers and bookmarks go on working in both
// (routes.test.tsx walks them all).

import { lazy, type ReactNode } from "react";
import type { RouteObject } from "react-router";

import { Frame } from "./frame/Frame";
import { Kept } from "./frame/Kept";
import { NotFound } from "./frame/NotFound";
import { type Place, PLACES, type PlaceKey, SETTINGS } from "./places";

const DashboardPage = lazy(() => import("../pages/DashboardPage"));
const FeedPage = lazy(() => import("../pages/FeedPage"));
const TransactionsPage = lazy(() => import("../pages/TransactionsPage"));
const AccountsPage = lazy(() => import("../pages/AccountsPage"));
const AccountPage = lazy(() => import("../pages/AccountPage"));
const SystemPage = lazy(() => import("../pages/SystemPage"));
const DocumentsPage = lazy(() => import("../pages/DocumentsPage"));
const AddDocumentsPage = lazy(() => import("../pages/AddDocumentsPage"));
const DocumentPage = lazy(() => import("../pages/DocumentPage"));
const SubscriptionsPage = lazy(() => import("../pages/SubscriptionsPage"));
const CalendarPage = lazy(() => import("../pages/CalendarPage"));
const InsightsPage = lazy(() => import("../pages/InsightsPage"));
const FxPage = lazy(() => import("../pages/FxPage"));
const InvoicesPage = lazy(() => import("../pages/InvoicesPage"));
const NotificationsPage = lazy(() => import("../pages/NotificationsPage"));
const ExtensionPage = lazy(() => import("../pages/ExtensionPage"));
const ClaudePage = lazy(() => import("../pages/ClaudePage"));
const MonthEndPage = lazy(() => import("../pages/MonthEndPage"));
const MonthPage = lazy(() => import("../pages/MonthPage"));
const RulesPage = lazy(() => import("../pages/RulesPage"));
const TodoPage = lazy(() => import("../pages/TodoPage"));
const SetupPage = lazy(() => import("../pages/SetupPage"));
const SettingsPage = lazy(() => import("../pages/SettingsPage"));

const placeOf = (key: PlaceKey): Place => PLACES.find((place) => place.key === key) ?? SETTINGS;

/** A page of the older interface under one of the thread's places. */
function kept(path: string, key: PlaceKey, page: ReactNode): RouteObject {
  return { path, element: <Kept place={placeOf(key)}>{page}</Kept> };
}

export const routes: RouteObject[] = [
  {
    element: <Frame />,
    children: [
      { index: true, element: <Kept place={placeOf("today")}><DashboardPage /></Kept> },
      kept("akis", "moves", <FeedPage />),
      kept("hesaplar", "accounts", <AccountsPage />),
      kept("hesaplar/:id", "accounts", <AccountPage />),
      kept("islemler", "moves", <TransactionsPage />),
      kept("sistem", "settings", <SystemPage />),
      kept("belge-ekle", "papers", <AddDocumentsPage />),
      kept("belgeler", "papers", <DocumentsPage />),
      kept("belgeler/:id", "papers", <DocumentPage />),
      kept("abonelikler", "regular", <SubscriptionsPage />),
      kept("takvim", "moves", <CalendarPage />),
      kept("degerlendirme", "months", <InsightsPage />),
      kept("doviz", "accounts", <FxPage />),
      kept("faturalar", "papers", <InvoicesPage />),
      kept("bildirimler", "today", <NotificationsPage />),
      kept("kurulum/eklenti", "settings", <ExtensionPage />),
      kept("kurulum/claude", "settings", <ClaudePage />),
      kept("ay-sonu", "months", <MonthEndPage />),
      kept("ay-sonu/:ay", "months", <MonthPage />),
      kept("kurallar", "settings", <RulesPage />),
      kept("yapilacaklar", "today", <TodoPage />),
      kept("kurulum", "settings", <SetupPage />),
      kept("ayarlar", "settings", <SettingsPage />),
      { path: "*", element: <NotFound /> },
    ],
  },
];
