import { useCallback, useId, useState } from "react";
import type { ReactNode } from "react";

import { i18n, useT } from "../i18n";
import type { MemoryEntryOf } from "../memory/schema";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { createInitialEmotions, type CharacterMemory } from "../simulation";
import type { Person } from "../stories/people";
import { RELATIONSHIP_LEVELS, USER, type Branch, type Character, type Message } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";
import { excerpt } from "../ui/excerpt";
import { Loading } from "../ui/loading";
import { Modal } from "../ui/modal";
import { Tabs } from "../ui/tabs";
import { EntryText } from "./memory-entry";
import { levelsToward, type MemoryCircle } from "./memory-fields";
import { MessageMarkdown } from "./message-markdown";

type CompareTab = "story" | "feelings" | "memory";
const TABS: readonly CompareTab[] = ["story", "feelings", "memory"];
const SPLIT_MAX = 140;

const NEUTRAL = { trust: 0, affection: 0, tension: 0 };

/** One of the two, as it stands. */
interface Side {
  branch: Branch;
  label: string;
  /** The whole of it, from the story's first message. */
  messages: Message[];
  castIds: string[];
  memories: ReadonlyMap<string, CharacterMemory>;
}

type Pair<T> = readonly [T, T];

export interface CompareBranchesProps {
  /** The one being played first, then the other, with what each is called. */
  branches: Pair<{ branch: Branch; label: string }>;
  characters: readonly Character[];
  personOf: (id: string) => Person;
  onClose: () => void;
}

