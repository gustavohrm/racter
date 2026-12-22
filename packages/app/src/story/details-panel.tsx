import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import type { MemoryEntry } from "../memory/schema";
import { useServices } from "../services";
import type { CurrentMemory, StoryStatus } from "../simulation";
import { parseAppraisal } from "../simulation";
import { createInitialEmotions } from "../simulation/emotions";
import type { Character, Message, Persona, Story } from "../stories/schema";
import { RELATIONSHIP_LEVELS } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { SheetRow } from "../ui/sheet";
import { Tabs } from "../ui/tabs";
import { MemoryEntryRow } from "./memory-entry";
import { ModelSwitcher } from "./model-switcher";

/** What the panel is divided into: how things stand, what is remembered, the last reply's reasons, and the setup. */
export type DetailsTab = "now" | "memory" | "thoughts" | "story";
const TABS: readonly DetailsTab[] = ["now", "memory", "thoughts", "story"];

/** The search shows once there is more to look through than fits on a screen. */
const SEARCH_FROM = 12;

/** An entry of the story's memory as the panel needs it, whatever its kind. */
interface StoredEntry {
  entryId: string;
  entry: MemoryEntry;
}

export interface DetailsPanelProps {
  story: Story;
  character: Character | undefined;
  persona: Persona | undefined;
  /** The messages as shown, so the panel reads the latest reply's reasoning and rereads memory after a reply. */
  messages: readonly Message[];
  /** What the engine is doing, so the panel reads the memory again when a reply or a reflection ends. */
  activity: StoryStatus["activity"] | undefined;
  tab: DetailsTab;
  onTabChange: (tab: DetailsTab) => void;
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
  persona,
  messages,
  activity,
  tab,
  onTabChange,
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
  const [query, setQuery] = useState("");
  const id = useId();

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
      return <p className="quiet">{t("story.details.none")}</p>;
    }
    return (
      <ul className="memories is-list">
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

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (items: readonly StoredEntry[] | undefined): StoredEntry[] =>
    (items ?? []).filter(({ entry }) => {
      const text = "text" in entry ? entry.text.toLowerCase() : "";
      return words.every((word) => text.includes(word));
    });
  // The newest first, since what just happened is what the reader comes to check.
  const kinds = [
    { key: "facts", items: found(memory?.facts) },
    { key: "beliefs", items: found(memory?.beliefs) },
    { key: "episodes", items: found(memory?.episodes).reverse() },
    { key: "summary", items: found(memory?.summary ? [memory.summary] : []) },
  ] as const;
  const total = (memory?.facts.length ?? 0) + (memory?.beliefs.length ?? 0) + (memory?.episodes.length ?? 0);

  return (
    <div className="details-body">
      <Tabs
        id={id}
        label={t("story.details.tabs.label")}
        tabs={TABS.map((name) => ({ id: name, label: t(`story.details.tabs.${name}`) }))}
        value={tab}
        onChange={onTabChange}
      />
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a tab panel that scrolls takes focus. */}
      <div
        key={tab}
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
        tabIndex={0}
        className="details-panel"
      >
        {problem ? <ErrorAlert message={problem} /> : null}

        {tab === "now" ? (
          <>
            <Section title={t("story.details.mood")} isTitleHidden>
              {emotions ? (
                <ul className="memories">
                  <MemoryEntryRow
                    entry={emotions.entry}
                    label={t("story.details.mood")}
                    onSave={(entry) => correct({ entry }, "saved")}
                  />
                </ul>
              ) : temperament && character ? (
                <>
                  <ul className="memories">
                    <MemoryEntryRow
                      entry={{ kind: "emotions", ...temperament }}
                      label={t("story.details.mood")}
                      onSave={(entry) => correct({ entry }, "saved")}
                    />
                  </ul>
                  <p className="hint">{t("story.details.temperament")}</p>
                </>
              ) : (
                <p className="quiet">{t("story.details.none")}</p>
              )}
            </Section>
            <Section title={t("story.details.scene")}>
              {memory?.scene ? (
                <ul className="memories">
                  <MemoryEntryRow
                    entry={memory.scene.entry}
                    label={t("story.details.scene")}
                    onSave={(entry) => correct({ entry }, "saved")}
                    onDelete={() => remove(memory.scene!, t("story.details.scene"))}
                  />
                </ul>
              ) : (
                <p className="quiet">{t("story.details.none")}</p>
              )}
            </Section>
            <Section title={t("story.details.intentions")}>{rows(memory?.intentions ?? [])}</Section>
          </>
        ) : null}

        {tab === "memory" ? (
          <>
            {total >= SEARCH_FROM ? (
              <div className="search-box">
                <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
                <input
                  type="search"
                  className="ipt"
                  aria-label={t("story.details.search")}
                  placeholder={t("story.details.search")}
                  autoComplete="off"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                  }}
                />
              </div>
            ) : null}
            {kinds
              .filter(({ items }) => words.length === 0 || items.length > 0)
              .map(({ key, items }) => (
                <Section
                  key={key}
                  title={t(`story.details.${key}`)}
                  count={key === "summary" ? undefined : items.length}
                >
                  {rows(items)}
                </Section>
              ))}
            {words.length > 0 && kinds.every(({ items }) => items.length === 0) ? (
              <p className="quiet">{t("story.details.noMatch")}</p>
            ) : null}
            <p className="hint">{t("story.details.intro")}</p>
          </>
        ) : null}

        {tab === "thoughts" ? (
          <>
            <Section title={t("story.details.lastReply")}>
              {appraisal ? (
                <dl className="sheet terms">
                  <Term icon="ic-phosphor-eye" label={t("story.details.appraisal.notices")} value={appraisal.notices} />
                  <Term
                    icon="ic-phosphor-heart"
                    label={t("story.details.appraisal.feeling")}
                    value={appraisal.feeling}
                  />
                  <Term icon="ic-phosphor-target" label={t("story.details.appraisal.wants")} value={appraisal.wants} />
                  <Term
                    icon="ic-phosphor-check-circle"
                    label={t("story.details.appraisal.action")}
                    value={appraisal.action}
                  />
                  <Term
                    icon="ic-phosphor-arrows-left-right"
                    label={t("story.details.appraisal.changeCause")}
                    value={appraisal.changeCause}
                  />
                  <Term
                    icon="ic-phosphor-mask-happy"
                    label={t("story.details.appraisal.mood")}
                    value={appraisal.mood}
                  />
                  <Term
                    icon="ic-phosphor-handshake"
                    label={t("story.details.appraisal.relationshipChange")}
                    value={RELATIONSHIP_LEVELS.map(
                      (level) =>
                        `${t(`story.details.relationshipLevels.${level}`)} ${signed(appraisal.relationshipChange[level])}`,
                    ).join(", ")}
                  />
                </dl>
              ) : (
                <p className="quiet">{t("story.details.appraisal.none")}</p>
              )}
            </Section>
            {lastReply?.thoughts ? (
              <Section title={t("story.details.recalled")}>
                {lastReply.thoughts.recalled.length > 0 ? (
                  <ul className="memories is-list">
                    {lastReply.thoughts.recalled.map((line, index) => (
                      // oxlint-disable-next-line react/no-array-index-key
                      <li key={index} className="memory">
                        <p>{line}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="quiet">{t("story.details.recalledNone")}</p>
                )}
              </Section>
            ) : null}
          </>
        ) : null}

        {tab === "story" ? (
          <>
            <Section title={t("story.details.model")}>
              <div className="sheet sheet-pad">
                <ModelSwitcher
                  story={story}
                  isReplying={isReplying}
                  isOpen={isModelOpen}
                  onOpenChange={onModelOpenChange}
                  onSwitched={onModelSwitched}
                />
              </div>
            </Section>
            <Section title={t("story.details.scenario")}>
              <p className="sheet sheet-pad details-prose">{story.scenario || t("story.details.noScenario")}</p>
            </Section>
            {persona ? (
              <Section title={t("story.details.persona")}>
                <div className="sheet">
                  <SheetRow
                    lead={<Avatar picture={persona.picture} name={persona.name} size="sm" />}
                    name={persona.name}
                    note={persona.description}
                  />
                </div>
              </Section>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function Section({
  title,
  count,
  isTitleHidden = false,
  children,
}: {
  title: string;
  count?: number;
  isTitleHidden?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="details-section">
      <h3 className={isTitleHidden ? "visually-hidden" : "details-title"}>
        {title}
        {count ? <span className="details-count"> {count}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function Term({ icon, label, value }: { icon: string; label: string; value: string }) {
  return value ? (
    <div>
      <dt>
        <i className={icon} aria-hidden="true" />
        {label}
      </dt>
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
