import { useT } from "../i18n";

/**
 * Says in plain words where everything lives and what deletes it, as docs/specs/stories.md#what-is-stored requires.
 *
 * @param props - Whether to show only the first sentence, with the rest behind a "More" disclosure.
 */
export function StorageNotice({ isCompact = false }: { isCompact?: boolean }) {
  const t = useT();

  return (
    <section className="setting" aria-labelledby="storage-heading">
      <h2 id="storage-heading" className="section-title">
        {t("settings.storage.heading")}
      </h2>
      {isCompact ? (
        <>
          <p>{t("settings.storage.body")}</p>
          <details className="stack tight">
            <summary>{t("story.notice.more")}</summary>
            <div className="stack tight">
              <p>{t("settings.storage.noServer")}</p>
              <p>{t("settings.storage.loss")}</p>
              <p className="quiet">{t("settings.storage.joke")}</p>
            </div>
          </details>
        </>
      ) : (
        <>
          <p>
            {t("settings.storage.body")} {t("settings.storage.noServer")}
          </p>
          <p>{t("settings.storage.loss")}</p>
          <p className="quiet">{t("settings.storage.joke")}</p>
        </>
      )}
    </section>
  );
}