/** Two branches side by side, from where they part, out of what is stored. */
export function CompareBranches({ branches, characters, personOf, onClose }: CompareBranchesProps) {
  const t = useT();
  const { storage, engine } = useServices();
  const id = useId();
  const [tab, setTab] = useState<CompareTab>("story");
  // Read once: it shows how the two stood when it opened, and the screen behind it may go on.
  const [asked] = useState(branches);
  const load = useCallback(async (): Promise<Pair<Side>> => {
    const read = async ({ branch, label }: { branch: Branch; label: string }): Promise<Side> => {
      const ref = { storyId: branch.storyId, branchId: branch.id };
      const castIds = branch.cast.map(({ characterId }) => characterId);
      const [messages, ...memories] = await Promise.all([
        storage.messages.list(ref),
        ...castIds.map(async (characterId) => [characterId, await engine.readMemory(ref, characterId)] as const),
      ]);
      return { branch, label, messages, castIds, memories: new Map(memories) };
    };
    return Promise.all([read(asked[0]), read(asked[1])]);
  }, [storage, engine, asked]);
  const [read, reload] = useResource(load);

  return (
    <Modal title={t("story.compare.title")} closeLabel={t("story.versions.close")} isWide onClose={onClose}>
      <Tabs
        id={id}
        label={t("story.compare.title")}
        tabs={TABS.map((name) => ({ id: name, label: t(`story.compare.${name}`) }))}
        value={tab}
        onChange={setTab}
      />
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a tab panel that scrolls takes focus. */}
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} tabIndex={0} className="compare">
        {read.status === "loading" ? <Loading label={t("story.compare.reading")} /> : null}
        {read.status === "failed" ? <ErrorAlert message={read.message} onRetry={reload} /> : null}
        {read.status === "ready" ? (
          <>
            <div className="compare-head" aria-hidden="true">
              <span>{read.value[0].label}</span>
              <span>{read.value[1].label}</span>
            </div>
            {tab === "story" ? <Lines sides={read.value} personOf={personOf} /> : null}
            {tab === "feelings" ? <Feelings sides={read.value} characters={characters} personOf={personOf} /> : null}
            {tab === "memory" ? <Remembered sides={read.value} personOf={personOf} /> : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}

/** What is the same thing on each side, next to each other, or one under the other where there is no room. */
function Columns({ sides, children }: { sides: Pair<Side>; children: (side: Side, at: 0 | 1) => ReactNode }) {
  return (
    <div className="compare-pair">
      {([0, 1] as const).map((at) => (
        <section key={at} className="compare-side" aria-label={sides[at].label}>
          <p className="compare-label" aria-hidden="true">
            {sides[at].label}
          </p>
          {children(sides[at], at)}
        </section>
      ))}
    </div>
  );
}

function Lines({ sides, personOf }: { sides: Pair<Side>; personOf: (id: string) => Person }) {
  const t = useT();
  const [one, other] = sides;
  const until = one.messages.findIndex((message, index) => message.id !== other.messages[index]?.id);
  const splitAt = until < 0 ? Math.min(one.messages.length, other.messages.length) : until;
  const last = one.messages[splitAt - 1];
  return (
    <>
      <p className="hint">
        {last?.text
          ? t("story.compare.after", { text: excerpt(last.text, SPLIT_MAX) })
          : splitAt === 0
            ? t("story.compare.fromStart")
            : t("story.compare.same")}
      </p>
      <Columns sides={sides}>
        {({ messages }) =>
          messages.length > splitAt ? (
            <ol className="compare-lines">
              {messages.slice(splitAt).map((message) => (
                <li key={message.id}>
                  <strong>{personOf(message.author).name}</strong>
                  {message.text ? <MessageMarkdown text={message.text} /> : <p>{t("story.message.empty")}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="quiet">{t("story.compare.nothingSaid")}</p>
          )
        }
      </Columns>
    </>
  );
}

/** Everybody in either, the cast of the one being played first. */
function listEverybody([one, other]: Pair<Side>): string[] {
  return [...new Set([...one.castIds, ...other.castIds])];
}

function Feelings({
  sides,
  characters,
  personOf,
}: {
  sides: Pair<Side>;
  characters: readonly Character[];
  personOf: (id: string) => Person;
}) {
  const t = useT();
  const shared = new Set(sides[0].castIds.filter((id) => sides[1].castIds.includes(id)));

  return listEverybody(sides).map((characterId) => {
    const character = characters.find(({ id }) => id === characterId);
    const circle: MemoryCircle = {
      self: personOf(characterId),
      // Somebody only one of the two has met has nothing to be held against.
      others: [USER, ...[...shared].filter((id) => id !== characterId)].map(personOf),
      temperament: character?.personality.temperament.relationship ?? NEUTRAL,
    };
    const felt = ({ memories }: Side): MemoryEntryOf<"emotions"> | undefined =>
      memories.has(characterId)
        ? (memories.get(characterId)?.emotions?.entry ??
          (character && { kind: "emotions", ...createInitialEmotions(character.personality) }))
        : undefined;
    const [one, other] = sides.map(felt);
    const changed = circle.others.filter(({ id }) => {
      if (!one || !other) {
        return true;
      }
      const [here, there] = [levelsToward(one, id, circle), levelsToward(other, id, circle)];
      return RELATIONSHIP_LEVELS.some((level) => here[level] !== there[level]);
    });
    const unchanged = circle.others.filter((person) => !changed.includes(person));
    const isSame = one !== undefined && other !== undefined && one.mood === other.mood && changed.length === 0;
    return (
      <section key={characterId} className="compare-person">
        <h3>{circle.self.name}</h3>
        {isSame ? (
          <p className="quiet">{t("story.compare.sameFeelings", { mood: one.mood })}</p>
        ) : (
          <>
            <Columns sides={sides}>
              {(side, at) => {
                const entry = at === 0 ? one : other;
                return entry ? (
                  <EntryText entry={entry} circle={{ ...circle, others: changed }} isNamed={circle.others.length > 1} />
                ) : (
                  <p className="quiet">
                    {t(side.castIds.includes(characterId) ? "story.details.none" : "story.compare.absent")}
                  </p>
                );
              }}
            </Columns>
            {unchanged.length > 0 ? (
              <p className="quiet">
                {t("story.compare.sameToward", { names: i18n.formatList(unchanged.map(({ name }) => name)) })}
              </p>
            ) : null}
          </>
        )}
      </section>
    );
  });
}

function Remembered({ sides, personOf }: { sides: Pair<Side>; personOf: (id: string) => Person }) {
  const t = useT();
  const textsOf = ({ memories }: Side, characterId: string, kind: "facts" | "episodes") =>
    memories.get(characterId)?.[kind].map(({ entry }) => entry.text) ?? [];

  return listEverybody(sides).map((characterId) => {
    const own = ([0, 1] as const).map((at) =>
      (["facts", "episodes"] as const).flatMap((kind) => {
        const known = new Set(textsOf(sides[at === 0 ? 1 : 0], characterId, kind));
        const texts = textsOf(sides[at], characterId, kind).filter((text) => !known.has(text));
        return texts.length > 0 ? [{ kind, texts }] : [];
      }),
    );
    return (
      <section key={characterId} className="compare-person">
        <h3>{personOf(characterId).name}</h3>
        {own.every((groups) => groups.length === 0) ? (
          <p className="quiet">{t("story.compare.sameMemory")}</p>
        ) : (
          <Columns sides={sides}>
            {(side, at) =>
              own[at]!.length > 0 ? (
                own[at]!.map(({ kind, texts }) => (
                  <div key={kind} className="compare-known">
                    <h4>{t(`story.details.${kind}`)}</h4>
                    <ul>
                      {texts.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </div>
                ))
              ) : (
                <p className="quiet">
                  {t(side.castIds.includes(characterId) ? "story.compare.nothingMore" : "story.compare.absent")}
                </p>
              )
            }
          </Columns>
        )}
      </section>
    );
  });
}
