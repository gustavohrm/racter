import { createStore, StoreError, type Store, type StoreDriver } from "@codenhub/store";

import { entryKey, listLatest } from "../memory/order";
import { isPinInForce, isPinnable } from "../memory/pins";
import { MemoryVersionSchema, START, type MemoryEntry, type MemoryVersion } from "../memory/schema";
import {
  BranchSchema,
  CharacterSchema,
  FIRST_BRANCH_ID,
  lastBranch,
  MessageSchema,
  ModelUseSchema,
  PersonaSchema,
  replyOf,
  settingsOf,
  StorySchema,
  type Branch,
  type BranchRef,
  type Message,
  type Story,
} from "../stories/schema";
import { StorageError } from "./errors";
import { checkBranch, checkId, checkMessage, checkStory, checkVersion } from "./ids";
import { FORMAT_VERSION, FormatSchema, SavedKeySchema } from "./schema";
import { createTree } from "./tree";
import type { BranchStart, Storage } from "./types";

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
  await deleteKeys(store, await store.keys());
}

async function deleteKeys<T>(store: Store<T>, keys: readonly string[]) {
  await Promise.all(keys.map((key) => store.delete(key)));
}

/** A story as one of its branches plays it. */
function tell(story: Story, branch: Branch): Story {
  const { id, personaId, title, scenario, lastBranchId, createdAt, updatedAt } = story;
  return {
    id,
    personaId,
    title,
    scenario,
    ...settingsOf(branch),
    ...(lastBranchId === undefined ? {} : { lastBranchId }),
    createdAt,
    updatedAt,
  };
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
    isFormatWritten = stored?.version === FORMAT_VERSION;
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

  /** A story's own branches, under `branch:<storyId>:`. */
  function branches(storyId: string) {
    return createStore({ driver, prefix: `branch:${checkId(storyId)}:`, schema: BranchSchema });
  }

  /** The first before the others, whose ids sort in the order they were made. */
  async function listBranches(storyId: string): Promise<Branch[]> {
    const kept = await listContents(branches(storyId), storyId);
    return [...kept.filter(({ id }) => id === FIRST_BRANCH_ID), ...kept.filter(({ id }) => id !== FIRST_BRANCH_ID)];
  }

  /** Everybody who plays in each story, in any of its branches. */
  async function listCasts(): Promise<{ id: string; cast: Set<string> }[]> {
    const all = createStore({ driver, prefix: "branch:", schema: BranchSchema });
    const [listed, { entries }] = await Promise.all([listRecords(stories), all.entries({ skipInvalid: true })]);
    return listed.map(({ id, cast }) => {
      const own = entries.flatMap(([key, branch]) => (key.startsWith(`${id}:`) ? branch.cast : []));
      return { id, cast: new Set([...cast, ...own].map(({ characterId }) => characterId)) };
    });
  }

  async function deleteStory(id: string) {
    // Hide the story first. A failed cleanup can leave orphans but never a visible, incomplete story.
    await stories.delete(checkId(id));
    await Promise.all([deleteContents(branches(id)), deleteContents(messages(id)), deleteContents(memory(id))]);
  }

  /** A story's messages in place, with its memory when what it follows matters. */
  async function readTree(storyId: string, versions?: readonly MemoryVersion[]) {
    const [read, kept] = await Promise.all([
      readContents(messages(storyId), storyId),
      listContents(branches(storyId), storyId),
    ]);
    const records = { messages: read.records, unreadable: read.unreadable, branches: kept, memory: versions };
    return { ...records, tree: createTree(records) };
  }

  async function discardFrom(storyId: string, messageId: string) {
    checkId(messageId);
    const store = memory(storyId);
    const versions = await listContents(store, storyId);
    const { tree, branches: kept } = await readTree(storyId, versions);
    const places = tree.placesFrom(messageId);
    const isDiscarded = ({ afterMessageId }: MemoryVersion) => places.has(afterMessageId);
    // What the user pinned stands on its own once the messages behind it change. An entry pinned before this message
    // keeps what they did to it since too, so what they unpinned or deleted does not come back.
    const branchIds = kept.length > 0 ? kept.map(({ id }) => id) : [FIRST_BRANCH_ID];
    const inForce = branchIds.flatMap((id) => listLatest(versions.filter(tree.path(id).holds)));
    const before = versions.filter((version) => !isDiscarded(version));
    const pinned = new Set([...inForce, ...before].filter(isPinInForce).map(entryKey));
    await deleteKeys(
      store,
      versions
        .filter((version) => isDiscarded(version) && !(version.source === "user" && pinned.has(entryKey(version))))
        .map(({ id }) => id),
    );
  }

  /** Gives the memory kept at a message about to be deleted another place, and has no pin name it any more. */
  async function detachMemory(storyId: string, messageId: string) {
    const store = memory(storyId);
    const versions = await listContents(store, storyId);
    const { messages: listed, branches: kept, tree } = await readTree(storyId, versions);
    const branchId = listed.find(({ id }) => id === messageId)?.branchId ?? FIRST_BRANCH_ID;
    const before = tree.before(messageId) ?? START;
    // A branch's first message comes after one that others share, where the branch's own id stands for its place.
    const place = branchId !== FIRST_BRANCH_ID && before < branchId ? branchId : before;
    const moving = versions.filter(({ afterMessageId }) => afterMessageId === messageId);
    const instead = new Map<string, MemoryVersion>();
    for (const version of moving) {
      const moved = { ...version, afterMessageId: place };
      for (const { id, through } of kept) {
        const path = tree.path(id);
        const start = [...through, id].find((own) => own > place);
        if (!start || path.holds(version) || !path.holds(moved)) {
          continue;
        }
        // This branch shares the new place and not the message, so it says at its own start what it knew instead.
        const known = versions.filter(
          (other) => entryKey(other) === entryKey(version) && other.afterMessageId < start && path.holds(other),
        );
        const stated = { ...(listLatest(known)[0] ?? { ...version, isDeleted: true }), afterMessageId: start };
        instead.set(`${version.id}-${start}`, { ...stated, id: `${version.id}-${start}` });
      }
    }
    await Promise.all([...instead.values()].map((version) => store.set(version.id, version)));
    const changed = versions.flatMap((version) => {
      const { entry, afterMessageId } = version;
      const isMoving = afterMessageId === messageId;
      const names = isPinnable(entry) && entry.messageIds?.includes(messageId);
      if (!isMoving && !names) {
        return [];
      }
      const messageIds = names ? entry.messageIds?.filter((id) => id !== messageId) : undefined;
      const detached = names ? ({ ...entry, messageIds } as MemoryEntry) : entry;
      return [{ ...version, afterMessageId: isMoving ? place : afterMessageId, entry: detached }];
    });
    await Promise.all(changed.map((version) => store.set(version.id, version)));
  }

  /** Deletes messages no branch shows, given in order, each after whatever follows it, with their memory. */
  async function deleteSpare(storyId: string, ids: readonly string[]) {
    const spare = new Set(ids);
    const versions = await listContents(memory(storyId), storyId);
    await deleteKeys(
      memory(storyId),
      versions.filter(({ afterMessageId }) => spare.has(afterMessageId)).map(({ id }) => id),
    );
    for (const id of spare) {
      // One at a time: a message left without the one before it would be read as following another.
      // oxlint-disable-next-line no-await-in-loop
      await messages(storyId).delete(id);
    }
  }

  async function deleteVersion(storyId: string, messageId: string): Promise<boolean> {
    checkId(messageId);
    const [{ tree }, { unreadable }] = await Promise.all([readTree(storyId), readContents(branches(storyId), storyId)]);
    if (unreadable.length > 0 || tree.branchesThrough(messageId).length > 0) {
      return false;
    }
    await deleteSpare(storyId, tree.withFollowing(messageId));
    return true;
  }

  async function deleteMessage(storyId: string, messageId: string) {
    // Memory goes first: a failure in between leaves memory behind the messages, which the next reply's
    // catch-up repairs (docs/specs/simulation.md), never memory of a message that no longer exists.
    await discardFrom(storyId, messageId);
    await detachMemory(storyId, messageId);
    const { messages: listed, branches: kept, tree } = await readTree(storyId);
    const before = tree.before(messageId);
    if ((await readContents(branches(storyId), storyId)).unreadable.length === 0) {
      await deleteSpare(storyId, tree.spareVersions(messageId));
    }
    // Then whatever names it, and last the message itself, so nothing is ever left without the ones before it.
    await Promise.all(
      listed
        .filter(({ parentId }) => parentId === messageId)
        .map(({ id }) =>
          messages(storyId).update(id, (current) => current && { ...current, parentId: before ?? null }),
        ),
    );
    await Promise.all(
      kept
        .filter(({ latestId, splitId }) => latestId === messageId || splitId === messageId)
        .map(({ id }) =>
          branches(storyId).update(
            id,
            (current) =>
              current && {
                ...current,
                latestId: current.latestId === messageId ? before : current.latestId,
                splitId: current.splitId === messageId ? before : current.splitId,
              },
          ),
        ),
    );
    await messages(storyId).delete(messageId);
  }

  async function putMessage(message: Message) {
    checkMessage(message);
    const { storyId, id, parentId, branchId = FIRST_BRANCH_ID } = message;
    await messages(storyId).set(id, message);
    // The message goes first: reading a branch follows the messages newer than the one it names as its latest.
    const store = branches(storyId);
    const isNext = (branch: Branch | undefined) => branch !== undefined && (branch.latestId ?? null) === parentId;
    if (isNext(await store.get(branchId))) {
      await store.update(branchId, (branch) => (branch && isNext(branch) ? { ...branch, latestId: id } : branch));
    }
  }

  async function getBranchStory({ storyId, branchId }: BranchRef): Promise<Story | undefined> {
    const [story, kept] = await Promise.all([getRecord(stories, storyId), listContents(branches(storyId), storyId)]);
    const branch = kept.find(({ id }) => id === branchId);
    if (!story || (!branch && (branchId !== FIRST_BRANCH_ID || kept.length > 0))) {
      return undefined;
    }
    return branch ? tell(story, branch) : story;
  }

  async function putBranchStory({ storyId, branchId }: BranchRef, story: Story) {
    checkStory(story);
    const [stored, known] = await Promise.all([stories.get(checkId(storyId)), getBranchStory({ storyId, branchId })]);
    if (stored && !known) {
      // Another tab deleted the branch while this one played it.
      return;
    }
    const isPlayed = !stored || story.updatedAt > stored.updatedAt;
    await branches(storyId).update(
      checkId(branchId),
      (branch) =>
        branch && {
          id: branch.id,
          storyId,
          name: branch.name,
          latestId: branch.latestId,
          splitId: branch.splitId,
          through: branch.through,
          ...settingsOf(story),
          createdAt: branch.createdAt,
          playedAt: isPlayed ? story.updatedAt : branch.playedAt,
        },
    );
    await stories.set(storyId, { ...story, lastBranchId: branchId === FIRST_BRANCH_ID ? undefined : branchId });
  }

  /** The record of the branch a story starts with, which it has none of until something has to be kept there. */
  function firstRecord(story: Story, latestId: string | undefined): Branch {
    return {
      id: FIRST_BRANCH_ID,
      storyId: story.id,
      name: "",
      latestId,
      through: [],
      ...settingsOf(story),
      createdAt: story.createdAt,
      playedAt: story.updatedAt,
    };
  }

  async function show(ref: BranchRef, messageId: string): Promise<boolean> {
    const { storyId, branchId } = ref;
    checkId(messageId);
    const [story, { tree, messages: listed }] = await Promise.all([getBranchStory(ref), readTree(storyId)]);
    if (!story || !listed.some(({ id }) => id === messageId)) {
      return false;
    }
    const line = tree.path(branchId).messages;
    const latestId = line.some(({ id }) => id === messageId) ? line.at(-1)?.id : messageId;
    await branches(storyId).update(branchId, (branch) =>
      branch ? { ...branch, latestId } : firstRecord(story, latestId),
    );
    return true;
  }

  async function rename({ storyId, branchId }: BranchRef, name: string): Promise<void> {
    await branches(storyId).update(checkId(branchId), (branch) => branch && { ...branch, name });
  }

  async function split(ref: BranchRef, start: BranchStart): Promise<Branch | undefined> {
    const { storyId, branchId } = ref;
    const [from, { tree, messages: listed, branches: kept }] = await Promise.all([
      getBranchStory(ref),
      readTree(storyId),
    ]);
    if (!from) {
      return undefined;
    }
    const line = tree.path(branchId).messages;
    const split = listed.find(({ id }) => id === start.splitId);
    if (start.splitId !== undefined && !(split && line.some((message) => replyOf(message) === replyOf(split)))) {
      return undefined;
    }
    const next = line[line.findIndex(({ id }) => id === split?.id) + 1]?.id;
    const reached = new Set(tree.path(branchId, split?.id).messages.map(replyOf));
    const isReached = (id: string, { id: splitId }: Message) => {
      if (line.some((message) => message.id === splitId)) {
        return next === undefined || id < next;
      }
      // A version the branch does not show is reached through what led to the one it does.
      const from = listed.find((message) => message.id === kept.find((branch) => branch.id === id)?.splitId);
      return from ? reached.has(replyOf(from)) : id < splitId;
    };
    const source = kept.find(({ id }) => id === branchId);
    const starts = source && branchId !== FIRST_BRANCH_ID ? [...source.through, branchId] : [];
    const branch: Branch = {
      id: start.id,
      storyId,
      name: start.name,
      latestId: start.splitId,
      splitId: start.splitId,
      // Those the path reaches before the split, whose corrections are part of what the new branch remembers.
      through: split ? starts.filter((id) => isReached(id, split)) : [],
      ...settingsOf(start.settings),
      createdAt: start.createdAt,
      playedAt: start.createdAt,
    };
    checkBranch(branch);
    if (kept.length === 0) {
      // First, since a story with any branch kept is one whose first was deleted, unless it is among them.
      await branches(storyId).set(FIRST_BRANCH_ID, firstRecord(from, line.at(-1)?.id));
    }
    await branches(storyId).set(branch.id, branch);
    return branch;
  }

  async function listOwn({ storyId, branchId }: BranchRef): Promise<string[]> {
    const [{ messages: listed, unreadable, branches: kept }, { unreadable: unknown }] = await Promise.all([
      readTree(storyId),
      readContents(branches(storyId), storyId),
    ]);
    const others = kept.filter(({ id }) => id !== branchId);
    return others.length === kept.length || others.length === 0
      ? []
      : createTree({ messages: listed, unreadable, branches: others }).unused(unknown);
  }

  async function deleteBranch({ storyId, branchId }: BranchRef): Promise<boolean> {
    const store = branches(storyId);
    const [versions, { messages: listed, unreadable, branches: kept }, { unreadable: unknown }] = await Promise.all([
      listContents(memory(storyId), storyId),
      readTree(storyId),
      readContents(store, storyId),
    ]);
    const others = kept.filter(({ id }) => id !== checkId(branchId));
    if (others.length === 0) {
      return false;
    }
    const story = await stories.get(storyId);
    const next = others.reduce((latest, branch) => (branch.playedAt > latest.playedAt ? branch : latest));
    if (story && lastBranch(story).branchId === branchId) {
      // First, so the story never opens on a branch that is gone.
      await putBranchStory({ storyId, branchId: next.id }, tell(story, next));
    }
    const starts = new Set(others.flatMap(({ id, through }) => [id, ...through]));
    if (!starts.has(branchId) && unknown.length === 0) {
      // Before the branch itself: nothing else says that what was remembered right after its split is its own.
      await deleteKeys(
        memory(storyId),
        versions.filter(({ afterMessageId }) => afterMessageId === branchId).map(({ id }) => id),
      );
    }
    await store.delete(branchId);
    const unused = new Set(createTree({ messages: listed, unreadable, branches: others }).unused(unknown));
    await deleteKeys(
      memory(storyId),
      versions.filter(({ afterMessageId }) => unused.has(afterMessageId)).map(({ id }) => id),
    );
    await deleteKeys(messages(storyId), [...unused]);
    return true;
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
        const played = (await listCasts()).filter(({ cast }) => cast.has(id));
        const shared = played.filter(({ cast }) => cast.size > 1);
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
        checkStory(story);
        await stories.set(story.id, story);
      },
      delete: deleteStory,
      listUnreadable: () => listUnreadable(stories),
    }),
    branches: checked<Storage["branches"]>({
      list: listBranches,
      getStory: getBranchStory,
      putStory: putBranchStory,
      split,
      show,
      rename,
      async listThrough(storyId, messageId) {
        return (await readTree(storyId)).tree.branchesThrough(messageId);
      },
      listOwn,
      async put(branch) {
        checkBranch(branch);
        await branches(branch.storyId).set(branch.id, branch);
      },
      delete: deleteBranch,
      async listUnreadable(storyId) {
        return (await readContents(branches(storyId), storyId)).unreadable;
      },
    }),
    messages: checked<Storage["messages"]>({
      async list({ storyId, branchId, upTo }) {
        return (await readTree(storyId)).tree.path(branchId, upTo).messages;
      },
      listAll: (storyId) => listContents(messages(storyId), storyId),
      put: putMessage,
      delete: deleteMessage,
      deleteVersion,
      async listUnreadable(storyId) {
        return (await readContents(messages(storyId), storyId)).unreadable;
      },
    }),
    memory: checked<Storage["memory"]>({
      async list({ storyId, branchId, upTo }, characterId) {
        const versions = await listContents(memory(storyId), storyId);
        const path = (await readTree(storyId, versions)).tree.path(branchId, upTo);
        if (characterId !== undefined) {
          checkId(characterId);
        }
        return versions.filter(
          (version) => (characterId === undefined || version.characterId === characterId) && path.holds(version),
        );
      },
      listAll: (storyId) => listContents(memory(storyId), storyId),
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
