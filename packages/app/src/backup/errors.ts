/** Why a file could not be written or read. */
export const BACKUP_ERROR_CODES = [
  /** The file would be larger than an import reads. */
  "backup.export-too-large",
  /** The file is larger than an import reads. */
  "backup.too-large",
  /** The file is not one Racter exported, or it is damaged. */
  "backup.unreadable",
  /** The file was written by a newer Racter than this one. */
  "backup.newer-format",
] as const;
export type BackupErrorCode = (typeof BACKUP_ERROR_CODES)[number];

/** An export or an import that did nothing, because of the file. Its message holds nothing the file does. */
export class BackupError extends Error {
  override readonly name = "BackupError";
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode) {
    super(`The file could not be written or read: ${code}`);
    this.code = code;
  }
}
