import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { isPinnable, isPinned, PINS_MAX, withPin } from "../memory/pins";
import type { MemoryEntry } from "../memory/schema";
import { useServices } from "../services";
import type { CharacterMemory, StoryChange, StoryStatus } from "../simulation";
import { createInitialEmotions, listChanges, parseAppraisal } from "../simulation";
import type { Person } from "../stories/people";
import type { BranchRef, Character, Message, Persona, Relationship, Story } from "../stories/schema";
import { RELATIONSHIP_LEVELS, USER } from "../stories/schema";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { Tabs } from "../ui/tabs";
import { DetailsSection } from "./details-section";
import { FactForm } from "./fact-form";
import { MemoryEntryRow } from "./memory-entry";
import type { MemoryCircle } from "./memory-fields";
import { StoryCost } from "./story-cost";
import { StorySetup } from "./story-setup";

/** What the panel is divided into: how things stand, what is remembered, the last reply's reasons, and the setup. */
export type DetailsTab = "now" | "memory" | "thoughts" | "story";
const TABS: readonly DetailsTab[] = ["now", "memory", "thoughts", "story"];

/** What the panel did to a memory. */
export type PanelChange = "saved" | "pinned" | "unpinned" | "deleted";

/** The search shows once there is more to look through than fits on a screen. */
const SEARCH_FROM = 12;

const NEUTRAL: Relationship = { trust: 0, affection: 0, tension: 0 };

/** An entry of the story's memory as the panel needs it, whatever its kind. */
interface StoredEntry {
  entryId: string;
  entry: MemoryEntry;
  /** The message it was first remembered after. */
  firstAfterMessageId: string;
  firstSource: "reflect" | "user";
}

export interface DetailsPanelProps {
  /** The branch being played, the same object for as long as it is. */
  branch: BranchRef;
  story: Story;
  /** Whose memory and thoughts it shows. */
  characterId: string;
  /** Every character there is. */
  characters: readonly Character[];
  personOf: (id: string) => Person;
  persona: Persona | undefined;
  /** The messages as shown, so the panel reads the latest reply's reasoning and rereads memory after a reply. */
  messages: readonly Message[];
  /** What the engine is doing, so the panel reads the memory again when a reply or a reflection ends. */
  activity: StoryStatus["activity"] | undefined;
  tab: DetailsTab;
  onTabChange: (tab: DetailsTab) => void;
  /** Called with what the panel did, for the screen to announce. */
  onChanged: (done: PanelChange) => void;
  /** Takes the reader to a message of the story. */
  onShowMessage: (messageId: string) => void;
  /** Changes the cast or how the story is played, and says whether that was kept. */
  onStoryChange: (update: (story: Story) => StoryChange) => Promise<boolean>;
  /** Whether a new direction is being written in the Story tab. */
  isDirecting: boolean;
  onDirectingChange: (isDirecting: boolean) => void;
  /** The story's model and the way to change it, which the screen shares with the box messages are written in. */
  model: ReactNode;
}

/**
 * Everything one character knows in this story, laid out so each piece can be read, corrected, or deleted.
 *
 * @remarks A correction is written as the user's own version of that memory, after the latest message, and the
 * next reply reads it; replies already written do not change.
 */
