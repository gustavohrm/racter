import { useT } from "../i18n";

/** A screen that is not built yet: a title, and a line saying so. Each is replaced by the feature that builds it. */
export function PlaceholderPage({ title }: { title: string }) {
  const t = useT();

  return (
    <div className="stack">
      <title>{`${title} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{title}</h1>
      <p>{t("pages.placeholder")}</p>
    </div>
  );
}
