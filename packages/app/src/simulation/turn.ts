import type { ModelInfo, TextProvider } from "../ai/types";
import type { MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { listActive } from "../stories/cast";
import { isInForce } from "../stories/directions";
import { DEFAULT_TALK, hasHeard, listListeners, USER, type Message, type Story } from "../stories/schema";
import { LOT_ROUND_MESSAGES, ONCE_ROUND_MESSAGES, TURN_MESSAGE_CHARACTERS, type SimulationValues } from "./constants";
import { foldMemory } from "./fold";
import { findPerson, nameOf, type StoryCast } from "./people";
import { writeTurn, type TurnLine } from "./prompts";
import { findSceneThrough, listOwnVersions } from "./replies";
import { HeardAnswerSchema, TurnAnswerSchema } from "./schemas";

/*
 * Turn, as docs/specs/simulation.md#who-speaks describes: who heard the latest message, and who speaks next.
 * The model decides both, and the rules here say what it may decide, and what holds when it cannot.
 */

/** Who speaks next, and whether they interrupt. */
export interface NextSpeaker {
  characterId: string;
  isCuttingIn: boolean;
}

export interface TurnInput {
  /** Any member's view of the story: Turn reads only names from it. */
  cast: StoryCast;
  model: ModelInfo;
  /** Every message of the story, oldest first; the last is the one to decide about. */
  messages: readonly Message[];
  scene: MemoryEntryOf<"scene"> | undefined;
  /** Who could speak next. Left out, Turn settles only who heard. */
  speakers?: readonly string[];
  /** True for a round's first answer, which a character always gives. */
  isFirst: boolean;
  values: Pick<SimulationValues, "turnMessages">;
  signal: AbortSignal | undefined;
}

export interface TurnDecision {
  /** The characters who heard the latest message. */
  heardBy: string[];
  /** Who speaks next, or `undefined` when it is the user's turn, or was not asked. */
  next: NextSpeaker | undefined;
}

/** How many messages from characters a story allows in a row. */
export function roundLimit({ talk = DEFAULT_TALK }: Story, values: Pick<SimulationValues, "maxRoundMessages">): number {
  return { once: ONCE_ROUND_MESSAGES, few: values.maxRoundMessages, lot: LOT_ROUND_MESSAGES }[talk];
}

/**
 * Who hears a message until Turn says otherwise, and for good when it cannot: whoever heard the message before
 * it, its author among them. A character alone with the user hears everything.
 */
export function presumeListeners(story: Story, author: string, previous: Message | undefined): string[] {
  const listeners = listListeners(story, author);
  return !previous || listActive(story.cast).length === 1
    ? listeners
    : listeners.filter((characterId) => hasHeard(previous, characterId));
}

/**
 * The scene Turn directs from, since each character keeps their own: the one that accounts
 * for the latest message, whoever's it is. Turn may read any of them, because it says only who heard and who speaks.
 *
 * @param versions - Every character's versions, in any order.
 */
export function findLatestScene(versions: readonly MemoryVersion[]): MemoryEntryOf<"scene"> | undefined {
  let latest: { scene: MemoryEntryOf<"scene">; through: string } | undefined;
  for (const characterId of new Set(versions.map((version) => version.characterId))) {
    const own = listOwnVersions(versions, characterId);
    const scene = foldMemory(own).scene?.entry;
    const through = findSceneThrough(own);
    if (scene && (!latest || through > latest.through)) {
      latest = { scene, through };
    }
  }
  return latest?.scene;
}

/** The character who first answered the user's latest message that got an answer. */
function findLastSpokenTo(messages: readonly Message[]): string | undefined {
  for (let index = messages.length - 2; index >= 0; index--) {
    const answer = messages[index + 1]!.author;
    if (messages[index]!.author === USER && answer !== USER) {
      return answer;
    }
  }
  return messages.findLast(({ author }) => author !== USER)?.author;
}

/** Short words a name can hold that say nothing about who is meant, as in "The Keeper of Ash". */
const MIN_NAME_WORD = 3;
const NAME_FILLERS = new Set(["the", "and", "von", "van", "del", "der"]);

/** Where a text first names somebody, by their whole name or a word of it, or `undefined`. */
function findMention(text: string, name: string): number | undefined {
  const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const parts = words(name);
  const telling = parts.filter((word) => word.length >= MIN_NAME_WORD && !NAME_FILLERS.has(word));
  // A name with nothing longer, such as "Jo", is all there is to go by.
  const named = new Set(telling.length ? telling : parts);
  const index = words(text).findIndex((word) => named.has(word));
  return index < 0 ? undefined : index;
}

/**
 * Who answers when Turn could not say: the character the latest message names, else the one last spoken to, else
 * the last who spoke, else the first of the cast, always out of those who heard it when somebody did.
 */
export function guessSpeaker(
  cast: StoryCast,
  messages: readonly Message[],
  speakers: readonly string[],
): string | undefined {
  const latest = messages.at(-1);
  const heard = speakers.filter((characterId) => latest && hasHeard(latest, characterId));
  const candidates = heard.length ? heard : speakers;
  const [named] = candidates
    .flatMap((characterId) => {
      const at = latest && findMention(latest.text, nameOf(cast, characterId));
      return at === undefined ? [] : [{ characterId, at }];
    })
    .sort((a, b) => a.at - b.at);
  return [
    named?.characterId,
    findLastSpokenTo(messages),
    messages.findLast(({ author }) => candidates.includes(author))?.author,
    candidates[0],
  ].find((characterId) => characterId !== undefined && candidates.includes(characterId));
}

function writeLines({ cast, messages, values }: TurnInput): TurnLine[] {
  const latest = messages.at(-1);
  return messages.slice(-values.turnMessages).map((message) => {
    const isPartlyHeard =
      message !== latest && listListeners(cast.story, message.author).some((id) => !message.heardBy.includes(id));
    return {
      author: nameOf(cast, message.author),
      ...(isPartlyHeard ? { heardBy: message.heardBy.map((id) => nameOf(cast, id)) } : {}),
      text:
        message.text.length > TURN_MESSAGE_CHARACTERS
          ? `…${message.text.slice(-TURN_MESSAGE_CHARACTERS)}`
          : message.text,
    };
  });
}

/**
 * Asks the model who heard the latest message and, given `speakers`, who speaks next.
 *
 * @remarks
 * A name that is nobody's, or nobody's who could have heard or spoken, is dropped: `next` is then `undefined`,
 * as when it is the user's turn.
 *
 * @throws {@link ProviderError} when the request fails.
 */
export async function runTurn(provider: TextProvider, input: TurnInput): Promise<TurnDecision> {
  const { cast, model, messages, speakers, isFirst, scene, signal } = input;
  const latest = messages.at(-1)!;
  const listeners = listListeners(cast.story, latest.author);
  const lastSpokenTo = isFirst ? findLastSpokenTo(messages) : undefined;
  const nameAll = (ids: readonly string[]) => ids.map((id) => nameOf(cast, id));
  const prompt = writeTurn({
    persona: cast.persona.name,
    names: nameAll(listActive(cast.story.cast)),
    story: cast.story,
    scene,
    lines: writeLines(input),
    directions: (cast.story.directions ?? []).filter(isInForce).map(({ text, characterId }) => ({
      text,
      ...(characterId === undefined ? {} : { character: nameOf(cast, characterId) }),
    })),
    question: {
      author: nameOf(cast, latest.author),
      listeners: nameAll(listeners),
      ...(speakers ? { speakers: nameAll(speakers) } : {}),
      ...(lastSpokenTo && speakers?.includes(lastSpokenTo) ? { lastSpokenTo: nameOf(cast, lastSpokenTo) } : {}),
      isFirst,
    },
  });
  const request = { model, name: "turn", ...prompt, signal };
  const answer = speakers
    ? await provider.generateObject({ ...request, schema: TurnAnswerSchema })
    : { ...(await provider.generateObject({ ...request, schema: HeardAnswerSchema })), next: "", isCuttingIn: false };
  const heard = new Set(answer.heard.map((name) => findPerson(cast, name)));
  const next = findPerson(cast, answer.next);
  return {
    heardBy: listeners.filter((characterId) => heard.has(characterId)),
    next:
      next !== undefined && speakers?.includes(next)
        ? { characterId: next, isCuttingIn: answer.isCuttingIn }
        : undefined,
  };
}
