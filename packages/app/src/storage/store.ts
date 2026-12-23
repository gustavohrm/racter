import { createStore, StoreError, type Store, type StoreDriver } from "@codenhub/store";

import { MemoryVersionSchema, type MemoryVersion } from "../memory/schema";
import { CharacterSchema, MessageSchema, ModelUseSchema, PersonaSchema, StorySchema } from "../stories/schema";
import { StorageError } from "./errors";
import { FormatSchema, SavedKeySchema } from "./schema";
import type { Storage } from "./types";

/**
 * The version of the format everything here is stored in. A change that would make an older record fail its
 * schema raises it, and comes with the step that upgrades one, as docs/architecture.md#storage describes.
 */
const FORMAT_VERSION = 1;
const FORMAT_PREFIX = "meta:";
const FORMAT_KEY = "format";

// Match Store.keys(): UTF-16 code units, independent of the user's locale.
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

interface NamedRecord {
  id: string;
  name: string;
}

function compareNames(a: NamedRecord, b: NamedRecord): number {
  return compareText(a.name, b.name) || compareText(a.id, b.id);
}

function checkId(id: string): string {
  if (id.includes(":")) {
    throw new TypeError("A storage id cannot contain a colon.");
  }
  return id;
}

function checkVersion(version: MemoryVersion) {
  checkId(version.id);
  checkId(version.storyId);
  checkId(version.afterMessageId);
  checkId(version.entryId);
  checkId(version.characterId ?? "");
  const { entry } = version;
  if (entry.kind === "summary") {
    checkId(entry.throughMessageId);
  } else if (entry.kind === "episode") {
    entry.messageIds.forEach(checkId);
  } else if (entry.kind === "belief") {
    entry.episodeIds.forEach(checkId);
  }
}

async function getRecord<T extends { id: string }>(store: Store<T>, id: string) {
  const record = await store.get(checkId(id));
  if (record && record.id !== id) {
    throw new StoreError("store.invalid_value");
  }
  return record;
}

/** Records as they were read: those that can be used, and the ids of those that cannot. */
interface Reading<T> {
  records: T[];
  unreadable: string[];
}

async function readRecords<T extends { id: string }>(store: Store<T>): Promise<Reading<T>> {
  const { entries, invalid } = await store.entries({ skipInvalid: true });
  // A misplaced record could otherwise direct a cascade at a different story.
  const isPlaced = ([key, record]: [string, T]) => record.id === key && !key.includes(":");
  const misplaced = entries.filter((entry) => !isPlaced(entry)).map(([key]) => key);
  return {
    records: entries.filter(isPlaced).map(([, record]) => record),
    unreadable: [...misplaced, ...invalid.map(({ key }) => key)].sort(compareText),
  };
}

async function listRecords<T extends { id: string }>(store: Store<T>): Promise<T[]> {
  return (await readRecords(store)).records;
}

async function listUnreadable<T extends { id: string }>(store: Store<T>): Promise<string[]> {
  return (await readRecords(store)).unreadable;
}

async function readContents<T extends { storyId: string; id: string }>(
  store: Store<T>,
  storyId: string,
): Promise<Reading<T>> {
  const keys = await store.keys();
  const { values, invalid } = await store.getMany(keys, { skipInvalid: true });
  const records: T[] = [];
  const unreadable = invalid.map(({ key }) => key);
  for (const [index, record] of values.entries()) {
    // One deleted since the keys were read is neither.
    if (!record) {
      continue;
    }
    if (record.storyId === storyId && record.id === keys[index] && !record.id.includes(":")) {
      records.push(record);
    } else {
      unreadable.push(keys[index]!);
    }
  }
  return { records, unreadable: unreadable.sort(compareText) };
}

async function listContents<T extends { storyId: string; id: string }>(store: Store<T>, storyId: string): Promise<T[]> {
  return (await readContents(store, storyId)).records;
}

async function deleteContents<T>(store: Store<T>) {
  const keys = await store.keys();
  await Promise.all(keys.map((key) => store.delete(key)));
}

/**
 * Stores Racter's records on a shared driver and validates them on read.
 *
 * @param options - The driver for all records in this storage instance.
 * @returns Storage whose lists omit invalid records without changing them, and which reports them on their own.
 * @throws TypeError - Operations reject Racter ids containing the key separator `:`.
 * @throws StorageError - Operations reject, without doing anything, once a newer Racter has written the storage.
 * @throws StoreError - Operations reject failed reads and writes, including individual reads of invalid records.
 */
