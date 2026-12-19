import type { Character, Story } from "../stories/schema";

const MAX_LISTED = 8;

/**
 * Names stories the way the user knows them: by title, or by the character's name when the title is empty.
 *
 * @returns The names of the first few stories, and how many more there were.
 */
export function describeStories(stories: readonly Story[], characters: readonly Character[]) {
  const names = new Map(characters.map((character) => [character.id, character.name]));
  const labels = stories.map((story) => story.title || names.get(story.characterId) || story.id);
  return { shown: labels.slice(0, MAX_LISTED), more: Math.max(0, labels.length - MAX_LISTED) };
}
