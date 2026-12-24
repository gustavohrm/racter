import { i18n, t } from "../i18n";
import type { Character, Story } from "./schema";

const MAX_LISTED = 8;
/** The most names that stand in for a title: a whole cast of eight says less about a story than its first few. */
const MAX_NAMED = 3;

/** The names of who a story is played with, the first few of them, which also stand in for a title it does not have. */
export function nameCast(story: Pick<Story, "cast">, characters: readonly Character[]): string {
  const names = new Map(characters.map((character) => [character.id, character.name]));
  return listFirst(
    story.cast.map(({ characterId }) => names.get(characterId) ?? t("home.unknownCharacter")),
    MAX_NAMED,
  );
}

/** Names stories the way the user knows them, the first few of them, and says how many more there are. */
export function listStories(stories: readonly Story[], characters: readonly Character[]): string {
  return listFirst(
    stories.map((story) => story.title || nameCast(story, characters)),
    MAX_LISTED,
  );
}

function listFirst(names: readonly string[], max: number): string {
  const more = names.length - max;
  return more > 0
    ? `${names.slice(0, max).join(", ")}, ${t("common.andMore", { count: more })}`
    : i18n.formatList([...names]);
}
