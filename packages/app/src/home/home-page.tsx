import { useCallback, useState } from "react";
import { Link } from "react-router";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { Avatar } from "../ui/avatar";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { formatSince } from "../ui/format-since";

/** Home: the stories, most recently played first, each opening where it stopped. */
export function HomePage() {
  const t = useT();
  const { storage, now } = useServices();
  const load = useCallback(async () => {
    const [stories, characters] = await Promise.all([storage.stories.list(), storage.characters.list()]);
    return { stories, characters: new Map(characters.map((character) => [character.id, character])) };
  }, [storage]);
  const [data, reload] = useResource(load);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  async function remove(storyId: string, label: string) {
    setProblem(undefined);
    const confirmed = await confirmDeletion({
      title: t("home.delete.title", { name: label }),
      message: t("home.delete.body"),
      confirmLabel: t("home.delete.confirm"),
    });
    if (!confirmed) {
      return;
    }
    try {
      await storage.stories.delete(storyId);
      reload();
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  return (
    <div className="stack">
      <title>{`${t("pages.home.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("pages.home.title")}</h1>
      <div>
        <Link className="btn primary" to="/stories/new">
          {t("home.new")}
        </Link>
      </div>

      {problem ? <ErrorAlert message={problem} /> : null}
      {data.status === "failed" ? <ErrorAlert message={data.message} onRetry={reload} /> : null}
      {data.status === "loading" ? <output>{t("common.loading")}</output> : null}
      {data.status === "ready" && data.value.stories.length === 0 ? (
        <div className="stack tight">
          <p>{t("home.empty")}</p>
          <div>
            <Link className="btn" to="/characters/new">
              {t("home.createCharacter")}
            </Link>
          </div>
        </div>
      ) : null}
      {data.status === "ready" && data.value.stories.length > 0 ? (
        <ul className="stack tight" aria-label={t("home.list")}>
          {data.value.stories.map((story) => {
            const character = data.value.characters.get(story.characterId);
            const characterName = character?.name ?? t("home.unknownCharacter");
            const label = story.title || characterName;
            return (
              <li key={story.id} className="card p-sm cluster between">
                <Link className="cluster grow flex-nowrap" to={`/stories/${story.id}`}>
                  <Avatar picture={character?.picture} name={characterName} />
                  <span className="stack tight min-w-0">
                    <strong>{label}</strong>
                    {story.title ? <span className="text-body">{characterName}</span> : null}
                    <span className="text-body">{t("home.played", { when: formatSince(story.updatedAt, now()) })}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="btn sm soft destructive"
                  aria-label={t("home.delete.button", { name: label })}
                  onClick={() => void remove(story.id, label)}
                >
                  {t("common.delete")}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
