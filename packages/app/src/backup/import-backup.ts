import type { IdSource } from "../ids";
import type { Preferences } from "../preferences";
import type { Storage } from "../storage/types";
import type { Branch, Message, Story } from "../stories/schema";
import type { Backup, StoryContents } from "./format";
import { renamePeople } from "./rename-people";

type Library = Pick<Storage, "characters" | "personas" | "stories" | "branches" | "messages" | "memory" | "uses">;

/** What an import did. */
export interface ImportResult {
  /** How many of each came in, copies among them. */
  stories: number;
  characters: number;
  personas: number;
  /** How many came in beside a different one that was there. */
  copies: number;
  /** How many stories, characters, and personas were there already. */
  skipped: number;
}

/**
 * Brings in what a file holds beside what is there, which it never changes or deletes: a record that is there
 * already is skipped, and one that differs from it comes in as a copy, under an id of its own.
 *
 * @param backup - What `readBackup` returned.
 * @throws A `StoreError` when the browser cannot read or write, such as when it is full. What came in before
 * stays, never a story in part, and importing the file again brings in the rest.
 */
export async function importBackup(
  { storage, preferences, ids }: { storage: Library; preferences: Preferences; ids: IdSource },
  backup: Backup,
): Promise<ImportResult> {
  const characters = await place(backup.characters, storage.characters, ids);
  const personas = await place(backup.personas, storage.personas, ids);

  await Promise.all(characters.added.map(({ id, record }) => storage.characters.put({ ...record, id })));
  const hasDefault = personas.stored.some(({ isDefault }) => isDefault);
  const defaultPersona = hasDefault ? undefined : personas.added.find(({ record }) => record.isDefault);
  await Promise.all(
    personas.added.map((persona) =>
      storage.personas.put({ ...persona.record, id: persona.id, isDefault: persona === defaultPersona }),
    ),
  );

  const [stored, unreadable] = await Promise.all([storage.stories.list(), storage.stories.listUnreadable()]);
  const taken = new Set([...stored.map(({ id }) => id), ...unreadable]);
  let stories = 0;
  let copies = characters.copies + personas.copies;
  for (const given of backup.stories) {
    const contents = renamePeople(given, { characters: characters.ids, personas: personas.ids });
    // As it was written first: a story whose character was only edited since is still the same story.
    const own = stored.filter(({ id }) => id === given.story.id);
    // One story after another, so a full browser stops at a whole number of them.
    // oxlint-disable-next-line no-await-in-loop
    if ((await hasStory(storage, own, given)) || (await hasStory(storage, stored, contents))) {
      continue;
    }
    const isCopy = taken.has(given.story.id);
    // oxlint-disable-next-line no-await-in-loop
    await writeStory(storage, isCopy ? ids() : given.story.id, contents);
    stories += 1;
    copies += isCopy ? 1 : 0;
  }

  // What a model did happened once, so one that is there is never copied, even when it was marked since.
  const known = new Set([...(await storage.uses.list()).map(({ id }) => id), ...(await storage.uses.listUnreadable())]);
  await Promise.all(backup.uses.filter(({ id }) => !known.has(id)).map((use) => storage.uses.put(use)));
  await fillPreferences(preferences, backup.preferences);

  const added = { stories, characters: characters.added.length, personas: personas.added.length };
  const given = backup.stories.length + backup.characters.length + backup.personas.length;
  return { ...added, copies, skipped: given - added.stories - added.characters - added.personas };
}

interface Placement<T> {
  /** What was there before. */
  stored: T[];
  /** Those to write, each under the id it gets. */
  added: { id: string; record: T }[];
  copies: number;
  /** The id each one of the file is found under, once it is in. */
  ids: Map<string, string>;
}

