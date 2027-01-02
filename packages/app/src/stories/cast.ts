import { CAST_MAX, type CastMember, type Character, type Persona } from "./schema";

/*
 * Who may be in a story's cast, as docs/specs/casts.md#the-cast sets it: at most `CAST_MAX`, nobody twice, no
 * name shared with each other or the persona, and nobody ever removed, only set aside.
 */

/** The characters who take part now, by id, in the order they joined. */
export function listActive(cast: readonly CastMember[]): string[] {
  return cast.filter(({ isSetAside }) => !isSetAside).map(({ characterId }) => characterId);
}

/** Whether a character is in the cast and not set aside. */
export function isActive(cast: readonly CastMember[], characterId: string): boolean {
  return cast.some((member) => member.characterId === characterId && !member.isSetAside);
}

/** The cast with a character added, or the same cast when they are in it already or it is full. */
export function addMember(cast: CastMember[], characterId: string): CastMember[] {
  return cast.length >= CAST_MAX || cast.some((member) => member.characterId === characterId)
    ? cast
    : [...cast, { characterId }];
}

/** The cast with a character set aside or brought back, or the same cast when nobody would be left to answer. */
export function setMemberAside(cast: CastMember[], characterId: string, isSetAside: boolean): CastMember[] {
  const change = ({ isSetAside: _, ...member }: CastMember): CastMember =>
    isSetAside ? { ...member, isSetAside } : member;
  const next = cast.map((member) => (member.characterId === characterId ? change(member) : member));
  return listActive(next).length > 0 ? next : cast;
}

/** A name as the model could confuse it with another. */
function comparable(name: string): string {
  return name.trim().toLowerCase();
}

/** Whether two names are the same to the model, however they are capitalized. */
export function isSameName(one: string, other: string): boolean {
  return comparable(one) === comparable(other);
}

/** The characters who could join a cast, given by id: not in it, and with a name nobody in the story has. */
export function listJoinable({
  cast,
  characters,
  persona,
}: {
  cast: readonly string[];
  characters: readonly Character[];
  persona: Persona | undefined;
}): Character[] {
  if (cast.length >= CAST_MAX) {
    return [];
  }
  const taken = new Set(characters.filter(({ id }) => cast.includes(id)).map(({ name }) => comparable(name)));
  if (persona) {
    taken.add(comparable(persona.name));
  }
  return characters.filter(({ id, name }) => !cast.includes(id) && !taken.has(comparable(name)));
}
