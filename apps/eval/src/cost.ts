import {
  ProviderError,
  type ModelInfo,
  type ObjectRequest,
  type TextProvider,
  type TextRequest,
} from "@racter/app/ai/types";
import { STARTING_VALUES } from "@racter/app/simulation";
import { planSummaryRetirement, recentMessageBudget, selectRecentMessages } from "@racter/app/simulation/window";
import { hasHeard, USER, type Message } from "@racter/app/stories/schema";

import { judgedStory, type Transcript } from "./data.ts";
import { EvalError } from "./files.ts";
import { contextFor, serializePair, type Pair } from "./judge.ts";
import { messagesFor, type Session } from "./memory.ts";

export function price(model: ModelInfo, chars: { input: number; output: number }): number {
  const { input, output } = model.pricing;
  if (input === null || output === null || input < 0 || output < 0) {
    throw new EvalError("A selected model has no usable price.");
  }
  const cost = (Math.ceil(chars.input / 4) * input + Math.ceil(chars.output / 4) * output) / 1_000_000;
  if (!Number.isFinite(cost)) {
    throw new EvalError("Invalid model price.");
  }
  return cost;
}

export function meter(
  provider: TextProvider,
  { budget, refused = () => false }: { budget: number; refused?: () => boolean },
) {
  let spent = 0;
  let blocked = false;
  function stopAtBudget() {
    if (spent >= budget || refused()) {
      blocked = true;
    }
    return blocked;
  }
  function start(request: TextRequest) {
    if (stopAtBudget()) {
      throw new ProviderError({ provider: provider.id, kind: "aborted" });
    }
    const input = request.messages.reduce((sum, m) => sum + m.content.length, request.instructions.length);
    // The key usage check can still refuse this request before dispatch.
    return price(request.model, { input, output: 0 });
  }
  const metered: TextProvider = {
    ...provider,
    async generateObject<T>(request: ObjectRequest<T>) {
      const prompt = start(request);
      let result: T;
      try {
        result = await provider.generateObject(request);
      } catch (error) {
        if (error instanceof ProviderError && !refused()) {
          spent += prompt;
        }
        throw error;
      }
      spent += prompt + price(request.model, { input: 0, output: JSON.stringify(result).length });
      return result;
    },
    async *streamText(request) {
      const prompt = start(request);
      let received = false;
      let output = 0;
      try {
        for await (const event of provider.streamText(request)) {
          received = true;
          if (event.type === "text") {
            output += event.text.length;
          }
          yield event;
        }
      } catch (error) {
        if (error instanceof ProviderError && !refused()) {
          received = true;
        }
        throw error;
      } finally {
        if (received) {
          spent += prompt + price(request.model, { input: 0, output });
        }
      }
    },
  };
  return { provider: metered, spent: () => spent, blocked: () => blocked, stopAtBudget };
}

// Character allowances for instructions, memory, and outputs not yet generated.
const NOTES = 4000;
const ANSWER = 1200;
const REFLECTION = 2000;
const VERDICT = 400;
export function estimatePlay(session: Session, cached: boolean): number {
  return session.transcript.cast.reduce((sum, { id }) => sum + estimateCharacter(session, id, cached), 0);
}

/** What one character's memory and probe replies cost, over the messages they said or heard. */
function estimateCharacter(session: Session, characterId: string, cached: boolean): number {
  const { model, transcript, options } = session;
  const { steps } = options;
  const values = { ...STARTING_VALUES, ...options.values };
  const messages = messagesFor(transcript);
  const isAlone = transcript.cast.length === 1;
  const character = transcript.cast.find(({ id }) => id === characterId);
  const cast = JSON.stringify([character, transcript.persona, ...(isAlone ? [] : [transcript.story])]).length;
  const firstUser = messages.findIndex((m) => m.author === USER);
  const history: Message[] = [];
  let through: string | undefined;
  let replies = 0;
  let sinceReply = 0;
  let total = 0;
  for (const [index, message] of messages.entries()) {
    if (hasHeard(message, characterId)) {
      history.push(message);
      sinceReply++;
    }
    const window = { messages: history, contextLength: model.contextLength, values, summaryThroughMessageId: through };
    const input = cast + NOTES + selectRecentMessages(window).reduce((sum, m) => sum + m.text.length, 0);
    const cost = (output: number, extra = 0) => price(model, { input: input + extra, output });
    const reflectionCost = (number: number, extra: number) =>
      cost(REFLECTION, extra) + (number % values.beliefRevisionInterval === 0 ? cost(ANSWER, extra) : 0);
    if (firstUser >= 0 && index > firstUser && message.author === characterId) {
      replies++;
      sinceReply = 0;
      const retiring = planSummaryRetirement(window);
      if (!cached) {
        total += reflectionCost(replies, 0);
        if (retiring.length) {
          total += cost(
            REFLECTION,
            retiring.reduce((sum, m) => sum + m.text.length, 0),
          );
        }
      }
      through = retiring.at(-1)?.id ?? through;
    }
    for (const probe of transcript.probes.filter((p) => p.point === index + 1)) {
      const speakers = probe.speakers ?? [probe.to ?? characterId];
      if (!speakers.includes(characterId)) {
        continue;
      }
      const extra = probe.message.length;
      if (!isAlone) {
        const latest = messages.slice(Math.max(0, index + 1 - values.turnMessages), index + 1);
        const read = latest.reduce((sum, m) => sum + m.text.length, cast + extra);
        total += price(model, { input: read, output: VERDICT });
        // Everyone but the last to speak reflects before the round goes on, and so does whoever was quiet for long.
        if (speakers.at(-1) !== characterId || sinceReply > values.maxQuietMessages) {
          total += cost(REFLECTION, extra);
        }
      }
      // The baseline's notes hold at most what the reflections so far may have written, up to their budget.
      const notes =
        options.design === "baseline"
          ? Math.min(replies * REFLECTION, recentMessageBudget(model.contextLength, values))
          : 0;
      total += cost(ANSWER, extra + notes);
      if (options.design === "baseline") {
        continue;
      }
      if (steps?.recall !== false) {
        total += cost(VERDICT, extra);
      }
      if (steps?.appraise !== false) {
        total += cost(ANSWER, extra);
        if (steps?.check !== false) {
          total += values.maxAppraisalRevisions * (cost(VERDICT, extra) + cost(ANSWER, extra));
        }
      }
    }
  }
  return total;
}

export function estimateJudgments(model: ModelInfo, transcript: Transcript): number {
  return transcript.probes
    .filter((p) => p.checks)
    .reduce((sum, probe) => {
      const input =
        serializePair({ ...contextFor(judgedStory(transcript, probe), probe), A: "", B: "" }).length +
        2 * ANSWER +
        VERDICT;
      return sum + price(model, { input, output: VERDICT });
    }, 0);
}

export function estimateSavedPair(model: ModelInfo, pair: Pair) {
  return price(model, { input: serializePair(pair).length + VERDICT, output: VERDICT });
}
