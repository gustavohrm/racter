import { number, object, string } from "@codenhub/validation";

import type { Tool } from "../ai/types";
import { EmbedderError, type Embedder } from "../memory/types";
import { USER, type Message } from "../stories/schema";
import { MAX_TOOL_OUTPUT_CHARACTERS, MAX_TOOL_RESULTS, TOOL_MESSAGE_CHARACTERS } from "./constants";
import type { CurrentEntry } from "./fold";
import { NOTHING_FOUND, TOOL_DESCRIPTIONS, type StoryCast } from "./prompts";
import { rankMemories } from "./recall";
import { createTermIndex } from "./text-search";

/*
 * The tools docs/specs/simulation.md#recall offers a model that supports tool calls during Appraise: messages
 * by words, messages by stretch of the story, and episodes of a kind. Every answer is bounded, so a tool can
 * never fill the context window with a long story.
 */

export interface AppraisalToolsInput {
  cast: StoryCast;
  /** The story's messages up to the user's latest, oldest first. */
  messages: readonly Message[];
  episodes: readonly CurrentEntry<"episode">[];
  embedder: Embedder;
}

/** Cuts text to a length, marking the cut. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

function bounded(lines: readonly string[]): string {
  if (lines.length === 0) {
    return NOTHING_FOUND;
  }
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    size += line.length + 1;
    if (size > MAX_TOOL_OUTPUT_CHARACTERS) {
      break;
    }
    kept.push(line);
  }
  return kept.length ? kept.join("\n") : clip(lines[0]!, MAX_TOOL_OUTPUT_CHARACTERS);
}

/** Builds the Appraise tools over one story's messages and episodes. */
export function createAppraisalTools({ cast, messages, episodes, embedder }: AppraisalToolsInput): Tool<never>[] {
  const writeMessage = (message: Message, position: number) =>
    `#${position} ${message.author === USER ? cast.persona.name : cast.character.name}: ${clip(message.text.replaceAll("\n", " "), TOOL_MESSAGE_CHARACTERS)}`;

  const searchMessages: Tool<{ words: string }> = {
    name: "search_messages",
    description: TOOL_DESCRIPTIONS.searchMessages,
    input: object({ words: string({ min: 1, max: 200 }) }),
    async execute({ words }) {
      const scores = createTermIndex(messages.map(({ text }) => text)).score(words);
      const found = scores
        .map((score, index) => ({ score, index }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, MAX_TOOL_RESULTS)
        .sort((a, b) => a.index - b.index);
      return bounded(found.map(({ index }) => writeMessage(messages[index]!, index + 1)));
    },
  };

  const readMessages: Tool<{ from: number; to: number }> = {
    name: "read_messages",
    description: TOOL_DESCRIPTIONS.readMessages,
    input: object({
      from: number({ int: true, min: 1, max: 1_000_000 }),
      to: number({ int: true, min: 1, max: 1_000_000 }),
    }),
    async execute({ from, to }) {
      const start = Math.min(from, to) - 1;
      const end = Math.min(Math.max(from, to), start + MAX_TOOL_RESULTS);
      return bounded(messages.slice(start, end).map((message, offset) => writeMessage(message, start + offset + 1)));
    },
  };

  const findEpisodes: Tool<{ about: string }> = {
    name: "find_episodes",
    description: TOOL_DESCRIPTIONS.findEpisodes,
    input: object({ about: string({ min: 1, max: 200 }) }),
    async execute({ about }, signal) {
      // A tool's failure would fail the whole appraisal, so a search by meaning that cannot run falls back to
      // words, as Recall does.
      let queryVectors: Float32Array[] | undefined;
      try {
        queryVectors = await embedder.embed([about], signal);
      } catch (error) {
        signal?.throwIfAborted();
        if (!(error instanceof EmbedderError)) {
          throw error;
        }
      }
      const ranked = rankMemories({
        items: episodes,
        queries: [about],
        queryVectors,
        embedderModel: embedder.model,
        messageIds: messages.map(({ id }) => id),
        limit: MAX_TOOL_RESULTS,
      });
      return bounded(ranked.map(({ item }) => `- ${item.entry.text}`));
    },
  };

  return [searchMessages, readMessages, findEpisodes] as Tool<never>[];
}
