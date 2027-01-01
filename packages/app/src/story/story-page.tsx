import { useCallback } from "react";
import { useParams } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { findOpenBranch } from "./find-open-branch";
import { StoryScreen } from "./story-screen";
import { readMessages } from "./use-story-session";

/** The story screen at `/stories/:storyId`: reads the story and what it needs, and says so when it is not there. */
export function StoryPage() {
  const t = useT();
  const { storyId = "" } = useParams();
  const { storage } = useServices();
  const load = useCallback(async () => {
    const stored = await storage.stories.get(storyId);
    if (!stored) {
      return undefined;
    }
    const { branch, story } = await findOpenBranch(storage, stored);
    const [characters, persona, messages] = await Promise.all([
      storage.characters.list(),
      storage.personas.get(story.personaId),
      readMessages(storage, branch),
    ]);
    return { branch, story, characters, persona, messages };
  }, [storage, storyId]);
  const [data, reload] = useResource(load);

  if (data.status === "loading") {
    return <Loading label={t("story.reading")} />;
  }
  if (data.status === "failed") {
    return (
      <div className="page narrow-page">
        <ErrorAlert message={data.message} onRetry={reload} />
      </div>
    );
  }
  if (!data.value) {
    return (
      <div className="page narrow-page">
        <title>{`${t("story.notFound.title")} · ${t("brand.name")}`}</title>
        <h1 className="page-title">{t("story.notFound.title")}</h1>
        <p>{t("story.notFound.body")}</p>
        <div>
          <Link className="btn" to="/">
            {t("story.notFound.home")}
          </Link>
        </div>
      </div>
    );
  }
  const { branch, story, characters, persona, messages } = data.value;
  return (
    <StoryScreen
      key={`${branch.storyId}:${branch.branchId}`}
      branch={branch}
      story={story}
      characters={characters}
      persona={persona}
      initial={messages}
    />
  );
}
