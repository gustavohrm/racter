import { useEffect, useState } from "react";

import { useT } from "../i18n";
import { isStorageKept } from "../services";
import { Glyph, HUES } from "../ui/glyph";
import { SheetGroup, SheetRow, State } from "../ui/sheet";
import { BackupRows } from "./backup-rows";

/**
 * Says in plain words where everything lives and what deletes it, as docs/specs/stories.md#what-is-stored requires,
 * and whether this browser agreed to keep it, with the export that makes a copy of it right there.
 */
export function StorageNotice({ onImport }: { onImport: () => void }) {
  const t = useT();
  const isKept = useStorageKept();

  return (
    <SheetGroup id="storage-heading" title={t("settings.storage.heading")}>
      <div className="sheet">
        <SheetRow
          lead={<Glyph icon="ic-phosphor-duotone-browser" hue={HUES.place} />}
          name={t("settings.storage.home.name")}
          note={t("settings.storage.home.note")}
        />
        <SheetRow
          lead={<Glyph icon="ic-phosphor-duotone-trash" hue={HUES.warning} />}
          name={t("settings.storage.loss.name")}
          note={t("settings.storage.loss.note")}
        />
        <SheetRow
          lead={<Glyph icon="ic-phosphor-duotone-hard-drives" hue={HUES.safe} />}
          name={t("settings.storage.space.name")}
          state={
            isKept === undefined ? null : (
              <State kind={isKept ? "good" : "plain"}>
                {isKept ? t("settings.storage.space.kept") : t("settings.storage.space.asked")}
              </State>
            )
          }
          note={t("settings.storage.space.note")}
        />
        <BackupRows onImport={onImport} />
      </div>
    </SheetGroup>
  );
}

/** Whether the browser agreed to keep this site's data, once it has answered, and nothing where it cannot say. */
function useStorageKept(): boolean | undefined {
  const [isKept, setIsKept] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    let isCurrent = true;
    async function ask() {
      const answer = await isStorageKept();
      if (isCurrent) {
        setIsKept(answer);
      }
    }
    void ask();
    return () => {
      isCurrent = false;
    };
  }, []);

  return isKept;
}
