import type { MemoryEntry } from "../memory/schema";
import type { Branch, Direction, Story } from "../stories/schema";
import type { StoryContents } from "./format";

/**
 * Points a story at other characters and another persona, everywhere it names one.
 *
 * @param ids - The new id of each character and persona that has one. The others keep theirs, and so does the
 * player's own name for themselves, `USER`.
 */
export function renamePeople(
  { story, branches, messages, memory }: StoryContents,
  ids: { characters: ReadonlyMap<string, string>; personas: ReadonlyMap<string, string> },
): StoryContents {
  const rename = (id: string) => ids.characters.get(id) ?? id;
  const renameDirections = (directions: Direction[] | undefined) =>
    directions?.map((direction) =>
      direction.characterId === undefined ? direction : { ...direction, characterId: rename(direction.characterId) },
    );
  const renameSettings = <T extends Story | Branch>(played: T): T => ({
    ...played,
    cast: played.cast.map((member) => ({ ...member, characterId: rename(member.characterId) })),
    directions: renameDirections(played.directions),
  });

  return {
    story: { ...renameSettings(story), personaId: ids.personas.get(story.personaId) ?? story.personaId },
    branches: branches?.map(renameSettings),
    messages: messages.map((message) => ({
      ...message,
      author: rename(message.author),
      heardBy: message.heardBy.map(rename),
      usedDirections: renameDirections(message.usedDirections),
    })),
    memory: memory.map((version) => ({
      ...version,
      characterId: rename(version.characterId),
      entry: renameInEntry(version.entry, rename),
    })),
  };
}

function renameInEntry(entry: MemoryEntry, rename: (id: string) => string): MemoryEntry {
  switch (entry.kind) {
    case "emotions":
      return {
        ...entry,
        relationships: entry.relationships.map((feelings) => ({ ...feelings, person: rename(feelings.person) })),
      };
    case "intention":
      return { ...entry, holder: rename(entry.holder) };
    case "grudge":
      return { ...entry, person: rename(entry.person) };
    // Listed one by one, so that a new kind does not compile until somebody decides whether it names a person.
    case "scene":
    case "summary":
    case "episode":
    case "fact":
    case "belief":
      return entry;
  }
}
