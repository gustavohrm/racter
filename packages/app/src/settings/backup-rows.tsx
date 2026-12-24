import { useRef, useState } from "react";

import { BACKUP_MAX_BYTES, exportEverything, importBackup, nameFile, readBackup } from "../backup";
import type { ImportResult } from "../backup";
import { toAppError } from "../errors";
import { i18n, t, useT } from "../i18n";
import { useServices } from "../services";
import { noteLibraryChange } from "../shell/use-library";
import { ErrorAlert } from "../ui/error-alert";
import { Glyph, HUES } from "../ui/glyph";
import { saveFile } from "../ui/save-file";
import { SheetRow } from "../ui/sheet";

type Outcome = { kind: "done" | "problem"; message: string };

/**
 * The rows that export everything and import a file, as docs/specs/stories.md#export-and-import describes.
 *
 * @param props - What to do once an import has written, whether or not it finished.
 */
export function BackupRows({ onImport }: { onImport: () => void }) {
  useT();
  const { storage, preferences, ids, now } = useServices();
  const [working, setWorking] = useState<"export" | "import" | undefined>(undefined);
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined);
  const picker = useRef<HTMLInputElement>(null);

  async function run(kind: "export" | "import", work: () => Promise<Outcome>) {
    setWorking(kind);
    setOutcome(undefined);
    try {
      setOutcome(await work());
    } catch (error) {
      setOutcome({ kind: "problem", message: toAppError(error).message });
    } finally {
      setWorking(undefined);
    }
  }

  async function exportAll(): Promise<Outcome> {
    const { file, leftOut } = await exportEverything({ storage, preferences });
    saveFile(file, nameFile(t("backup.everything.fileName"), now()));
    return { kind: "done", message: t("backup.exported", { leftOut }) };
  }

  async function importFile(file: File): Promise<Outcome> {
    const backup = await readBackup(file);
    try {
      return { kind: "done", message: describeImport(await importBackup({ storage, preferences, ids }, backup)) };
    } catch (error) {
      return { kind: "problem", message: t("backup.import.partly", { message: toAppError(error).message }) };
    } finally {
      noteLibraryChange();
      onImport();
    }
  }

  return (
    <>
      <SheetRow
        lead={<Glyph icon="ic-phosphor-duotone-download-simple" hue={HUES.story} />}
        name={t("backup.everything.name")}
        note={t("backup.everything.note")}
      >
        <button
          type="button"
          className="btn sm"
          disabled={working !== undefined}
          onClick={() => void run("export", exportAll)}
        >
          {working === "export" ? t("backup.everything.working") : t("backup.everything.button")}
        </button>
      </SheetRow>
      <SheetRow
        lead={<Glyph icon="ic-phosphor-duotone-upload-simple" hue={HUES.self} />}
        name={t("backup.import.name")}
        note={t("backup.import.note", { max: BACKUP_MAX_BYTES / 1024 / 1024 })}
      >
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t("backup.import.name")}
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            if (file) {
              void run("import", () => importFile(file));
            }
            // So that choosing the same file again, such as after making room, is a change.
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className="btn sm"
          disabled={working !== undefined}
          onClick={() => picker.current?.click()}
        >
          {working === "import" ? t("backup.import.working") : t("backup.import.button")}
        </button>
      </SheetRow>
      {outcome ? (
        <div className="sheet-pad">
          {outcome.kind === "problem" ? (
            <ErrorAlert message={outcome.message} />
          ) : (
            <output className="alert">{outcome.message}</output>
          )}
        </div>
      ) : null}
    </>
  );
}

function describeImport({ stories, characters, personas, copies }: ImportResult): string {
  const added = [
    stories && t("backup.import.stories", { count: stories }),
    characters && t("backup.import.characters", { count: characters }),
    personas && t("backup.import.personas", { count: personas }),
  ].filter((part) => part !== 0);
  if (added.length === 0) {
    return t("backup.import.nothing");
  }
  const list = new Intl.ListFormat(i18n.locale).format(added);
  return `${t("backup.import.done", { list })}${copies > 0 ? ` ${t("backup.import.copies", { count: copies })}` : ""}`;
}
