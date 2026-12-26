// The thread's frame: the head on the thread's ground with Nedim, the places and the tools; on a phone the places stand
// at the bottom and what is rarer behind the head's last button. What the whole app has to say stands under the head,
// what was done at the bottom.

import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useSearchParams } from "react-router";

import { useUnreadNotifications } from "../../api/queries";
import { useEventStream } from "../../hooks/useEventStream";
import { useWide } from "../parts/hooks";
import { Icon } from "../parts/Icon";
import { Menu } from "../parts/Menu";
import { Message } from "../parts/message";
import { ON_PHONE, type Place, pageOf, PLACES, placeAt, SETTINGS } from "../places";
import { AddSheet, addDocument } from "./AddSheet";
import { Strips } from "./Strips";
import { usePageStart } from "./usePageStart";

const SEARCH = "/islemler?ara=1"; // the list with the keyboard in its search box
const NEWS = "/bildirimler";
const PAPERS = "/belgeler";

export function Frame() {
  useEventStream();
  const { t } = useTranslation("frame");
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  usePageStart(pageOf(pathname, params, useWide()));
  const here = placeAt(pathname);
  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("skip")}
      </a>
      <header className="bar">
        <Link className="brand" to="/" aria-label={t("home")}>
          <span className="face" aria-hidden="true" />
          <span>{t("appName")}</span>
        </Link>
        <nav className="places" aria-label={t("placesLabel")}>
          {PLACES.map((place) => (
            <PlaceLink key={place.key} place={place} isHere={place === here} />
          ))}
        </nav>
        <Tools here={here} />
      </header>
      <Strips />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<div className="field plain-head" aria-hidden="true" />}>
          <Outlet />
        </Suspense>
      </main>
      <nav className="tabs" aria-label={t("placesLabel")}>
        {PLACES.slice(0, ON_PHONE).map((place) => (
          <PlaceLink key={place.key} place={place} isHere={place === here} hasIcon />
        ))}
      </nav>
      <AddSheet />
      <Message />
    </>
  );
}

interface PlaceLinkProps {
  place: Place;
  isHere: boolean;
  hasIcon?: boolean;
}

function PlaceLink({ place, isHere, hasIcon = false }: PlaceLinkProps) {
  const { t } = useTranslation("frame");
  const { pathname, search } = useLocation();
  const isItself = pathname === place.to && search === "";
  return (
    <Link
      to={place.to}
      aria-current={isHere ? "page" : undefined}
      onClick={() => (isItself ? window.scrollTo({ top: 0 }) : undefined)}
    >
      {hasIcon ? <Icon name={place.icon} size={22} /> : null}
      <span>{t(`places.${place.key}`)}</span>
    </Link>
  );
}

function Tools({ here }: { here: Place | null }) {
  const { t } = useTranslation("frame");
  return (
    <div className="tools">
      <Link className="on-field-button square" to={SEARCH} aria-label={t("search")}>
        <Icon name="search" />
      </Link>
      <News />
      <button type="button" className="on-field-button wide-only" onClick={addDocument}>
        <Icon name="plus" size={18} />
        {t("add")}
      </button>
      <Link
        className="on-field-button square wide-only"
        to={SETTINGS.to}
        aria-label={t("places.settings")}
        aria-current={here === SETTINGS ? "page" : undefined}
      >
        <Icon name="settings" />
      </Link>
      <span className="narrow-only">
        <Menu label={t("more")} className="on-field-button square">
          <Link to={PAPERS} data-done>
            {t("places.papers")}
          </Link>
          <button type="button" data-done onClick={addDocument}>
            {t("add")}
          </button>
          <Link to={SETTINGS.to} data-done>
            {t("places.settings")}
          </Link>
        </Menu>
      </span>
    </div>
  );
}

/** The way to the news, with how many are not seen yet. */
function News() {
  const { t } = useTranslation("frame");
  const { pathname } = useLocation();
  const unread = useUnreadNotifications();
  return (
    <Link
      className="on-field-button square"
      to={NEWS}
      aria-label={unread > 0 ? `${t("news")}, ${t("newsCount", { count: unread })}` : t("news")}
      aria-current={pathname === NEWS ? "page" : undefined}
    >
      <Icon name="bell" />
      {unread > 0 ? (
        <span className="count" aria-hidden="true">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
