import { Link } from "react-router";

import { useT } from "../i18n";

/** The screen for an address no route claims. */
export function NotFoundPage() {
  const t = useT();

  return (
    <div className="stack">
      <title>{`${t("pages.notFound.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("pages.notFound.title")}</h1>
      <p>{t("pages.notFound.body")}</p>
      <div>
        <Link to="/" className="btn">
          {t("pages.notFound.home")}
        </Link>
      </div>
    </div>
  );
}
