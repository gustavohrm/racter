import type { Message } from "../stories/schema";
import { CONTEXT_RESERVE_SHARE, SUMMARY_KEEP_SHARE, SUMMARY_TRIGGER_SHARE, type SimulationValues } from "./constants";
import type { Prompt } from "./prompts";

/*
 * The recent messages every step sends as they are, and when the summary takes over the oldest of them, as
 * docs/specs/simulation.md#memory and #cost describe.
 *
 * The window starts after the last message the summary covers, so its start moves only when the summary is
 * rewritten, and the start of every prompt stays the same between rewrites, which caching depends on. The
 * budget caps it: with the summary behind, the window holds the latest messages that fit.
 */

type WindowValues = Pick<SimulationValues, "recentMessagesContextShare" | "charactersPerToken" | "minRecentMessages">;

export interface WindowInput {
  /** The story's messages up to the point the step looks from, oldest first. */
  messages: readonly Message[];
  /** The last message the summary covers, when there is a summary. */
  summaryThroughMessageId: string | undefined;
  /** The model's context window, in tokens. */
  contextLength: number;
  values: WindowValues;
}

/** How many characters the recent messages may hold: a share of the context window, at so many per token. */
export function recentMessageBudget(contextLength: number, values: WindowValues): number {
  return Math.floor(contextLength * values.recentMessagesContextShare * values.charactersPerToken);
}

/**
 * Whether a prompt leaves room in the model's context window for what is not known yet: what Recall finds, the
 * step's task, and the answer.
 */
export function fitsContext(
  { instructions, messages }: Prompt,
  contextLength: number,
  { charactersPerToken }: Pick<SimulationValues, "charactersPerToken">,
): boolean {
  const length = messages.reduce((sum, { content }) => sum + content.length, instructions.length);
  return length <= contextLength * (1 - CONTEXT_RESERVE_SHARE) * charactersPerToken;
}

/** How many of the latest messages fit the budget together. */
function countFitting(messages: readonly Message[], budget: number): number {
  let total = 0;
  let count = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    total += messages[index]!.text.length;
    if (total > budget) {
      break;
    }
    count++;
  }
  return count;
}

function firstUncovered(messages: readonly Message[], summaryThroughMessageId: string | undefined): number {
  if (summaryThroughMessageId === undefined) {
    return 0;
  }
  const index = messages.findIndex(({ id }) => id > summaryThroughMessageId);
  return index < 0 ? messages.length : index;
}

/**
 * The recent messages a step sends: those the summary does not cover, as many as fit the budget, and never
 * fewer than `minRecentMessages` while the story has that many.
 */
export function selectRecentMessages({
  messages,
  summaryThroughMessageId,
  contextLength,
  values,
}: WindowInput): Message[] {
  const budget = recentMessageBudget(contextLength, values);
  let start = Math.max(
    firstUncovered(messages, summaryThroughMessageId),
    messages.length - countFitting(messages, budget),
  );
  start = Math.max(0, Math.min(start, messages.length - values.minRecentMessages));
  return messages.slice(start);
}

/**
 * The oldest messages the summary should take over now, or none.
 *
 * @remarks
 * Once the messages the summary does not cover fill `SUMMARY_TRIGGER_SHARE` of the budget, and number more than
 * `minRecentMessages`, the next replies would push some out of the window, so a large block is retired at once:
 * the oldest, until those left fill at most `SUMMARY_KEEP_SHARE` of it, keeping at least the latest message. The
 * floor is the window's to keep, not the summary's: when `minRecentMessages` messages fill most of the budget,
 * keeping them all uncovered would retire a message or two on every reply, and rewrite the start of every
 * prompt each time, so the window shows some the summary already covers instead. One block holds at most a
 * whole budget, so a summary far behind catches up over several reflections rather than in one huge request.
 */
export function planSummaryRetirement({
  messages,
  summaryThroughMessageId,
  contextLength,
  values,
}: WindowInput): Message[] {
  const budget = recentMessageBudget(contextLength, values);
  const uncovered = messages.slice(firstUncovered(messages, summaryThroughMessageId));
  const total = uncovered.reduce((sum, { text }) => sum + text.length, 0);
  if (total <= budget * SUMMARY_TRIGGER_SHARE || uncovered.length <= values.minRecentMessages) {
    return [];
  }
  const keep = Math.max(1, countFitting(uncovered, budget * SUMMARY_KEEP_SHARE));
  const retiring = uncovered.slice(0, uncovered.length - keep);
  let size = 0;
  const block: Message[] = [];
  for (const message of retiring) {
    size += message.text.length;
    if (size > budget && block.length > 0) {
      break;
    }
    block.push(message);
  }
  return block;
}
