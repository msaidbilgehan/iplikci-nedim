import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { Title } from "../parts/Title";

export function NotFound() {
  const { t } = useTranslation("frame");
  return (
    <>
      <Title>{t("notFound.title")}</Title>
      <div className="field plain-head">
        <h1>{t("notFound.title")}</h1>
      </div>
      <div className="paper">
        <Link className="button" to="/">
          {t("notFound.back")}
        </Link>
      </div>
    </>
  );
}