export function createStoreStorage({ driver: given }: { driver: StoreDriver }): Storage {
  const format = createStore({ driver: given, prefix: FORMAT_PREFIX, schema: FormatSchema });
  let isFormatWritten = false;
  // The version goes in before the first record, so no record is ever stored without it.
  const driver: StoreDriver = {
    ...given,
    async set(key, value, options) {
      if (!isFormatWritten) {
        await given.set(FORMAT_PREFIX + FORMAT_KEY, JSON.stringify({ version: FORMAT_VERSION }));
        isFormatWritten = true;
      }
      await given.set(key, value, options);
    },
  };

  /**
   * Checks the version before every operation, not once: a newer Racter can open in another tab at any moment,
   * and this one must not write old records among the upgraded ones.
   */
  async function checkFormat() {
    const stored = await format.get(FORMAT_KEY);
    isFormatWritten = stored !== undefined;
    if (stored && stored.version > FORMAT_VERSION) {
      throw new StorageError("storage.newer-format");
    }
  }

  function checked<TRecords extends object>(records: TRecords): TRecords {
    const methods = Object.entries(records).map(([name, method]) => [
      name,
      async (...args: unknown[]) => {
        await checkFormat();
        return method(...args);
      },
    ]);
    return Object.fromEntries(methods) as TRecords;
  }

  const characters = createStore({ driver, prefix: "character:", schema: CharacterSchema });
  const personas = createStore({ driver, prefix: "persona:", schema: PersonaSchema });
  const stories = createStore({ driver, prefix: "story:", schema: StorySchema });
  const uses = createStore({ driver, prefix: "model-use:", schema: ModelUseSchema });
  const keys = createStore({ driver, prefix: "key:", schema: SavedKeySchema });

  function messages(storyId: string) {
    return createStore({ driver, prefix: `message:${checkId(storyId)}:`, schema: MessageSchema });
  }

  function memory(storyId: string) {
    return createStore({ driver, prefix: `memory:${checkId(storyId)}:`, schema: MemoryVersionSchema });
  }

  async function deleteStory(id: string) {
    // Hide the story first. A failed cleanup can leave orphans but never a visible, incomplete story.
    await stories.delete(checkId(id));
    await Promise.all([deleteContents(messages(id)), deleteContents(memory(id))]);
  }

  async function discardFrom(storyId: string, messageId: string) {
    checkId(messageId);
    const store = memory(storyId);
    const versions = await listContents(store, storyId);
    await Promise.all(
      versions.filter((version) => version.afterMessageId >= messageId).map((version) => store.delete(version.id)),
    );
  }

  return {
    characters: checked<Storage["characters"]>({
      get: (id) => getRecord(characters, id),
      async list() {
        return (await listRecords(characters)).sort(compareNames);
      },
      async put(character) {
        await characters.set(checkId(character.id), character);
      },
      async delete(id) {
        checkId(id);
        const played = (await listRecords(stories)).filter(({ cast }) =>
          cast.some(({ characterId }) => characterId === id),
        );
        const shared = played.filter(({ cast }) => cast.length > 1);
        if (shared.length > 0) {
          return { status: "in-use", storyIds: shared.map((story) => story.id).sort(compareText) };
        }
        await Promise.all(played.map((story) => deleteStory(story.id)));
        // Keep the character for any story still visible if a delete fails.
        await characters.delete(id);
        return { status: "deleted" };
      },
      listUnreadable: () => listUnreadable(characters),
    }),
    personas: checked<Storage["personas"]>({
      get: (id) => getRecord(personas, id),
      async list() {
        return (await listRecords(personas)).sort(compareNames);
      },
      async put(persona) {
        // Only clear the old default after the replacement has been saved.
        await personas.set(checkId(persona.id), persona);
        if (persona.isDefault) {
          const records = await listRecords(personas);
          const others = records.filter((other) => other.id !== persona.id && other.isDefault);
          // An edit since the list was read must survive clearing the flag.
          await Promise.all(
            others.map(({ id }) => personas.update(id, (current) => current && { ...current, isDefault: false })),
          );
        }
      },
      async delete(id) {
        checkId(id);
        const records = await listRecords(stories);
        const storyIds = records
          .filter((story) => story.personaId === id)
          .map((story) => story.id)
          .sort(compareText);
        if (storyIds.length) {
          return { status: "in-use", storyIds };
        }
        await personas.delete(id);
        return { status: "deleted" };
      },
      listUnreadable: () => listUnreadable(personas),
    }),
    stories: checked<Storage["stories"]>({
      get: (id) => getRecord(stories, id),
      async list() {
        return (await listRecords(stories)).sort((a, b) => b.updatedAt - a.updatedAt || compareText(a.id, b.id));
      },
      async put(story) {
        story.cast.forEach(({ characterId }) => checkId(characterId));
        checkId(story.personaId);
        await stories.set(checkId(story.id), story);
      },
      delete: deleteStory,
      listUnreadable: () => listUnreadable(stories),
    }),
    messages: checked<Storage["messages"]>({
      async list(storyId) {
        return listContents(messages(storyId), storyId);
      },
      async put(message) {
        checkId(message.author);
        message.heardBy.forEach(checkId);
        await messages(message.storyId).set(checkId(message.id), message);
      },
      async delete(storyId, messageId) {
        // Memory goes first: a failure in between leaves memory behind the messages, which the next reply's
        // catch-up repairs (docs/specs/simulation.md), never memory of a message that no longer exists.
        await discardFrom(storyId, checkId(messageId));
        await messages(storyId).delete(messageId);
      },
      async listUnreadable(storyId) {
        return (await readContents(messages(storyId), storyId)).unreadable;
      },
    }),
    memory: checked<Storage["memory"]>({
      async list(storyId, characterId) {
        const versions = await listContents(memory(storyId), storyId);
        if (characterId === undefined) {
          return versions;
        }
        checkId(characterId);
        return versions.filter((version) => version.characterId === undefined || version.characterId === characterId);
      },
      async add(versions) {
        versions.forEach(checkVersion);
        await Promise.all(versions.map((version) => memory(version.storyId).set(version.id, version)));
      },
      discardFrom,
      async listUnreadable(storyId) {
        return (await readContents(memory(storyId), storyId)).unreadable;
      },
    }),
    uses: checked<Storage["uses"]>({
      get: (id) => getRecord(uses, id),
      async list() {
        return (await listRecords(uses)).sort((a, b) => a.at - b.at || compareText(a.id, b.id));
      },
      async put(use) {
        await uses.set(checkId(use.id), use);
      },
      listUnreadable: () => listUnreadable(uses),
    }),
    keys: checked<Storage["keys"]>({
      get: (provider) => keys.get(provider),
      put: (key) => keys.set(key.provider, key),
      delete: (provider) => keys.delete(provider),
    }),
  };
}
