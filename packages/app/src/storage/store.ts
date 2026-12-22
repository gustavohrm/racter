import { createStore, StoreError, type Store, type StoreDriver } from "@codenhub/store";

import { MemoryVersionSchema, type MemoryVersion } from "../memory/schema";
import { CharacterSchema, MessageSchema, ModelUseSchema, PersonaSchema, StorySchema } from "../stories/schema";
import { SavedKeySchema } from "./schema";
import type { Storage } from "./types";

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

async function listRecords<T extends { id: string }>(store: Store<T>): Promise<T[]> {
  const { entries } = await store.entries({ skipInvalid: true });
  // A misplaced record could otherwise direct a cascade at a different story.
  return entries.flatMap(([key, record]) => (record.id === key && !key.includes(":") ? [record] : []));
}

async function listContents<T extends { storyId: string; id: string }>(store: Store<T>, storyId: string): Promise<T[]> {
  const keys = await store.keys();
  const { values } = await store.getMany(keys, { skipInvalid: true });
  return values.filter(
    (record, index): record is T =>
      record !== undefined && record.storyId === storyId && record.id === keys[index] && !record.id.includes(":"),
  );
}

async function deleteContents<T>(store: Store<T>) {
  const keys = await store.keys();
  await Promise.all(keys.map((key) => store.delete(key)));
}

/**
 * Stores Racter's records on a shared driver and validates them on read.
 *
 * @param options - The driver for all records in this storage instance.
 * @returns Storage whose lists omit invalid records without changing them.
 * @throws TypeError - Operations reject Racter ids containing the key separator `:`.
 * @throws StoreError - Operations reject failed reads and writes, including individual reads of invalid records.
 */
export function createStoreStorage({ driver }: { driver: StoreDriver }): Storage {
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
    characters: {
      get: (id) => getRecord(characters, id),
      async list() {
        return (await listRecords(characters)).sort(compareNames);
      },
      async put(character) {
        await characters.set(checkId(character.id), character);
      },
      async delete(id) {
        checkId(id);
        const records = await listRecords(stories);
        await Promise.all(records.filter((story) => story.characterId === id).map((story) => deleteStory(story.id)));
        // Keep the character for any story still visible if a delete fails.
        await characters.delete(id);
      },
    },
    personas: {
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
    },
    stories: {
      get: (id) => getRecord(stories, id),
      async list() {
        return (await listRecords(stories)).sort((a, b) => b.updatedAt - a.updatedAt || compareText(a.id, b.id));
      },
      async put(story) {
        checkId(story.characterId);
        checkId(story.personaId);
        await stories.set(checkId(story.id), story);
      },
      delete: deleteStory,
    },
    messages: {
      async list(storyId) {
        return listContents(messages(storyId), storyId);
      },
      async put(message) {
        await messages(message.storyId).set(checkId(message.id), message);
      },
      async delete(storyId, messageId) {
        // Memory goes first: a failure in between leaves memory behind the messages, which the next reply's
        // catch-up repairs (docs/specs/simulation.md), never memory of a message that no longer exists.
        await discardFrom(storyId, checkId(messageId));
        await messages(storyId).delete(messageId);
      },
    },
    memory: {
      async list(storyId) {
        return listContents(memory(storyId), storyId);
      },
      async add(versions) {
        versions.forEach(checkVersion);
        await Promise.all(versions.map((version) => memory(version.storyId).set(version.id, version)));
      },
      discardFrom,
    },
    uses: {
      get: (id) => getRecord(uses, id),
      async list() {
        return (await listRecords(uses)).sort((a, b) => a.at - b.at || compareText(a.id, b.id));
      },
      async put(use) {
        await uses.set(checkId(use.id), use);
      },
    },
    keys: {
      get: (provider) => keys.get(provider),
      put: (key) => keys.set(key.provider, key),
      delete: (provider) => keys.delete(provider),
    },
  };
}
