import { useCallback, useState } from "react";

import { exportStory, isBackupDue, nameFile } from "../backup";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { noteLibraryChange } from "../shell/use-library";
import { createPeople } from "../stories/people";
import type { Character, Message, Story } from "../stories/schema";
import { nameCast } from "../stories/story-labels";
import { findOpenBranch } from "../story/find-open-branch";
import { confirmChange, confirmDeletion, inform } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { changeScreen } from "../ui/go";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { PageHead } from "../ui/page-head";
import { saveFile } from "../ui/save-file";
import { UnreadableNotice } from "../unreadable/unreadable-notice";
import { BackupReminder } from "./backup-reminder";
import { FirstSteps } from "./first-steps";
import { InstallNotice } from "./install-notice";
import { StoryCard } from "./story-card";

interface HomeData {
  stories: Story[];
  characters: Character[];
  hasKey: boolean;
  /** The last message of the story played last, which its card quotes. */
  lastMessage: Message | undefined;
  isBackupDue: boolean;
  lastBackupAt: number | undefined;
}

/** Home: the stories, most recently played first, the last one large and quoting where it stopped. */
export function HomePage() {
  const t = useT();
  const { storage, preferences, now } = useServices();
  const load = useCallback(async (): Promise<HomeData> => {
    const [stories, characters, key, reminder, lastBackupAt, postponedAt] = await Promise.all([
      storage.stories.list(),
      storage.characters.list(),
      storage.keys.get("openrouter"),
      preferences.getBackupReminder(),
      preferences.getLastBackupAt(),
      preferences.getBackupPostponedAt(),
    ]);
    const [latest] = stories;
    // Only one story's messages are read: a long story is a thousand of them, and a library is many stories.
    const messages = latest ? await storage.messages.list((await findOpenBranch(storage, latest)).branch) : [];
    return {
      stories,
      characters,
      hasKey: key !== undefined,
      lastMessage: messages.at(-1),
      isBackupDue: isBackupDue({ stories, reminder, lastBackupAt, postponedAt, now: now() }),
      lastBackupAt,
    };
  }, [storage, preferences, now]);
  const [data, reload] = useResource(load);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  /** Gone from the page at once, while the list is read again. */
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());

  async function exportOne(storyId: string, label: string) {
    setProblem(undefined);
    const title = t("backup.story.title", { name: label });
    const confirmed = await confirmChange({
      title,
      message: t("backup.story.body"),
      confirmLabel: t("backup.story.button"),
    });
    if (!confirmed) {
      return;
    }
    try {
      const { file, leftOut } = await exportStory(storage, storyId);
      saveFile(file, nameFile(label, now()));
      if (leftOut > 0) {
        await inform({ title, message: t("backup.exported", { leftOut }) });
      }
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function remove(storyId: string, label: string) {
    setProblem(undefined);
    const confirmed = await confirmDeletion({
      title: t("home.delete.title", { name: label }),
      message: t("home.delete.body"),
      confirmLabel: t("home.delete.confirm"),
    });
    if (!confirmed) {
      return;
    }
    try {
      await storage.stories.delete(storyId);
      changeScreen(() => {
        setRemoved((current) => new Set(current).add(storyId));
      });
      reload();
      noteLibraryChange();
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  const personOf = createPeople(
    undefined,
    new Map(data.status === "ready" ? data.value.characters.map((character) => [character.id, character]) : []),
  );
  const stories = data.status === "ready" ? data.value.stories.filter((story) => !removed.has(story.id)) : [];

  return (
    <div className="page">
      <title>{`${t("pages.home.title")} · ${t("brand.name")}`}</title>
      <PageHead title={t("pages.home.title")} count={stories.length}>
        {stories.length > 0 ? (
          <Link className="btn primary" to="/stories/new">
            <i className="ic-phosphor-plus" aria-hidden="true" />
            {t("home.new")}
          </Link>
        ) : null}
      </PageHead>

      {problem ? <ErrorAlert message={problem} /> : null}
      {data.status === "failed" ? <ErrorAlert message={data.message} onRetry={reload} /> : null}
      {data.status === "loading" ? <Loading /> : null}
      <UnreadableNotice kind="stories" />
      {data.status === "ready" ? (
        <InstallNotice hasSomething={stories.length > 0 || data.value.characters.length > 0} />
      ) : null}
      {data.status === "ready" && data.value.isBackupDue && stories.length > 0 ? (
        <BackupReminder lastBackupAt={data.value.lastBackupAt} />
      ) : null}
      {data.status === "ready" && stories.length === 0 ? (
        <FirstSteps hasKey={data.value.hasKey} hasCharacter={data.value.characters.length > 0} />
      ) : null}
      {data.status === "ready" && stories.length > 0 ? (
        <ul className="story-list" aria-label={t("home.list")}>
          {stories.map((story, index) => (
            <StoryCard
              key={story.id}
              story={story}
              cast={story.cast.map(({ characterId }) => personOf(characterId))}
              name={nameCast(story, data.value.characters)}
              isLatest={index === 0}
              lastMessage={data.value.lastMessage?.storyId === story.id ? data.value.lastMessage : undefined}
              onExport={(label) => void exportOne(story.id, label)}
              onDelete={(label) => void remove(story.id, label)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
