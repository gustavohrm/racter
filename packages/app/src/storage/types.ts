import type { MemoryVersion } from "../memory/schema";
import type { Character, Message, ModelUse, Persona, Story } from "../stories/schema";

/*
 * The storage contract: everything Racter keeps about characters, personas, stories, and the provider key.
 * docs/specs/stories.md#contract states its rules, and `describeStorageContract` in ./contract.ts tests them
 * for every implementation.
 *
 * Every method returns a copy: changing a returned object never changes what is stored. Getting or deleting
 * what does not exist is not an error. Storing a record with an id already stored replaces it.
 *
 * When what is stored was written by a newer Racter than this one, every method rejects with a `StorageError`
 * of code `storage.newer-format` and changes nothing, as docs/architecture.md#storage describes.
 */

/** The characters the model plays. */
export interface CharacterRecords {
  /** Every character, by name, ties broken by id. */
  list(): Promise<Character[]>;
  /** @returns The character, or `undefined` when none has that id. */
  get(id: string): Promise<Character | undefined>;
  put(character: Character): Promise<void>;
  /**
   * Deletes the character and every story it is alone in, unless it shares a story with others.
   *
   * @returns `in-use`, with the ids of the stories it shares, when it was refused, and nothing was deleted.
   *
   * @remarks
   * Its stories go first, each as {@link StoryRecords.delete} deletes one, and the character last, so a
   * failure in between leaves a character with fewer stories, never a story whose character is gone. Deleting
   * again finishes the job.
   */
  delete(id: string): Promise<Deletion>;
  /** The ids of characters that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(): Promise<string[]>;
}

/** What deleting a character or a persona did. */
export type Deletion = { status: "deleted" } | { status: "in-use"; storyIds: string[] };

/** The personas the user plays. */
export interface PersonaRecords {
  /** Every persona, by name, ties broken by id. */
  list(): Promise<Persona[]>;
  /** @returns The persona, or `undefined` when none has that id. */
  get(id: string): Promise<Persona | undefined>;
  /** Stores the persona; one stored with `isDefault: true` clears it on every other persona. */
  put(persona: Persona): Promise<void>;
  /**
   * Deletes the persona, unless a story uses it.
   *
   * @returns `in-use`, with the ids of the stories that use it, when it was refused; losing a persona must
   * never delete a story.
   */
  delete(id: string): Promise<Deletion>;
  /** The ids of personas that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(): Promise<string[]>;
}

/** Stories, and the messages and memory under each. */
export interface StoryRecords {
  /** Every story, most recently played first, ties broken by id. */
  list(): Promise<Story[]>;
  /** @returns The story, or `undefined` when none has that id. */
  get(id: string): Promise<Story | undefined>;
  put(story: Story): Promise<void>;
  /**
   * Deletes the story, then its messages and memory.
   *
   * @remarks
   * The story's own record goes first, so a failure in between leaves records no story points to, never a
   * story with parts missing. A story that cannot be read is deleted the same way.
   */
  delete(id: string): Promise<void>;
  /** The ids of stories that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(): Promise<string[]>;
}

/** The messages of each story. */
export interface MessageRecords {
  /** The story's messages, oldest first, ties broken by id. Never another story's. */
  list(storyId: string): Promise<Message[]>;
  put(message: Message): Promise<void>;
  /**
   * Deletes one message, and every memory version written after it or any later message.
   *
   * @remarks
   * The story's other messages stay. Rebuilding memory from that point is the reply pipeline's job.
   */
  delete(storyId: string, messageId: string): Promise<void>;
  /** The ids of the story's messages that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(storyId: string): Promise<string[]>;
}

/** The memory versions of each story. Versions are added, never rewritten. */
export interface MemoryRecords {
  /**
   * The story's memory versions, in the order they were written, which their ids sort in.
   *
   * @param characterId - Lists what this character remembers, and what belongs to the story, without what the
   * others remember. Left out, lists it all.
   */
  list(storyId: string, characterId?: string): Promise<MemoryVersion[]>;
  /** Adds versions, which may belong to different stories. */
  add(versions: readonly MemoryVersion[]): Promise<void>;
  /** Discards every version of the story written after the given message or any later one. */
  discardFrom(storyId: string, messageId: string): Promise<void>;
  /** The ids of the story's versions that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(storyId: string): Promise<string[]>;
}

/** What each model did, which the Models page counts. Deleting a story or a character never touches these. */
export interface ModelUseRecords {
  /** Every use, oldest first, ties broken by id. */
  list(): Promise<ModelUse[]>;
  /** @returns The use, or `undefined` when none has that id. */
  get(id: string): Promise<ModelUse | undefined>;
  put(use: ModelUse): Promise<void>;
  /** The ids of uses that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(): Promise<string[]>;
}

/** The providers Racter can store a key for. */
export type KeyProvider = "openrouter";

export interface SavedKey {
  provider: KeyProvider;
  /** The key itself. It never reaches a log, an error, or the screen. */
  key: string;
  addedAt: number;
}

/** The one key per provider, as docs/guidelines/security.md#api-keys stores it. */
export interface KeyRecords {
  /** @returns The saved key, or `undefined` when there is none. */
  get(provider: KeyProvider): Promise<SavedKey | undefined>;
  put(key: SavedKey): Promise<void>;
  delete(provider: KeyProvider): Promise<void>;
}

/** Everything Racter keeps in the browser, apart from preferences. */
export interface Storage {
  characters: CharacterRecords;
  personas: PersonaRecords;
  stories: StoryRecords;
  messages: MessageRecords;
  memory: MemoryRecords;
  uses: ModelUseRecords;
  keys: KeyRecords;
}
