import { useState } from "react";

import { downloadBackup } from "../backup";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { confirmChange } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { formatSince } from "../ui/format-since";
import { Glyph, HUES } from "../ui/glyph";

/** The line that says a backup is due, as docs/specs/backups.md#keeping-stories-safe describes. */
export function BackupReminder({ lastBackupAt }: { lastBackupAt: number | undefined }) {
  const t = useT();
  const services = useServices();
  const { preferences, now } = services;
  const [isWorking, setIsWorking] = useState(false);
  const [isPostponed, setIsPostponed] = useState(false);
  const [done, setDone] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  async function run(work: () => Promise<void>) {
    setIsWorking(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      setProblem(toAppError(error).message);
    } finally {
      setIsWorking(false);
    }
  }

  async function download() {
    const confirmed = await confirmChange({
      title: t("home.backup.title"),
      message: t("backup.everything.note"),
      confirmLabel: t("home.backup.download"),
    });
    if (confirmed) {
      setDone(await downloadBackup(services));
    }
  }

  async function postpone() {
    await preferences.setBackupPostponedAt(now());
    setIsPostponed(true);
  }

  if (isPostponed) {
    return null;
  }
  return (
    <>
      <div className="sheet">
        <div className="sheet-row backup-line">
          <Glyph icon="ic-phosphor-duotone-download-simple" hue={HUES.story} />
          {done ? (
            <output className="backup-text">{done}</output>
          ) : (
            <>
              <p className="backup-text">
                {lastBackupAt === undefined
                  ? t("home.backup.never")
                  : t("home.backup.since", { when: formatSince(lastBackupAt, now()) })}
              </p>
              <div className="sheet-end">
                <button type="button" className="btn sm" disabled={isWorking} onClick={() => void run(download)}>
                  {t("home.backup.download")}
                </button>
                <button type="button" className="btn ghost sm" disabled={isWorking} onClick={() => void run(postpone)}>
                  {t("home.backup.later")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {problem ? <ErrorAlert message={problem} /> : null}
    </>
  );
}
