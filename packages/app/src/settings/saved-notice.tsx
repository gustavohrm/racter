import { useCallback } from "react";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { nameCast } from "../stories/story-labels";
import { Link } from "../ui/link";

/**
 * Says that the key was saved, and leads back to the story played last, since a reply that had no key to be
 * written with is what sends most people here. A story that cannot be read is not offered.
 */
export function SavedNotice({ text }: { text: string }) {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(async () => {
    const [[latest], characters] = await Promise.all([storage.stories.list(), storage.characters.list()]);
    return latest && { id: latest.id, name: latest.title || nameCast(latest, characters) };
  }, [storage]);
  const [latest] = useResource(load);
  const story = latest.status === "ready" ? latest.value : undefined;

  return (
    <div className="alert stack tight">
      <output>{text}</output>
      {story ? (
        <div>
          <Link className="btn sm" to={`/stories/${story.id}`}>
            <span className="wrap-anywhere">{t("settings.key.continue", { name: story.name })}</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
