import { useCallback, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { RELATIONSHIP_LEVELS } from "../stories/schema";
import type { Character, Story } from "../stories/schema";
import { listStories, nameCast } from "../stories/story-labels";
import { Ambient } from "../ui/ambient";
import { confirmDeletion, inform } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { formatSince } from "../ui/format-since";
import { Glyph, HUES } from "../ui/glyph";
import { useGo } from "../ui/go";
import { Link } from "../ui/link";
import { Menu } from "../ui/menu";
import { Portrait } from "../ui/portrait";
import { SheetGroup } from "../ui/sheet";
import { FACETS } from "./facets";
import { RelationshipMeter } from "./relationship-meter";

/** A description longer than this folds, so the stories under it stay in sight. */
const FOLD_AT = 320;

function isIn(story: Story, character: Character): boolean {
  return story.cast.some(({ characterId }) => characterId === character.id);
}

/** Who a character is, with a new story one press away, the stories they are in, and their personality. */
export function CharacterProfile({ character }: { character: Character }) {
  const t = useT();
  const go = useGo();
  const { storage, now } = useServices();
  const load = useCallback(async () => {
    const [stories, characters] = await Promise.all([storage.stories.list(), storage.characters.list()]);
    return stories
      .filter((story) => isIn(story, character))
      .map((story) => ({ story, label: story.title || nameCast(story, characters) }));
  }, [storage, character]);
  const [stories, reload] = useResource(load);
  const [isUnfolded, setIsUnfolded] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const isLong = character.description.length > FOLD_AT;

  async function explainShared(shared: readonly Story[]) {
    await inform({
      title: t("characters.delete.sharedTitle", { name: character.name }),
      message: t("characters.delete.sharedBody", { stories: listStories(shared, await storage.characters.list()) }),
    });
  }

  async function remove() {
    setProblem(undefined);
    try {
      const own = (await storage.stories.list()).filter((story) => isIn(story, character));
      const shared = own.filter(({ cast }) => cast.length > 1);
      if (shared.length > 0) {
        await explainShared(shared);
        return;
      }
      const confirmed = await confirmDeletion({
        title: t("characters.delete.title", { name: character.name }),
        message: t("characters.delete.body", { count: own.length }),
        confirmLabel: t("characters.delete.confirm"),
      });
      if (!confirmed) {
        return;
      }
      const outcome = await storage.characters.delete(character.id);
      if (outcome.status === "in-use") {
        await explainShared((await storage.stories.list()).filter(({ id }) => outcome.storyIds.includes(id)));
        return;
      }
      go("/characters", { replace: true });
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  return (
    <div className="page profile">
      <title>{`${character.name} · ${t("brand.name")}`}</title>
      <Ambient picture={character.picture} hue={character.hue} name={character.name} />
      <header className="profile-head">
        <div className="profile-frame">
          <Portrait
            picture={character.picture}
            hue={character.hue}
            name={character.name}
            characterId={character.id}
            isSubject
          />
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

      <SheetGroup id="character-stories-heading" title={t("characters.stories.heading")}>
        {stories.status === "failed" ? <ErrorAlert message={stories.message} onRetry={reload} /> : null}
        {stories.status === "ready" && stories.value.length === 0 ? (
          <p className="sheet sheet-pad quiet">{t("characters.stories.empty")}</p>
        ) : null}
        {stories.status === "ready" && stories.value.length > 0 ? (
          <ul className="sheet" aria-label={t("characters.stories.list")}>
            {stories.value.map(({ story, label }) => (
              <li key={story.id}>
                <Link className="sheet-row" to={`/stories/${story.id}`} aria-label={label}>
                  <Glyph icon="ic-phosphor-duotone-book-open-text" hue={HUES.story} />
                  <span className="sheet-text">
                    <span className="sheet-name">{label}</span>
                    <span className="sheet-note">
                      {t("home.played", { when: formatSince(story.updatedAt, now()) })}
                    </span>
                  </span>
                  <i className="ic-phosphor-caret-right" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </SheetGroup>

      <SheetGroup id="character-personality-heading" title={t("characters.personality.heading")}>
        <dl className="facets">
          {FACETS.filter(({ id }) => character.personality[id]?.trim()).map(({ id, icon, hue }) => (
            <div key={id} className="facet">
              <dt>
                <Glyph icon={icon} hue={hue} size="sm" />
                {t(`characters.personality.${id}`)}
              </dt>
              <dd>{character.personality[id]}</dd>
            </div>
          ))}
          <div className="facet is-wide">
            <dt>
              <Glyph icon="ic-phosphor-duotone-handshake" hue={HUES.key} size="sm" />
              {t("characters.relationship.heading")}
            </dt>
            <dd>
              <ul className="meters">
                {RELATIONSHIP_LEVELS.map((level) => (
                  <RelationshipMeter
                    key={level}
                    level={level}
                    value={character.personality.temperament.relationship[level]}
                  />
                ))}
              </ul>
            </dd>
          </div>
        </dl>
      </SheetGroup>
    </div>
  );
}
