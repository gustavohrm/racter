import { useCallback, useId, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { BACKUP_REMINDERS } from "../preferences";
import type { BackupReminder } from "../preferences";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { Glyph, HUES } from "../ui/glyph";
import { SheetRow } from "../ui/sheet";

/** How often Home reminds the player of a backup. */
export function ReminderRow() {
  const t = useT();
  const id = useId();
  const { preferences } = useServices();
  const load = useCallback(() => preferences.getBackupReminder(), [preferences]);
  const [stored] = useResource(load);
  const [chosen, setChosen] = useState<BackupReminder | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const current = chosen ?? (stored.status === "ready" ? stored.value : undefined);

  async function choose(reminder: BackupReminder) {
    setProblem(undefined);
    try {
      await preferences.setBackupReminder(reminder);
      setChosen(reminder);
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  return (
    <>
      <SheetRow
        lead={<Glyph icon="ic-phosphor-duotone-bell" hue={HUES.warning} />}
        name={<label htmlFor={id}>{t("settings.reminder.name")}</label>}
        note={t("settings.reminder.note")}
      >
        <select
          id={id}
          className="select"
          disabled={current === undefined}
          value={current ?? "weekly"}
          onChange={(event) => {
            const reminder = BACKUP_REMINDERS.find((one) => one === event.target.value);
            if (reminder) {
              void choose(reminder);
            }
          }}
        >
          {BACKUP_REMINDERS.map((reminder) => (
            <option key={reminder} value={reminder}>
              {t(`settings.reminder.${reminder}`)}
            </option>
          ))}
        </select>
      </SheetRow>
      {problem ? (
        <div className="sheet-pad">
          <ErrorAlert message={problem} />
        </div>
      ) : null}
    </>
  );
}
