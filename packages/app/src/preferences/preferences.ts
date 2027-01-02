import { createStore, StoreError } from "@codenhub/store";
import type { StoreDriver } from "@codenhub/store";
import { array, number, oneOf, string } from "@codenhub/validation";
import type { Infer } from "@codenhub/validation";

const NEXT_MODEL_KEY = "nextModelId";
const ModelIdSchema = string({ min: 1, max: 200 });
const FAVORITES_KEY = "favoriteModelIds";
/** More favorites than anybody keeps, and few enough to read at once. */
export const FAVORITES_MAX = 200;
const FavoritesSchema = array(ModelIdSchema, { max: FAVORITES_MAX });
const REMINDER_KEY = "backupReminder";
export const BACKUP_REMINDERS = ["weekly", "monthly", "off"] as const;
const ReminderSchema = oneOf(BACKUP_REMINDERS);
/** How often Home reminds the player of a backup. */
export type BackupReminder = Infer<typeof ReminderSchema>;
const LAST_BACKUP_KEY = "lastBackupAt";
const POSTPONED_KEY = "backupPostponedAt";
/** Milliseconds since the epoch. */
const TimeSchema = number({ int: true, min: 0 });

/** What Racter remembers between visits that is not a story: docs/specs/stories.md#what-is-stored lists it. */
export interface Preferences {
  /**
   * The model the next new story starts with: the one the last story was created or switched to.
   *
   * @returns The model id, or `undefined` when none was chosen yet, or when what is stored is not a model id.
   */
  getNextModelId(): Promise<string | undefined>;
  /** Remembers the model the next new story starts with. Rejects with a `StoreError` when the browser refuses it. */
  setNextModelId(modelId: string): Promise<void>;
  /**
   * The models the user marked as favorites, which the model picker shows first.
   *
   * @returns Their ids in the order they were marked. Empty when none is, and when what is stored is not a list of ids.
   */
  getFavoriteModelIds(): Promise<string[]>;
  /** Replaces the favorites. Rejects with a `StoreError` when the browser refuses it, or there are too many. */
  setFavoriteModelIds(modelIds: readonly string[]): Promise<void>;
  /** How often to remind of a backup: weekly until the player chooses otherwise. */
  getBackupReminder(): Promise<BackupReminder>;
  /** Rejects with a `StoreError` when the browser refuses it, as the two setters below do. */
  setBackupReminder(reminder: BackupReminder): Promise<void>;
  /** When everything was last exported, in milliseconds since the epoch, or `undefined` when it never was. */
  getLastBackupAt(): Promise<number | undefined>;
  setLastBackupAt(at: number): Promise<void>;
  /** When the reminder was last answered with Later, in milliseconds since the epoch. */
  getBackupPostponedAt(): Promise<number | undefined>;
  setBackupPostponedAt(at: number): Promise<void>;
}

/**
 * Keeps the preferences on a driver, under `racter:preferences:`, with every value checked on read.
 *
 * @remarks
 * A preference is never worth stopping for: a value that fails its check, or a storage that cannot be read,
 * reads as not chosen yet, and the next write replaces it.
 */
export function createPreferences({ driver }: { driver: StoreDriver }): Preferences {
  const prefix = "racter:preferences:";
  const modelIds = createStore({ driver, prefix, schema: ModelIdSchema });
  const lists = createStore({ driver, prefix, schema: FavoritesSchema });
  const reminders = createStore({ driver, prefix, schema: ReminderSchema });
  const times = createStore({ driver, prefix, schema: TimeSchema });

  return {
    getNextModelId: () => readChoice(() => modelIds.get(NEXT_MODEL_KEY)),
    async setNextModelId(modelId) {
      await modelIds.set(NEXT_MODEL_KEY, modelId);
    },
    getFavoriteModelIds: async () => (await readChoice(() => lists.get(FAVORITES_KEY))) ?? [],
    async setFavoriteModelIds(ids) {
      await lists.set(FAVORITES_KEY, [...ids]);
    },
    getBackupReminder: async () => (await readChoice(() => reminders.get(REMINDER_KEY))) ?? "weekly",
    async setBackupReminder(reminder) {
      await reminders.set(REMINDER_KEY, reminder);
    },
    getLastBackupAt: () => readChoice(() => times.get(LAST_BACKUP_KEY)),
    async setLastBackupAt(at) {
      await times.set(LAST_BACKUP_KEY, at);
    },
    getBackupPostponedAt: () => readChoice(() => times.get(POSTPONED_KEY)),
    async setBackupPostponedAt(at) {
      await times.set(POSTPONED_KEY, at);
    },
  };
}

async function readChoice<T>(read: () => Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof StoreError) {
      return undefined;
    }
    throw error;
  }
}
