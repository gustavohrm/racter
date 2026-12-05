import type { ProviderId } from "../ai/types";

/** A character in a chat, played by the model or by the user. */
export interface Character {
  /** What the character is called in the story. */
  name: string;
  /** Who they are: personality, background, and anything the model should keep in mind. */
  persona: string;
}

/** One roleplay: a scenario, the model's character, and the user's. */
export interface Chat {
  /** A random UUID. */
  id: string;
  /** The title in the chat list. */
  title: string;
  /** The setting and the premise, as the user wrote them. */
  scenario: string;
  /** The character the model plays. */
  character: Character;
  /** The character the user plays. */
  user: Character;
  /** The provider that writes the character's replies in this chat. */
  provider: ProviderId;
  /** The model that writes them, a `ModelInfo.id` of {@link Chat.provider}. */
  model: string;
  /** When the chat was created, in milliseconds since the epoch. */
  createdAt: number;
  /** When the chat last changed, in milliseconds since the epoch. The chat list sorts by it. */
  updatedAt: number;
}

/** Who wrote a message: the user, or the model as its character. */
export type MessageAuthor = "user" | "character";

/** One message in a chat. */
export interface Message {
  /** A random UUID. */
  id: string;
  /** The {@link Chat.id} it belongs to. */
  chatId: string;
  /** Who wrote it. */
  author: MessageAuthor;
  /** The text, in Markdown, where `*asterisks*` mark actions and narration. */
  content: string;
  /** When it was written, in milliseconds since the epoch. */
  createdAt: number;
}

/**
 * A key the user saved for a provider. `docs/guidelines/security.md` records how it is stored and why it is
 * not encrypted.
 */
export interface Credential {
  /** A random UUID. */
  id: string;
  /** The provider it is for. */
  provider: ProviderId;
  /** The user's own name for it, such as "work key, do not touch". */
  label: string;
  /** The key itself. It MUST NOT reach a log, an error, an export, or any request but its provider's. */
  secret: string;
  /** When it was saved, in milliseconds since the epoch. */
  createdAt: number;
}

/**
 * A set of records of one type, keyed by `id`. Records go in and come out as copies, so changing a returned
 * object never changes what is stored.
 *
 * @typeParam T - The record type.
 */
export interface Repository<T extends { id: string }> {
  /**
   * Reads one record.
   *
   * @param id - The record's id.
   * @returns A copy of it, or `undefined` when there is none.
   */
  get(id: string): Promise<T | undefined>;
  /**
   * Stores a record, replacing any with the same id.
   *
   * @param record - The record to store.
   */
  put(record: T): Promise<void>;
  /**
   * Deletes a record. Deleting one that does not exist does nothing.
   *
   * @param id - The record's id.
   */
  delete(id: string): Promise<void>;
  /**
   * Reads every record.
   *
   * @returns Copies of them, in the order the repository documents.
   */
  list(): Promise<T[]>;
}

/** The messages of every chat, read one chat at a time. */
export interface MessageRepository extends Repository<Message> {
  /**
   * Reads one chat's messages.
   *
   * @param chatId - The chat's id.
   * @returns Copies of its messages, oldest first, ties broken by id. Empty for an unknown chat.
   */
  listByChat(chatId: string): Promise<Message[]>;
}

/**
 * Everything Racter keeps on the user's device. Preferences are not here: they are small, read on startup, and
 * live in `localStorage` through `@codenhub/store`.
 */
export interface Storage {
  /** Chats. `list()` returns the most recently updated first. */
  chats: Repository<Chat>;
  /** Messages. `list()` returns every chat's messages in no promised order; use `listByChat`. */
  messages: MessageRepository;
  /** Saved keys. `list()` returns the oldest first. */
  credentials: Repository<Credential>;
  /**
   * Deletes a chat and all its messages, together: either both go or neither does.
   *
   * @param chatId - The chat's id. An unknown id deletes nothing.
   */
  deleteChat(chatId: string): Promise<void>;
}
