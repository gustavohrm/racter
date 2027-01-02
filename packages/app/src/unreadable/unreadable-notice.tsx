import { useCallback, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { noteLibraryChange } from "../shell/use-library";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";

type UnreadableNoticeProps =
  | { kind: "stories" | "characters" | "personas" | "uses"; storyId?: undefined }
  /** The branches, the messages, and the memory of one story. */
  | { kind: "story"; storyId: string };

/**
 * Says how many records a screen leaves out because they cannot be read, so a missing one is never taken for a
 * deleted one. Shows nothing when there are none.
 *
 * @remarks Only stories can be deleted here: nothing depends on one, while deleting a character would take the
 * readable stories it is in along.
 */
export function UnreadableNotice({ kind, storyId }: UnreadableNoticeProps) {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(async (): Promise<string[]> => {
    if (kind !== "story") {
      return storage[kind].listUnreadable();
    }
    const [branches, messages, memory] = await Promise.all([
      storage.branches.listUnreadable(storyId),
      storage.messages.listUnreadable(storyId),
      storage.memory.listUnreadable(storyId),
    ]);
    return [...branches, ...messages, ...memory];
  }, [storage, kind, storyId]);
  const [unreadable, reload] = useResource(load);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  // The screen's own read fails for the same reason as this one, and says so.
  if (unreadable.status !== "ready" || unreadable.value.length === 0) {
    return null;
  }
  const ids = unreadable.value;
  const count = ids.length;

  async function removeStories() {
    setProblem(undefined);
    const confirmed = await confirmDeletion({
      title: t("unreadable.delete.title", { count }),
      message: t("unreadable.delete.body"),
      confirmLabel: t("unreadable.delete.confirm"),
    });
    if (!confirmed) {
      return;
    }
    try {
      for (const id of ids) {
        // One after another, so a failure leaves whole stories behind, never several in part.
        // oxlint-disable-next-line no-await-in-loop
        await storage.stories.delete(id);
      }
    } catch (error) {
      setProblem(toAppError(error).message);
    }
    reload();
    noteLibraryChange();
  }

  return (
    <>
      <ErrorAlert
        message={t(`unreadable.${kind}`, { count })}
        action={
          kind === "stories" ? { label: t("unreadable.delete.button"), onClick: () => void removeStories() } : undefined
        }
      />
      {problem ? <ErrorAlert message={problem} /> : null}
    </>
  );
}
