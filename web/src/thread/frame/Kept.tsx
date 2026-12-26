// A page the thread takes over whole from the older interface (ADR-0027): under the head of the place it belongs to,
// with the way back to it. Its cards, buttons and tables take the thread's look from styles/shared.css.

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { ViewProvider } from "../../components/Preferences";
import type { View } from "../../lib/preferences";
import { Icon } from "../parts/Icon";
import type { Place } from "../places";

interface KeptProps {
  place: Place;
  back?: { to: string; name: string }; // the page it was opened from, where that is not the place's own
  view?: View; // which of its two views the page shows; the simple one unless it says
  children: ReactNode;
}

export function Kept({ place, back, view = "simple", children }: KeptProps) {
  const { t } = useTranslation("frame");
  return (
    <ViewProvider fixed={view}>
      <div className="field kept-back">
        <Link to={back?.to ?? place.to}>
          <Icon name="left" />
          {back?.name ?? t(`places.${place.key}`)}
        </Link>
      </div>
      <div className="paper kept">{children}</div>
    </ViewProvider>
  );
}
