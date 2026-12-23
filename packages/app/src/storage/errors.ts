/** What storage found wrong with what is stored as a whole, rather than with one record or with the browser. */
export const STORAGE_ERROR_CODES = [
  /** What is stored was written by a newer Racter than this one, such as after an update in another tab. */
  "storage.newer-format",
] as const;
export type StorageErrorCode = (typeof STORAGE_ERROR_CODES)[number];

/** A storage operation that did nothing, because of what is stored. Its message holds nothing that was stored. */
export class StorageError extends Error {
  override readonly name = "StorageError";
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode) {
    super(`The storage operation could not go ahead: ${code}`);
    this.code = code;
  }
}
