// What comes next: the statements of the coming weeks, and which of them the user has to send.

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { accountAt } from "../accounts/address";
import { dayShort } from "../lib/days";
import { accountName } from "../lib/names";
import { Line } from "../parts/Line";
import type { Coming } from "./cover";

export function Next({ coming, today }: { coming: readonly Coming[]; today: string }) {
  const { t } = useTranslation("papers");
  return (
    <section aria-labelledby="sirada">
      <h2 id="sirada">{t("next.title")}</h2>
      {coming.length > 0 ? (
        <ol className="rows">
          {coming.map((one) => (
            <Line
              key={one.id}
              to={accountAt(one.id)}
              when={dayShort(one.day, today)}
              name={accountName(one.name)}
              sub={[
                one.isLate ? t("next.late") : "",
                one.by === null
                  ? t("next.monthly")
                  : one.by === "bank"
                    ? t("next.mailed")
                    : t(one.day < today ? "next.byHandNow" : "next.byHand"),
              ]
                .filter(Boolean)
                .join(", ")}
            />
          ))}
        </ol>
      ) : (
        <p>{t("next.none")}</p>
      )}
      <p className="small after">
        {coming.some((one) => one.by === "hand") ? `${t("next.send")} ` : ""}
        {t("next.lists")}
      </p>
      <p className="after">
        <Link to="/faturalar">{t("next.invoices")}</Link>
      </p>
    </section>
  );
}
