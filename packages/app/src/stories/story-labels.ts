import { i18n, t } from "../i18n";
import type { Character, Story } from "./schema";

const MAX_LISTED = 8;

/** The names of who a story is played with, which also stand in for a title it does not have. */
export function nameCast(story: Story, characters: readonly Character[]): string {
  const names = new Map(characters.map((character) => [character.id, character.name]));
  return i18n.formatList(story.cast.map(({ characterId }) => names.get(characterId) ?? t("home.unknownCharacter")));
}

/** Names stories the way the user knows them, the first few of them, and says how many more there are. */
export function listStories(stories: readonly Story[], characters: readonly Character[]): string {
  const labels = stories.map((story) => story.title || nameCast(story, characters));
  const more = labels.length - MAX_LISTED;
  return more > 0
    ? `${labels.slice(0, MAX_LISTED).join(", ")}, ${t("common.andMore", { count: more })}`
    : i18n.formatList(labels);
}
