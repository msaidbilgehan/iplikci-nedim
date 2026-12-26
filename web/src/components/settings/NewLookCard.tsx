// The way from the older interface to the thread (ADR-0027): the first card of its Settings screen. The thread's own
// Settings have the way back. Which one opens is this browser's choice; the data is the same in both.

import { useTranslation } from "react-i18next";

import { openLook } from "../../lib/preferences";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

export function NewLookCard() {
  const { t } = useTranslation("settings");
  return (
    <Card title={t("look.title")}>
      <p className="mb-3 text-sm">{t("look.text")}</p>
      <Button onClick={() => openLook("thread")}>{t("look.open")}</Button>
    </Card>
  );
}
