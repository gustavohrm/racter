import { useCallback } from "react";
import { Link, useParams } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { StoryScreen } from "./story-screen";

/** The story screen at `/stories/:storyId`: reads the story and what it needs, and says so when it is not there. */
export function StoryPage() {
  const t = useT();
  const { storyId = "" } = useParams();
  const { storage, preferences } = useServices();
  const load = useCallback(async () => {
    const story = await storage.stories.get(storyId);
    if (!story) {
      return undefined;
    }
    const [character, persona, messages, stories, isDismissed] = await Promise.all([
      storage.characters.get(story.characterId),
      storage.personas.get(story.personaId),
      storage.messages.list(story.id),
      storage.stories.list(),
      preferences.isStorageNoticeDismissed(),
    ]);
    return { story, character, persona, messages, showStorageNotice: !isDismissed && stories.length <= 1 };
  }, [storage, preferences, storyId]);
  const [data, reload] = useResource(load);

  if (data.status === "loading") {
    return <output>{t("story.reading")}</output>;
  }
  if (data.status === "failed") {
    return <ErrorAlert message={data.message} onRetry={reload} />;
  }
  if (!data.value) {
    return (
      <div className="stack">
        <title>{`${t("story.notFound.title")} · ${t("brand.name")}`}</title>
        <h1 className="text-title">{t("story.notFound.title")}</h1>
        <p>{t("story.notFound.body")}</p>
        <div>
          <Link className="btn" to="/">
            {t("story.notFound.home")}
          </Link>
        </div>
      </div>
    );
  }
  const { story, character, persona, messages, showStorageNotice } = data.value;
  return (
    <StoryScreen
      key={story.id}
      story={story}
      character={character}
      persona={persona}
      initialMessages={messages}
      showStorageNotice={showStorageNotice}
    />
  );
}
