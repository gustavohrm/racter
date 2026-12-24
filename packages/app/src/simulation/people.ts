import { USER, type Character, type Persona, type Story } from "../stories/schema";

/*
 * Who is in a story, as one character of its cast sees it, and the names a model is given and answers with,
 * since it knows nobody by id.
 */

/** Another member of the cast: all a character's requests ever hold of them is their name. */
export type OtherCharacter = Pick<Character, "id" | "name">;

/** Who is in the story and where it starts, for the one character a request plays. */
export interface StoryCast {
  character: Character;
  persona: Persona;
  story: Story;
  /** The rest of the cast, those set aside included, in the order they joined. Empty in a story of one. */
  others: readonly OtherCharacter[];
}

/** Everyone in a story, as storage has them. */
export interface StoryPeople {
  story: Story;
  persona: Persona;
  /** The whole cast, by id. */
  characters: ReadonlyMap<string, Character>;
}

/** The story as one member of its cast sees it. */
export function castOf({ story, persona, characters }: StoryPeople, characterId: string): StoryCast {
  const others = story.cast
    .filter((member) => member.characterId !== characterId)
    .map((member) => ({ id: member.characterId, name: characters.get(member.characterId)!.name }));
  return { story, persona, character: characters.get(characterId)!, others };
}

/** What stands for somebody the cast no longer holds, which no story the app writes has. */
const NOBODY_KNOWN = "Someone";

/** The name of a message's author, or of whoever else memory names by id. */
export function nameOf(cast: StoryCast, person: string): string {
  if (person === USER) {
    return cast.persona.name;
  }
  if (person === cast.character.id) {
    return cast.character.name;
  }
  return cast.others.find(({ id }) => id === person)?.name ?? NOBODY_KNOWN;
}

/** Whether two names are the same, however a model cased or spaced one. */
export function isSameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Whom a model means by a name: {@link USER}, or a character's id, or nobody the story has. */
export function findPerson(cast: StoryCast, name: string): string | undefined {
  if (isSameName(name, cast.persona.name)) {
    return USER;
  }
  return [cast.character, ...cast.others].find((known) => isSameName(known.name, name))?.id;
}

/** Names in a sentence, as in "Ana, Mara, and Jo". The prompts are English, whatever the interface is in. */
export function joinNames(names: readonly string[], word: "and" | "or" = "and"): string {
  return new Intl.ListFormat("en", { type: word === "and" ? "conjunction" : "disjunction" }).format(names);
}
