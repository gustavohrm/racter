import { array, literal, number, object, optional, string } from "@codenhub/validation";
import type { Infer } from "@codenhub/validation";

import { MemoryVersionSchema } from "../memory/schema";
import { FAVORITES_MAX } from "../preferences/preferences";
import {
  BranchSchema,
  CharacterSchema,
  MessageSchema,
  MODEL_ID_MAX,
  ModelUseSchema,
  PersonaSchema,
  StorySchema,
} from "../stories/schema";

/*
 * What an exported file holds, as docs/specs/backups.md#export-and-import describes: the records as they are
 * stored, under the version of the storage format. One story and everything are the same kind of file.
 */

/** The largest file an import reads, and so the largest an export writes. */
export const BACKUP_MAX_BYTES = 100 * 1024 * 1024;
/** What names the file as Racter's. */
export const BACKUP_APP = "racter";

/** More records than fit in the largest file, so that no file an export writes is refused for their number. */
const RECORDS_MAX = 2_000_000;
/** Only a picture held in the file itself: one at an address would tell its owner who opened the story, and when. */
const PICTURE_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const MODEL_ID = string({ min: 1, max: MODEL_ID_MAX });

/** What is read first, to tell a file from a newer Racter from a damaged one. */
export const BackupHeaderSchema = object({ app: literal(BACKUP_APP), version: number({ int: true, min: 1 }) });

export const StoryContentsSchema = object({
  story: StorySchema,
  /** Left out of a file from before branches existed. */
  branches: optional(array(BranchSchema, { max: RECORDS_MAX })),
  messages: array(MessageSchema, { max: RECORDS_MAX }),
  /** Without vectors, which are computed again when the story opens. */
  memory: array(MemoryVersionSchema, { max: RECORDS_MAX }),
});
export type StoryContents = Infer<typeof StoryContentsSchema>;

export const BackupSchema = object({
  stories: array(StoryContentsSchema, { max: RECORDS_MAX }),
  characters: array(CharacterSchema, { max: RECORDS_MAX }),
  personas: array(PersonaSchema, { max: RECORDS_MAX }),
  uses: array(ModelUseSchema, { max: RECORDS_MAX }),
  preferences: object({
    nextModelId: optional(MODEL_ID),
    favoriteModelIds: array(MODEL_ID, { max: FAVORITES_MAX }),
  }),
});
export type Backup = Infer<typeof BackupSchema>;

/** Whether every picture is held in the file itself. */
export function hasOwnPictures({ characters, personas }: Backup): boolean {
  return [...characters, ...personas].every(({ picture }) => picture === undefined || PICTURE_URL.test(picture));
}
