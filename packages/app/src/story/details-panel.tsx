import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import type { MemoryEntry } from "../memory/schema";
import { useServices } from "../services";
import type { CurrentMemory, StoryStatus } from "../simulation";
import { parseAppraisal } from "../simulation";
import { createInitialEmotions } from "../simulation/emotions";
import type { Character, Message, Story } from "../stories/schema";
import { RELATIONSHIP_LEVELS } from "../stories/schema";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { MemoryEntryRow } from "./memory-entry";
import { ModelSwitcher } from "./model-switcher";

/** An entry of the story's memory as the panel needs it, whatever its kind. */
interface StoredEntry {
  entryId: string;
  entry: MemoryEntry;
}

export interface DetailsPanelProps {
  story: Story;
  character: Character | undefined;
  /** The messages as shown, so the panel reads the latest reply's reasoning and rereads memory after a reply. */
  messages: readonly Message[];
  /** What the engine is doing, so the panel reads the memory again when a reply or a reflection ends. */
  activity: StoryStatus["activity"] | undefined;
  /** Called with what the panel did, for the screen to announce. */
  onChanged: (done: "saved" | "deleted") => void;
  /** Whether a reply is being written, which a change of model waits for. */
  isReplying: boolean;
  /** Whether the model picker is open, which the screen sets so the error card can open it. */
  isModelOpen: boolean;
  onModelOpenChange: (isOpen: boolean) => void;
  /** Called once the story's model changed, for the screen to read the story again. */
  onModelSwitched: () => Promise<void>;
}

/**
 * Everything the character knows in this story, laid out so each piece can be read, corrected, or deleted.
 *
 * @remarks A correction is written as the user's own version of that memory, after the latest message, and the
 * next reply reads it; replies already written do not change.
 */
