// The window's title: the page's own name first (WCAG 2.4.2; React puts it in the document's head).

import { useTranslation } from "react-i18next";

export function Title({ children }: { children: string }) {
  const { t } = useTranslation("frame");
  return <title>{`${children} · ${t("appName")}`}</title>;
}
