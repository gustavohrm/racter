import { formatIssue } from "@codenhub/validation";

import { describeIssue, invalidOutput } from "./errors";
import type {
  KeyCheck,
  ModelInfo,
  ObjectRequest,
  ProviderErrorKind,
  TextEvent,
  TextProvider,
  TextRequest,
  FinishReason,
} from "./types";
import { ProviderError } from "./types";

export interface ScriptedStreamFailure {
  kind: ProviderErrorKind;
  at: number;
  /** Whether the failure is the provider's content filter. */
  isBlocked?: boolean;
}

export interface ScriptedStreamReply {
  chunks: readonly string[];
  finishReason?: FinishReason;
  failure?: ScriptedStreamFailure;
  /** Shorthand accepted by evaluation tests. */
  failureKind?: ProviderErrorKind;
  /** Optional delay before each chunk, in scheduler units. */
  delayMs?: number;
  /** What the reply cost, in US dollars, reported once it has finished. */
  cost?: number;
}

export interface ScriptedToolCall {
  name: string;
  input: unknown;
}

export interface ScriptedObjectReply {
  value?: unknown;
  raw?: string;
  toolCalls?: readonly ScriptedToolCall[];
  /** What this answer cost, in US dollars. */
  cost?: number;
}

export interface ScriptedRequestLog {
  operation: "listModels" | "checkKey" | "streamText" | "generateObject";
  key?: string;
  request?: {
    modelId: string;
    instructionLength: number;
    messageCount: number;
    cacheBreakpointCount: number;
  };
}

export interface ScriptedProviderScript {
  models?: readonly ModelInfo[];
  keyAnswers?: Readonly<Record<string, KeyCheck | ProviderErrorKind>>;
  streamReplies?: readonly ScriptedStreamReply[];
  objectReplies?: readonly (ScriptedObjectReply | unknown)[];
  /** Aliases make the reference provider convenient in external evaluation tests. */
  streams?: readonly ScriptedStreamReply[];
  objects?: readonly (ScriptedObjectReply | unknown)[];
  scheduler?: { delay(ms: number, signal?: AbortSignal): Promise<void> };
  log?: ScriptedRequestLog[];
  objectRequestObserver?: (request: ObjectRequest<unknown>) => void;
}

