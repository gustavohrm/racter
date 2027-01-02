import { StoreError } from "@codenhub/store";

import { t } from "../i18n";
import type { AppServices } from "../services";
import { saveFile } from "../ui/save-file";
import { exportEverything } from "./export-backup";
import { nameFile } from "./name-file";

/**
 * Has the browser save a file with everything, and notes when, for the reminder.
 *
 * @returns What to tell the player. Rejects when no file could be made, and then notes nothing.
 */
export async function downloadBackup({
  storage,
  preferences,
  now,
}: Pick<AppServices, "storage" | "preferences" | "now">): Promise<string> {
  // Taken before anything is read: what is played while the file is made may not be in it.
  const at = now();
  const { file, leftOut } = await exportEverything({ storage, preferences });
  saveFile(file, nameFile(t("backup.everything.fileName"), at));
  const message = t("backup.exported", { leftOut });
  try {
    await preferences.setLastBackupAt(at);
  } catch (error) {
    if (error instanceof StoreError) {
      return `${message} ${t("backup.notNoted")}`;
    }
    throw error;
  }
  return message;
}
