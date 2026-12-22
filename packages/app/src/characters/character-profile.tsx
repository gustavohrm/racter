import { useCallback, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Character } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { formatSince } from "../ui/format-since";
import { useGo } from "../ui/go";
import { Link } from "../ui/link";
import { Menu } from "../ui/menu";
import { Portrait } from "../ui/portrait";

/** What the page shows of the personality, in the order a stranger would want to know it. */
const SHOWN_TRAITS = ["traits", "wants", "fears", "values", "voice", "limits", "underStress"] as const;
/** A description longer than this folds, so the stories under it stay in sight. */
const FOLD_AT = 320;

/** Who a character is, with a new story one press away, the stories they are in, and their personality. */
export function CharacterProfile({ character }: { character: Character }) {
  const t = useT();
  const go = useGo();
  const { storage, now } = useServices();
  const load = useCallback(
    async () => (await storage.stories.list()).filter((story) => story.characterId === character.id),
    [storage, character.id],
  );
  const [stories, reload] = useResource(load);
  const [isUnfolded, setIsUnfolded] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const isLong = character.description.length > FOLD_AT;

  async function remove() {
    setProblem(undefined);
    try {
      const count = (await storage.stories.list()).filter((story) => story.characterId === character.id).length;
      const confirmed = await confirmDeletion({
        title: t("characters.delete.title", { name: character.name }),
        message: t("characters.delete.body", { count }),
        confirmLabel: t("characters.delete.confirm"),
      });
      if (!confirmed) {
        return;
      }
      await storage.characters.delete(character.id);
      go("/characters", { replace: true });
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  return (
    <div className="page profile">
      <title>{`${character.name} · ${t("brand.name")}`}</title>
      <Ambient picture={character.picture} name={character.name} />
      <header className="profile-head">
        <div className="profile-frame">
          <Portrait picture={character.picture} name={character.name} characterId={character.id} isSubject />
        </div>
        <div className="profile-text">
          <h1 className="profile-name">{character.name}</h1>
          <p className="profile-about" data-folded={isLong && !isUnfolded ? "" : undefined}>
            {character.description}
          </p>
          {isLong ? (
            <button
              type="button"
              className="plain-btn"
              aria-expanded={isUnfolded}
              onClick={() => {
                setIsUnfolded((current) => !current);
              }}
            >
              {isUnfolded ? t("characters.less") : t("characters.more")}
            </button>
          ) : null}
          <div className="profile-actions">
            <Link className="btn primary" to={`/stories/new?character=${encodeURIComponent(character.id)}`}>
              {t("characters.stories.new")}
            </Link>
            <Link className="btn" to={`/characters/${character.id}/edit`}>
              {t("characters.edit")}
            </Link>
            <Menu
              label={t("characters.actions", { name: character.name })}
              items={[
                {
                  label: t("characters.delete.button"),
                  icon: "ic-phosphor-trash",
                  isDestructive: true,
                  onSelect: () => void remove(),
                },
              ]}
            />
          </div>
        </div>
      </header>
      {problem ? <ErrorAlert message={problem} /> : null}

      <section className="block-group" aria-labelledby="character-stories-heading">
        <h2 id="character-stories-heading" className="section-title">
          {t("characters.stories.heading")}
        </h2>
        {stories.status === "failed" ? <ErrorAlert message={stories.message} onRetry={reload} /> : null}
        {stories.status === "ready" && stories.value.length === 0 ? (
          <p className="quiet">{t("characters.stories.empty")}</p>
        ) : null}
        {stories.status === "ready" && stories.value.length > 0 ? (
          <ul className="rows" aria-label={t("characters.stories.list")}>
            {stories.value.map((story) => (
              <li key={story.id}>
                <Link className="row" to={`/stories/${story.id}`} aria-label={story.title || character.name}>
                  <span className="row-label">{story.title || character.name}</span>
                  <span className="row-meta">{formatSince(story.updatedAt, now())}</span>
                  <i className="ic-phosphor-caret-right" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="block-group" aria-labelledby="character-personality-heading">
        <h2 id="character-personality-heading" className="section-title">
          {t("characters.personality.heading")}
        </h2>
        <dl className="traits">
          {SHOWN_TRAITS.filter((field) => character.personality[field].trim()).map((field) => (
            <div key={field}>
              <dt>{t(`characters.personality.${field}`)}</dt>
              <dd>{character.personality[field]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