const defaultModel: ModelInfo = {
  id: "scripted/model",
  name: "Scripted model",
  contextLength: 16_000,
  pricing: { input: 0, output: 0 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};

function requestSummary(request: TextRequest): NonNullable<ScriptedRequestLog["request"]> {
  return {
    modelId: request.model.id,
    instructionLength: request.instructions.length,
    messageCount: request.messages.length,
    cacheBreakpointCount: request.messages.filter((message) => message.isCacheBreakpoint).length,
  };
}

/** Creates a deterministic, no-network provider used by app and conformance tests. */
export function createScriptedProvider(
  script: ScriptedProviderScript = {},
): TextProvider & { readonly log: ScriptedRequestLog[] } {
  const logs = script.log ?? [];
  const streamReplies = [...(script.streamReplies ?? script.streams ?? [])];
  const objectReplies = [...(script.objectReplies ?? script.objects ?? [])];
  const scheduler = script.scheduler ?? { delay: async () => undefined };
  const provider: TextProvider & { readonly log: ScriptedRequestLog[] } = {
    id: "openrouter",
    log: logs,
    async listModels() {
      logs.push({ operation: "listModels" });
      return [...(script.models ?? [defaultModel])];
    },
    async checkKey(_key) {
      // The key is deliberately omitted from the request log. Logs must remain safe to inspect.
      logs.push({ operation: "checkKey" });
      const answer = script.keyAnswers?.[_key];
      if (typeof answer === "string") {
        throw new ProviderError({ provider: "openrouter", kind: answer });
      }
      return answer ?? { valid: true };
    },
    streamText(request) {
      logs.push({ operation: "streamText", request: requestSummary(request) });
      const reply: ScriptedStreamReply = streamReplies.shift() ?? { chunks: [""], finishReason: "stop" };
      const failure = () =>
        new ProviderError({
          provider: "openrouter",
          kind: reply.failure?.kind ?? reply.failureKind!,
          isBlocked: reply.failure?.isBlocked,
        });
      return (async function* (): AsyncGenerator<TextEvent> {
        if (request.signal?.aborted) {
          throw new ProviderError({ provider: "openrouter", kind: "aborted" });
        }
        for (let index = 0; index < reply.chunks.length; index += 1) {
          if (request.signal?.aborted) {
            throw new ProviderError({ provider: "openrouter", kind: "aborted" });
          }
          if (reply.delayMs) {
            // Streaming is intentionally ordered so the scheduler can abort between chunks.
            // oxlint-disable-next-line no-await-in-loop
            await scheduler.delay(reply.delayMs, request.signal);
          }
          if (request.signal?.aborted) {
            throw new ProviderError({ provider: "openrouter", kind: "aborted" });
          }
          if (
            (reply.failure && index === reply.failure.at) ||
            (reply.failureKind && index === (reply.failure?.at ?? 0))
          ) {
            throw failure();
          }
          yield { type: "text", text: reply.chunks[index]! };
        }
        if ((reply.failure && reply.failure.at >= reply.chunks.length) || (reply.failureKind && !reply.failure)) {
          throw failure();
        }
        if (reply.cost !== undefined) {
          request.onCost?.(reply.cost);
        }
        yield { type: "finish", reason: reply.finishReason ?? "stop" };
      })();
    },
    async generateObject<T>(request: ObjectRequest<T>): Promise<T> {
      logs.push({ operation: "generateObject", request: requestSummary(request) });
      const maxToolCalls = request.maxToolCalls ?? 3;
      let calls = 0;
      let retryFailure = "";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const attemptRequest =
          attempt === 0
            ? request
            : {
                ...request,
                instructions: `${request.instructions}\nValidation failure: ${retryFailure}`,
              };
        script.objectRequestObserver?.(attemptRequest as ObjectRequest<unknown>);
        const queued = objectReplies.shift();
        const reply: ScriptedObjectReply =
          queued &&
          typeof queued === "object" &&
          ("value" in (queued as object) || "raw" in (queued as object) || "toolCalls" in (queued as object))
            ? (queued as ScriptedObjectReply)
            : { value: queued };
        if (reply.cost !== undefined) {
          request.onCost?.(reply.cost);
        }
        for (const call of reply.toolCalls ?? []) {
          if (calls >= maxToolCalls) {
            break;
          }
          calls += 1;
          const selected = attemptRequest.tools?.find((tool) => tool.name === call.name);
          if (!selected) {
            throw new ProviderError({
              provider: "openrouter",
              kind: "invalid-request",
              cause: { providerMessage: "Unknown scripted tool" },
            });
          }
          // Tool calls are ordered as the model emitted them.
          // oxlint-disable-next-line no-await-in-loop
          const checked = await selected.input(call.input);
          if (!checked.ok) {
            throw new ProviderError({
              provider: "openrouter",
              kind: "invalid-request",
              cause: { providerMessage: formatIssue(checked.error.issues[0]) },
            });
          }
          // oxlint-disable-next-line no-await-in-loop
          await selected.execute(checked.value as never, attemptRequest.signal);
        }
        let value: unknown =
          reply.raw === undefined
            ? reply.value
            : (() => {
                try {
                  return JSON.parse(reply.raw) as unknown;
                } catch {
                  return reply.raw;
                }
              })();
        // Attempts are sequential so the next queued answer represents the retry.
        // oxlint-disable-next-line no-await-in-loop
        const checked = await attemptRequest.schema(value);
        if (checked.ok) {
          return checked.value;
        }
        // The real adapter names this issue in the retry prompt. The scripted implementation consumes the next queue item.
        retryFailure = describeIssue(checked.error.issues[0]);
        if (attempt === 1) {
          break;
        }
        value = undefined;
      }
      throw invalidOutput(retryFailure);
    },
  };
  return provider;
}
