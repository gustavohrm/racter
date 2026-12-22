import { useT } from "../i18n";
import { CastArt } from "../ui/art";
import { Empty } from "../ui/empty";
import { Link } from "../ui/link";

/** The screen for an address no route claims. */
export function NotFoundPage() {
  const t = useT();

  return (
    <div className="page narrow-page">
      <title>{`${t("pages.notFound.title")} · ${t("brand.name")}`}</title>
      <Empty art={<CastArt />} title={t("pages.notFound.title")} text={t("pages.notFound.body")}>
        <Link to="/" className="btn primary">
          {t("pages.notFound.home")}
        </Link>
      </Empty>
    </div>
  );
}
