import type { MemoryVersion } from "../memory/schema";
import type { Branch, BranchRef, Character, LineRef, Message, ModelUse, Persona, Story } from "../stories/schema";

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
   * Deletes the character and every story it is alone in, unless it shares a story with others, in any branch.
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
   * Deletes the story, then its branches, messages, and memory.
   *
   * @remarks
   * The story's own record goes first, so a failure in between leaves records no story points to, never a
   * story with parts missing. A story that cannot be read is deleted the same way.
   */
  delete(id: string): Promise<void>;
  /** The ids of stories that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(): Promise<string[]>;
}

/** What makes a branch, besides the one it splits off from. */
export interface BranchStart {
  /** Sorts after everything the other branch holds. */
  id: string;
  name: string;
  /**
   * The message it splits off at, which both share, or another version of a reply that one shows. Left out, it
   * splits off before the first, and shares none.
   */
  splitId?: string;
  /** How it is played: its cast, its model, and the rest {@link BranchRecords.putStory} keeps apart. */
  settings: Story;
  createdAt: number;
}

/**
 * The courses a story takes, as docs/specs/branches.md describes. A story nobody branched has one, made of its
 * own record, and nothing here to list.
 */
export interface BranchRecords {
  /** The branches kept for the story, in the order they were made; none for a story with a single one. */
  list(storyId: string): Promise<Branch[]>;
  /** @returns The story with how this branch is played, or `undefined` when either does not exist. */
  getStory(ref: BranchRef): Promise<Story | undefined>;
  /**
   * Saves the story, and how it is played in this branch alone, which becomes the one last played. Saves nothing
   * when the branch was deleted.
   */
  putStory(ref: BranchRef, story: Story): Promise<void>;
  /**
   * Makes a branch that shares this one's messages up to its split point, and what was remembered by then.
   *
   * @returns The branch, or `undefined` when this one does not exist or does not hold that message.
   */
  split(ref: BranchRef, start: BranchStart): Promise<Branch | undefined>;
  /** Names a branch, or takes its name away with an empty one. Does nothing when it was deleted. */
  rename(ref: BranchRef, name: string): Promise<void>;
  /** The ids of the branches whose line runs through this message. */
  listThrough(storyId: string, messageId: string): Promise<string[]>;
  /** The ids of the messages that go with this branch when it is deleted, and nothing else uses. */
  listOwn(ref: BranchRef): Promise<string[]>;
  /**
   * Has the branch read on through this message, another version of a reply on its line, and whatever of its own
   * followed that version.
   *
   * @returns False, with nothing changed, when either does not exist.
   */
  show(ref: BranchRef, messageId: string): Promise<boolean>;
  /** Stores a branch as it is given, which an import does before it stores the story. */
  put(branch: Branch): Promise<void>;
  /**
   * Deletes a branch, and the messages and memory no other branch uses. A story last played in it opens on the
   * one played before it.
   *
   * @returns False, with nothing deleted, when it is the story's only one.
   */
  delete(ref: BranchRef): Promise<boolean>;
  /** The ids of the story's branches that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(storyId: string): Promise<string[]>;
}

/** The messages of each story. */
export interface MessageRecords {
  /** The branch's messages, oldest first: those it was written from, and its own. Never another branch's. */
  list(ref: LineRef): Promise<Message[]>;
  /** The story's messages in every branch, by id. */
  listAll(storyId: string): Promise<Message[]>;
  /** Stores the message. One that follows its branch's latest becomes the latest. */
  put(message: Message): Promise<void>;
  /**
   * Deletes one message from every branch, and every memory version written after it or a later message on any
   * path through it. Other versions of it that no branch shows go too, with what followed them.
   *
   * @remarks
   * The other messages stay, those after it following the one before it. Rebuilding memory from that point is the
   * reply pipeline's job.
   */
  delete(storyId: string, messageId: string): Promise<void>;
  /**
   * Deletes one version of a reply, what followed it, and the memory of both.
   *
   * @returns False, with nothing deleted, while a branch shows it, or has a record that cannot be read.
   */
  deleteVersion(storyId: string, messageId: string): Promise<boolean>;
  /** The ids of the story's messages that are stored and cannot be read, which the list leaves out, in order. */
  listUnreadable(storyId: string): Promise<string[]>;
}

/**
 * The memory versions of each story. Versions are added. Only their vectors are ever written again, and what names a
 * message that is deleted.
 */
export interface MemoryRecords {
  /**
   * What is remembered in the branch, by version id: what was written after its messages, without what another
   * branch corrected in the part they share once they had split.
   *
   * @param characterId - Lists only what this character remembers. Left out, lists everyone's.
   */
  list(ref: LineRef, characterId?: string): Promise<MemoryVersion[]>;
  /** The story's versions in every branch, by id. */
  listAll(storyId: string): Promise<MemoryVersion[]>;
  /** Adds versions, which may belong to different stories. */
  add(versions: readonly MemoryVersion[]): Promise<void>;
  /**
   * Discards every version written after the given message or a later one, on any path through it, except the user's
   * own of an entry that is pinned in a branch, or was before that message.
   */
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
  branches: BranchRecords;
  messages: MessageRecords;
  memory: MemoryRecords;
  uses: ModelUseRecords;
  keys: KeyRecords;
}
