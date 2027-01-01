import { useCallback } from "react";
import { Navigate, useParams } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { pathOf } from "./branch-tree";
import { findBranch, findOpenBranch } from "./find-open-branch";
import { StoryScreen } from "./story-screen";
import { readMessages } from "./use-story-session";

/**
 * The story screen at `/stories/:storyId`, and at `/stories/:storyId/branches/:branchId` once the story has
 * branches: reads the story and what it needs, and says so when it is not there.
 */
export function StoryPage() {
  const t = useT();
  const { storyId = "", branchId } = useParams();
  const { storage } = useServices();
  const load = useCallback(async () => {
    const stored = await storage.stories.get(storyId);
    if (!stored) {
      return { status: "no-story" } as const;
    }
    const [branches, found] = await Promise.all([
      storage.branches.list(storyId),
      branchId === undefined ? findOpenBranch(storage, stored) : findBranch(storage, { storyId, branchId }),
    ]);
    if (!found) {
      return { status: "no-branch" } as const;
    }
    const { branch, story } = found;
    if (branchId === undefined && branches.length > 1) {
      return { status: "elsewhere", to: pathOf(branch) } as const;
    }
    const [characters, persona, messages] = await Promise.all([
      storage.characters.list(),
      storage.personas.get(story.personaId),
      readMessages(storage, branch),
    ]);
    return { status: "here", branch, branches, story, characters, persona, messages } as const;
  }, [storage, storyId, branchId]);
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
  if (data.value.status === "elsewhere") {
    return (
      <>
        <Navigate to={data.value.to} replace />
        <Loading label={t("story.reading")} />
      </>
    );
  }
  if (data.value.status === "no-branch") {
    return (
      <div className="page narrow-page">
        <title>{`${t("story.branches.notFound.title")} · ${t("brand.name")}`}</title>
        <h1 className="page-title">{t("story.branches.notFound.title")}</h1>
        <p>{t("story.branches.notFound.body")}</p>
        <div>
          <Link className="btn" to={`/stories/${storyId}`}>
            {t("story.branches.notFound.story")}
          </Link>
        </div>
      </div>
    );
  }
  if (data.value.status === "no-story") {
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
  const { branch, branches, story, characters, persona, messages } = data.value;
  return (
    <StoryScreen
      key={`${branch.storyId}:${branch.branchId}`}
      branch={branch}
      branches={branches}
      story={story}
      characters={characters}
      persona={persona}
      initial={messages}
    />
  );
}