/** Works out where each character or persona goes: where it is already, under its own id, or under a new one. */
async function place<T extends { id: string }>(
  given: readonly T[],
  records: { list(): Promise<T[]>; listUnreadable(): Promise<string[]> },
  ids: IdSource,
): Promise<Placement<T>> {
  const [stored, unreadable] = await Promise.all([records.list(), records.listUnreadable()]);
  const texts = new Map(stored.map((record) => [record.id, textOf(record)]));
  const idsByText = new Map([...texts].map(([id, text]) => [text, id]));
  const taken = new Set([...texts.keys(), ...unreadable]);
  const placement: Placement<T> = { stored, added: [], copies: 0, ids: new Map() };
  for (const record of given) {
    const text = textOf(record);
    let id = record.id;
    if (taken.has(id) && texts.get(id) !== text) {
      const copy = idsByText.get(text);
      id = copy ?? ids();
      placement.copies += copy === undefined ? 1 : 0;
    }
    if (!taken.has(id)) {
      placement.added.push({ id, record });
    }
    placement.ids.set(record.id, id);
  }
  return placement;
}

/**
 * A record as text to compare: whatever the order of its keys, and without what an import may change, its id and
 * whether it is the default persona.
 */
function textOf(record: object): string {
  return JSON.stringify({ ...record, id: undefined, isDefault: undefined }, (_, value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
}

/** Whether one of these stories is the same as the given one in everything but its id. */
async function hasStory(storage: Library, candidates: readonly Story[], given: StoryContents): Promise<boolean> {
  const text = textOf(given.story);
  const contents = textOfContents(given);
  for (const { id } of candidates.filter((story) => textOf(story) === text)) {
    // Only a story with the same record gets here, which is one or none.
    // oxlint-disable-next-line no-await-in-loop
    const [branches, messages, memory] = await Promise.all([
      storage.branches.list(id),
      storage.messages.listAll(id),
      storage.memory.listAll(id),
    ]);
    if (textOfContents({ branches, messages, memory }) === contents) {
      return true;
    }
  }
  return false;
}

function textOfContents({ branches = [], messages, memory }: Omit<StoryContents, "story">): string {
  const latest = new Map<string, string>();
  const versions: string[] = [];
  for (const version of memory.toSorted(byId)) {
    const text = textOf({ ...version, storyId: undefined, createdAt: undefined, embedding: undefined });
    const entry = JSON.stringify([version.characterId, version.entryId]);
    // Computing vectors again used to repeat each version with a new one, which changed nothing in it.
    if (latest.get(entry) !== text) {
      versions.push(text);
      latest.set(entry, text);
    }
  }
  const textOfEach = (records: readonly (Branch | Message)[]) =>
    records.toSorted(byId).map((record) => [record.id, textOf({ ...record, storyId: undefined })]);
  return JSON.stringify([textOfEach(branches), textOfEach(messages), versions]);
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

async function writeStory(storage: Library, id: string, { story, branches = [], messages, memory }: StoryContents) {
  // No story has this id. What one deleted halfway left behind would otherwise become part of this one.
  await storage.stories.delete(id);
  try {
    await Promise.all(messages.map((message) => storage.messages.put({ ...message, storyId: id })));
    await storage.memory.add(memory.map((version) => ({ ...version, storyId: id })));
    await Promise.all(branches.map((branch) => storage.branches.put({ ...branch, storyId: id })));
    // Last, so that a story is never listed with parts missing.
    await storage.stories.put({ ...story, id });
  } catch (error) {
    try {
      await storage.stories.delete(id);
    } catch {
      // Nothing lists what is left, and the next import of the story clears it. Why the write failed matters more.
    }
    throw error;
  }
}

async function fillPreferences(preferences: Preferences, given: Backup["preferences"]) {
  if (given.nextModelId !== undefined && (await preferences.getNextModelId()) === undefined) {
    await preferences.setNextModelId(given.nextModelId);
  }
  if (given.favoriteModelIds.length > 0 && (await preferences.getFavoriteModelIds()).length === 0) {
    await preferences.setFavoriteModelIds(given.favoriteModelIds);
  }
}
