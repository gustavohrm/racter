import { useT } from "../i18n";
import { Link } from "../ui/link";

/** The screen for an address no route claims. */
export function NotFoundPage() {
  const t = useT();

  return (
    <div className="page narrow-page">
      <title>{`${t("pages.notFound.title")} · ${t("brand.name")}`}</title>
      <h1 className="page-title">{t("pages.notFound.title")}</h1>
      <p>{t("pages.notFound.body")}</p>
      <div>
        <Link to="/" className="btn">
          {t("pages.notFound.home")}
        </Link>
      </div>
    </div>
  );
}
