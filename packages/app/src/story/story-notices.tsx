import { useT } from "../i18n";
import { StorageNotice } from "../settings/storage-notice";

/**
 * Says where stories live and what deletes them, once, on the first story, until the user has read it.
 *
 * @param props - What to do when the user dismisses it, which the screen remembers.
 */
export function StoryNotices({ onDismiss }: { onDismiss: () => void }) {
  const t = useT();

  return (
    <div className="card stack tight">
      <StorageNotice isCompact />
      <div>
        <button type="button" className="btn sm" onClick={onDismiss}>
          {t("story.notice.dismiss")}
        </button>
      </div>
    </div>
  );
}