export function DetailsPanel({
  story,
  character,
  messages,
  activity,
  onChanged,
  isReplying,
  isModelOpen,
  onModelOpenChange,
  onModelSwitched,
}: DetailsPanelProps) {
  const t = useT();
  const { engine } = useServices();
  const [memory, setMemory] = useState<CurrentMemory | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const storyId = story.id;
  const [round, setRound] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    async function read() {
      try {
        const current = await engine.readMemory(storyId);
        if (isCurrent) {
          setMemory(current);
        }
      } catch (error) {
        if (isCurrent) {
          setProblem(toAppError(error).message);
        }
      }
    }
    void read();
    return () => {
      isCurrent = false;
    };
  }, [engine, storyId, messages, activity, round]);

  async function correct(correction: Parameters<typeof engine.correctMemory>[1], done: "saved" | "deleted") {
    setProblem(undefined);
    try {
      await engine.correctMemory(storyId, correction);
      setRound((current) => current + 1);
      onChanged(done);
      return true;
    } catch (error) {
      setProblem(toAppError(error).message);
      return false;
    }
  }

  async function remove(item: StoredEntry, label: string) {
    const confirmed = await confirmDeletion({
      title: t("story.details.deleteConfirmTitle"),
      message: `${label}\n\n${t("story.details.deleteConfirmBody")}`,
      confirmLabel: t("story.details.deleteConfirmButton"),
    });
    if (confirmed) {
      await correct({ entryId: item.entryId, isDeleted: true }, "deleted");
    }
  }

  function rows(items: StoredEntry[]): ReactNode {
    if (items.length === 0) {
      return <p className="hint">{t("story.details.none")}</p>;
    }
    return (
      <ul className="stack tight">
        {items.map((item) => {
          const label = labelOf(item.entry);
          return (
            <MemoryEntryRow
              key={item.entryId}
              entry={item.entry}
              label={label}
              onSave={(entry: MemoryEntry) => correct({ entryId: item.entryId, entry }, "saved")}
              onDelete={() => remove(item, label)}
            />
          );
        })}
      </ul>
    );
  }

  const lastReply = [...messages].reverse().find((message) => message.author === "character");
  const appraisal = parseAppraisal(lastReply?.thoughts);
  const emotions = memory?.emotions;
  const temperament = !emotions && character ? createInitialEmotions(character.personality) : undefined;

  return (
    <div className="stack details-body">
      <p className="hint">{t("story.details.intro")}</p>
      {problem ? <ErrorAlert message={problem} /> : null}

      <Section title={t("story.details.scenario")}>
        <p>{story.scenario || t("story.details.noScenario")}</p>
      </Section>
      <Section title={t("story.details.model")}>
        <ModelSwitcher
          story={story}
          isReplying={isReplying}
          isOpen={isModelOpen}
          onOpenChange={onModelOpenChange}
          onSwitched={onModelSwitched}
        />
      </Section>

      <Section title={t("story.details.scene")}>
        {memory?.scene ? (
          <ul className="stack tight">
            <MemoryEntryRow
              entry={memory.scene.entry}
              label={t("story.details.scene")}
              onSave={(entry) => correct({ entry }, "saved")}
              onDelete={() => remove(memory.scene!, t("story.details.scene"))}
            />
          </ul>
        ) : (
          <p className="hint">{t("story.details.none")}</p>
        )}
      </Section>

      <Section title={`${t("story.details.mood")} · ${t("story.details.relationship")}`}>
        {emotions ? (
          <ul className="stack tight">
            <MemoryEntryRow
              entry={emotions.entry}
              label={t("story.details.mood")}
              onSave={(entry) => correct({ entry }, "saved")}
            />
          </ul>
        ) : temperament && character ? (
          <div className="stack tight">
            <p className="hint">{t("story.details.temperament")}</p>
            <ul className="stack tight">
              <MemoryEntryRow
                entry={{ kind: "emotions", ...temperament }}
                label={t("story.details.mood")}
                onSave={(entry) => correct({ entry }, "saved")}
              />
            </ul>
          </div>
        ) : (
          <p className="hint">{t("story.details.none")}</p>
        )}
      </Section>

      <Section title={t("story.details.intentions")}>{rows(memory?.intentions ?? [])}</Section>
      <Section title={t("story.details.beliefs")}>{rows(memory?.beliefs ?? [])}</Section>
      <Section title={t("story.details.facts")}>{rows(memory?.facts ?? [])}</Section>
      <Section title={t("story.details.episodes")}>{rows(memory?.episodes ?? [])}</Section>
      <Section title={t("story.details.summary")}>{rows(memory?.summary ? [memory.summary] : [])}</Section>

      <Section title={t("story.details.lastReply")}>
        {appraisal ? (
          <dl className="stack tight">
            <Term label={t("story.details.appraisal.notices")} value={appraisal.notices} />
            <Term label={t("story.details.appraisal.feeling")} value={appraisal.feeling} />
            <Term label={t("story.details.appraisal.wants")} value={appraisal.wants} />
            <Term label={t("story.details.appraisal.action")} value={appraisal.action} />
            <Term label={t("story.details.appraisal.changeCause")} value={appraisal.changeCause} />
            <Term label={t("story.details.appraisal.mood")} value={appraisal.mood} />
            <Term
              label={t("story.details.appraisal.relationshipChange")}
              value={RELATIONSHIP_LEVELS.map(
                (level) =>
                  `${t(`story.details.relationshipLevels.${level}`)} ${signed(appraisal.relationshipChange[level])}`,
              ).join(", ")}
            />
          </dl>
        ) : (
          <p className="hint">{t("story.details.appraisal.none")}</p>
        )}
        {lastReply?.thoughts ? (
          <div className="stack tight">
            <h4 className="label">{t("story.details.recalled")}</h4>
            {lastReply.thoughts.recalled.length > 0 ? (
              <ul className="stack tight">
                {lastReply.thoughts.recalled.map((line, index) => (
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={index}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="hint">{t("story.details.recalledNone")}</p>
            )}
          </div>
        ) : null}
      </Section>
    </div>
  );
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="stack tight">
      <h3 className="text-label-lg">{title}</h3>
      {children}
    </section>
  );
}

function Term({ label, value }: { label: string; value: string }) {
  return value ? (
    <div>
      <dt className="label">{label}</dt>
      <dd>{value}</dd>
    </div>
  ) : null;
}

/** A short name for an entry in a button or a dialog: the start of what it says. */
function labelOf(entry: MemoryEntry): string {
  const text = "text" in entry ? entry.text : entry.kind;
  const chars = Array.from(text);
  return chars.length > 40 ? `${chars.slice(0, 40).join("")}…` : text;
}
