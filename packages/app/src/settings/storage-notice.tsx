import { useT } from "../i18n";

/** Says in plain words where everything lives and what deletes it, as docs/specs/stories.md#what-is-stored requires. */
export function StorageNotice() {
  const t = useT();

  return (
    <section className="stack tight" aria-labelledby="storage-heading">
      <h2 id="storage-heading" className="text-subtitle">
        {t("settings.storage.heading")}
      </h2>
      <p>{t("settings.storage.body")}</p>
      <p>{t("settings.storage.loss")}</p>
      <p>{t("settings.storage.joke")}</p>
    </section>
  );
}