export function DetailsPanel({
  branch,
  story,
  characterId,
  characters,
  personOf,
  persona,
  messages,
  activity,
  tab,
  onTabChange,
  onChanged,
  onShowMessage,
  onStoryChange,
  isDirecting,
  onDirectingChange,
  model,
}: DetailsPanelProps) {
  const t = useT();
  const { engine } = useServices();
  const [read, setRead] = useState<{ characterId: string; memory: CharacterMemory } | undefined>(undefined);
  /** Nothing until the memory of the character now picked has been read, never that of the one before. */
  const memory = read?.characterId === characterId ? read.memory : undefined;
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [round, setRound] = useState(0);
  const [query, setQuery] = useState("");
  /** Whose memory a fact is being added to, if one is. */
  const [addingTo, setAddingTo] = useState<string | undefined>(undefined);
  const isAdding = addingTo === characterId;
  const addButton = useRef<HTMLButtonElement>(null);
  const wasAdding = useRef(false);
  const id = useId();

  useEffect(() => {
    if (wasAdding.current && !isAdding) {
      addButton.current?.focus();
    }
    wasAdding.current = isAdding;
  }, [isAdding]);

  useEffect(() => {
    let isCurrent = true;
    async function load() {
      try {
        const current = await engine.readMemory(branch, characterId);
        if (isCurrent) {
          setRead({ characterId, memory: current });
        }
      } catch (error) {
        if (isCurrent) {
          setProblem(toAppError(error).message);
        }
      }
    }
    void load();
    return () => {
      isCurrent = false;
    };
  }, [engine, branch, characterId, messages, activity, round]);

  async function change(work: () => Promise<unknown>, done: PanelChange) {
    setProblem(undefined);
    try {
      await work();
      setRound((current) => current + 1);
      onChanged(done);
      return true;
    } catch (error) {
      setProblem(toAppError(error).message);
      return false;
    }
  }

  const correct = (
    correction: { entryId?: string; entry: MemoryEntry } | { entryId: string; isDeleted: true },
    done: PanelChange,
  ) => change(() => engine.correctMemory(branch, { characterId, ...correction }), done);

  async function add(text: string, characterIds: readonly string[]) {
    await engine.remember(branch, { memories: characterIds.map((knower) => ({ characterId: knower, text })) });
    setProblem(undefined);
    setRound((current) => current + 1);
    setAddingTo(undefined);
    onChanged("pinned");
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
        {[...items.filter(({ entry }) => isPinned(entry)), ...items.filter(({ entry }) => !isPinned(entry))].map(
          (item) => {
            const { entry: known } = item;
            const label = labelOf(known);
            const origin =
              item.entry.kind === "grudge"
                ? findOrigin(messages, characterId, item.entry.person, item.firstAfterMessageId)
                : undefined;
            const source = origin ? undefined : findSource(item);
            return (
              <MemoryEntryRow
                key={item.entryId}
                entry={item.entry}
                onShowSource={
                  source === undefined
                    ? undefined
                    : () => {
                        onShowMessage(source);
                      }
                }
                circle={circle}
                label={label}
                origin={
                  origin && {
                    text: origin.text,
                    onShow: () => {
                      onShowMessage(origin.id);
                    },
                  }
                }
                onSave={(entry: MemoryEntry) => correct({ entryId: item.entryId, entry }, "saved")}
                onPin={
                  isPinnable(known)
                    ? (pinned) =>
                        correct(
                          { entryId: item.entryId, entry: withPin(known, pinned) },
                          pinned ? "pinned" : "unpinned",
                        )
                    : undefined
                }
                onDelete={() => remove(item, label)}
              />
            );
          },
        )}
      </ul>
    );
  }

  /** The message of this branch that an entry comes from, or nothing for what the player wrote themselves. */
  function findSource({ entry, firstAfterMessageId, firstSource }: StoredEntry): string | undefined {
    if (entry.kind === "summary") {
      return undefined;
    }
    const episodes =
      entry.kind === "episode" || entry.kind === "fact"
        ? [entry]
        : "episodeIds" in entry
          ? (memory?.episodes ?? [])
              .filter(({ entryId }) => entry.episodeIds.includes(entryId))
              .map((episode) => episode.entry)
          : [];
    const sources = [
      ...episodes.flatMap(({ messageIds = [] }) => messageIds),
      ...(firstSource === "user" ? [] : [firstAfterMessageId]),
    ];
    return sources.find((source) => messages.some((message) => message.id === source));
  }

  const character = characters.find((candidate) => candidate.id === characterId);
  const self = personOf(characterId);
  const isShared = story.cast.length > 1;
  const circle: MemoryCircle = {
    self,
    others: [USER, ...story.cast.map((member) => member.characterId).filter((id) => id !== characterId)].map(personOf),
    temperament: character?.personality.temperament.relationship ?? NEUTRAL,
  };
  const lastReply = messages.findLast((message) => message.author === characterId);
  const appraisal = parseAppraisal(lastReply?.thoughts);
  const emotions = memory?.emotions;
  const temperament = !emotions && character ? createInitialEmotions(character.personality) : undefined;

  const grudges = memory?.grudges ?? [];
  const isForgiven = ({ entry }: (typeof grudges)[number]) => entry.status === "forgiven";
  const heldFirst = [...grudges.filter((item) => !isForgiven(item)), ...grudges.filter(isForgiven)];

  /** How many messages they heard since their memory was last written. */
  const heardSince = countHeard(messages, characterId, memory?.throughMessageId);
  const describeChange = (change: Relationship) =>
    RELATIONSHIP_LEVELS.map(
      (level) => `${t(`story.details.relationshipLevels.${level}`)} ${signed(change[level])}`,
    ).join(", ");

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
  const pinnedCount = [...(memory?.facts ?? []), ...(memory?.episodes ?? [])].filter(({ entry }) =>
    isPinned(entry),
  ).length;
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
            {isShared && memory ? (
              <p className="hint">
                {heardSince === 0
                  ? t("story.details.upToDate", { name: self.name })
                  : t("story.details.quietSince", { name: self.name, count: heardSince })}
              </p>
            ) : null}
            <DetailsSection title={t("story.details.mood")} isTitleHidden>
              {emotions ? (
                <ul className="memories">
                  <MemoryEntryRow
                    key={characterId}
                    entry={emotions.entry}
                    circle={circle}
                    label={t("story.details.mood")}
                    onSave={(entry) => correct({ entry }, "saved")}
                  />
                </ul>
              ) : temperament && character ? (
                <>
                  <ul className="memories">
                    <MemoryEntryRow
                      key={characterId}
                      entry={{ kind: "emotions", ...temperament }}
                      circle={circle}
                      label={t("story.details.mood")}
                      onSave={(entry) => correct({ entry }, "saved")}
                    />
                  </ul>
                  <p className="hint">{t("story.details.temperament")}</p>
                </>
              ) : (
                <p className="quiet">{t("story.details.none")}</p>
              )}
            </DetailsSection>
            <DetailsSection title={t("story.details.grudges")}>
              {memory && grudges.length === 0 ? (
                <p className="quiet">{t("story.details.grudgesNone", { name: self.name })}</p>
              ) : (
                <>
                  {grudges.every(isForgiven) ? null : (
                    <p className="hint">{t("story.details.grudgesHint", { name: self.name })}</p>
                  )}
                  {rows(heldFirst)}
                </>
              )}
            </DetailsSection>
            <DetailsSection title={t("story.details.scene")}>
              {memory?.scene ? (
                <ul className="memories">
                  <MemoryEntryRow
                    key={characterId}
                    entry={memory.scene.entry}
                    circle={circle}
                    label={t("story.details.scene")}
                    onSave={(entry) => correct({ entry }, "saved")}
                    onDelete={() => remove(memory.scene!, t("story.details.scene"))}
                  />
                </ul>
              ) : (
                <p className="quiet">{t("story.details.none")}</p>
              )}
            </DetailsSection>
            <DetailsSection title={t("story.details.intentions")}>{rows(memory?.intentions ?? [])}</DetailsSection>
          </>
        ) : null}

        {tab === "memory" ? (
          <>
            {pinnedCount > 0 ? (
              <p className="hint">
                {t("story.details.pinnedCount", { count: pinnedCount, max: PINS_MAX, name: self.name })}
              </p>
            ) : null}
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
                <DetailsSection
                  key={key}
                  title={t(`story.details.${key}`)}
                  count={key === "summary" ? undefined : items.length}
                >
                  {rows(items)}
                  {key !== "facts" ? null : isAdding ? (
                    <FactForm
                      key={characterId}
                      cast={story.cast.map((member) => personOf(member.characterId))}
                      characterId={characterId}
                      onAdd={add}
                      onCancel={() => {
                        setAddingTo(undefined);
                      }}
                    />
                  ) : pinnedCount >= PINS_MAX ? (
                    <p className="hint">{t("story.details.addFactFull", { name: self.name, max: PINS_MAX })}</p>
                  ) : (
                    <button
                      ref={addButton}
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        setAddingTo(characterId);
                      }}
                    >
                      {t("story.details.addFact")}
                    </button>
                  )}
                </DetailsSection>
              ))}
            {words.length > 0 && kinds.every(({ items }) => items.length === 0) ? (
              <p className="quiet">{t("story.details.noMatch")}</p>
            ) : null}
            <p className="hint">{t("story.details.intro")}</p>
          </>
        ) : null}

        {tab === "thoughts" ? (
          <>
            <DetailsSection title={t("story.details.lastReply")}>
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
                    value={
                      isShared ? (
                        <ul>
                          {listChanges(appraisal).map(({ person, relationshipChange }) => (
                            <li key={person}>
                              {t("story.details.appraisal.toward", {
                                name: personOf(person).name,
                                change: describeChange(relationshipChange),
                              })}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        describeChange(appraisal.relationshipChange)
                      )
                    }
                  />
                  <Term
                    icon="ic-phosphor-bandaids"
                    label={t("story.details.appraisal.grudges")}
                    value={
                      appraisal.grudges?.length ? (
                        <ul>
                          {appraisal.grudges.map(({ id: grudgeId, isNew, person, status, text }) => (
                            <li key={grudgeId}>
                              {t("story.details.appraisal.grudge", {
                                move: isNew ? "new" : status,
                                name: personOf(person).name,
                                text,
                              })}
                            </li>
                          ))}
                        </ul>
                      ) : undefined
                    }
                  />
                </dl>
              ) : (
                <p className="quiet">{t("story.details.appraisal.none")}</p>
              )}
            </DetailsSection>
            {lastReply?.thoughts ? (
              <DetailsSection title={t("story.details.recalled")}>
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
              </DetailsSection>
            ) : null}
            {lastReply?.thoughts?.directions ? (
              <DetailsSection title={t("story.details.followed")}>
                {lastReply.thoughts.directions.length > 0 ? (
                  <ul className="memories is-list" aria-label={t("story.details.followed")}>
                    {lastReply.thoughts.directions.map((text) => (
                      <li key={text} className="memory">
                        <p>{text}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="quiet">{t("story.details.followedNone")}</p>
                )}
              </DetailsSection>
            ) : null}
          </>
        ) : null}

        {tab === "story" ? (
          <>
            <StorySetup
              story={story}
              characters={characters}
              persona={persona}
              personOf={personOf}
              model={model}
              isReplying={activity === "replying"}
              isDirecting={isDirecting}
              onDirectingChange={onDirectingChange}
              onChange={onStoryChange}
            />
            <StoryCost storyId={branch.storyId} messages={messages} activity={activity} />
          </>
        ) : null}
      </div>
    </div>
  );
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/**
 * What led to a grudge: the last thing its person said in front of the character by the message it was first
 * held after, or else that message, as when the character learned of it from somebody else.
 */
function findOrigin(
  messages: readonly Message[],
  characterId: string,
  person: string,
  firstAfterMessageId: string,
): Message | undefined {
  const before = messages.slice(0, messages.findIndex(({ id }) => id === firstAfterMessageId) + 1);
  return before.findLast(({ author, heardBy }) => author === person && heardBy.includes(characterId)) ?? before.at(-1);
}

/** How many messages the character heard, or said, after `messageId`, or in all when there is none. */
function countHeard(messages: readonly Message[], characterId: string, messageId: string | undefined): number {
  const from = messageId === undefined ? 0 : messages.findIndex(({ id }) => id === messageId) + 1;
  return messages.slice(from).filter(({ author, heardBy }) => author === characterId || heardBy.includes(characterId))
    .length;
}

function Term({ icon, label, value }: { icon: string; label: string; value: ReactNode }) {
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
