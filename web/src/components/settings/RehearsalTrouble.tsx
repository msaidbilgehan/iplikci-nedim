// What the last restore rehearsal found wrong with the backup (F20). It stands beside the button that takes a new
// backup: that one puts the damaged originals right and is rehearsed at once.

import { useTranslation } from "react-i18next";

import type { SystemStatus } from "../../api/types";
import { Alert } from "../ui/Alert";

const MOST = 3; // the first few say what kind of damage it is

/** Why the last backup cannot be put back whole, and what to do; nothing while it can. */
export function RehearsalTrouble({ backup }: { backup: SystemStatus["backup"] }) {
  const { t } = useTranslation("settings");
  if (backup.rehearsal_ok !== false) {
    return null;
  }
  const found = backup.rehearsal_problems;
  return (
    <Alert tone="critical" title={t("backup.notWhole")}>
      <p>{t("backup.notWholeText")}</p>
      <ul className="mt-1 list-disc ps-5 wrap-anywhere">
        {found.slice(0, MOST).map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
        {found.length > MOST ? <li>{t("backup.notWholeMore", { count: found.length - MOST })}</li> : null}
      </ul>
    </Alert>
  );
}
