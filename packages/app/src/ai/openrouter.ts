import { array, formatIssue, guard, object, standardJsonSchema, toJsonSchema } from "@codenhub/validation";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, isStepCount, NoObjectGeneratedError, Output, streamText, tool } from "ai";
import type { ModelMessage, ToolSet } from "ai";

import { describeIssue, invalidOutput, streamErrorToProviderError, toProviderError } from "./errors";
import type {
  FinishReason,
  KeyCheck,
  ModelInfo,
  ObjectRequest,
  PromptMessage,
  TextEvent,
  TextProvider,
  TextRequest,
  Tool,
} from "./types";
import { ProviderError } from "./types";

const OPENROUTER_ORIGIN = "https://openrouter.ai";
const MODELS_URL = `${OPENROUTER_ORIGIN}/api/v1/models`;
/** The models OpenRouter puts in its roleplay category. Like the whole list, it needs no key. */
const ROLEPLAY_MODELS_URL = `${MODELS_URL}?category=roleplay`;
const CHAT_PATH = "/api/v1/chat/completions";
const KEY_URL = `${OPENROUTER_ORIGIN}/api/v1/key`;
const MAX_MODELS = 2_000;
const MAX_MODEL_STRING = 1_000;
const MAX_JSON_SCAN_LENGTH = 1_000_000;
/** The most tokens any answer may take, as docs/specs/providers.md#replies records, with why. */
const MAX_ANSWER_TOKENS = 16_000;
/** A limit that takes this share of the model's window, or more, is not sent: the prompt might not fit beside it. */
const MAX_ANSWER_WINDOW_SHARE = 0.25;
const TOO_LONG = "The answer was too long and was cut off";

interface OpenRouterModelPayload {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
  supported_parameters?: unknown;
  reasoning?: unknown;
  endpoints?: unknown;
  canonical_slug?: unknown;
  top_provider?: unknown;
}

const EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;

interface OpenRouterModel extends ModelInfo {
  minimumReasoning?: { effort: "none" | (typeof EFFORTS)[number] } | { enabled: false };
  /** The most tokens the model may answer with, where it is listed as fewer than any answer may take. */
  maxAnswerTokens?: number;
  /** The window of the host OpenRouter tries first, where it is smaller than the model's own. */
  hostContextLength?: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function boundedString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 && value.length <= MAX_MODEL_STRING
    ? value.trim()
    : undefined;
}

function tokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000
    ? value
    : undefined;
}

function price(value: unknown): number | null {
  if (value === undefined || value === null || value === "-1") {
    return null;
  }
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed * 1_000_000 : null;
}

function minimumReasoning(value: unknown): OpenRouterModel["minimumReasoning"] {
  const reasoning = asRecord(value);
  // OpenRouter accepts all efforts for null, but offers no effort control when the field is absent.
  const efforts = reasoning?.supported_efforts;
  if (reasoning?.mandatory === false) {
    return efforts === null || (Array.isArray(efforts) && efforts.includes("none"))
      ? { effort: "none" }
      : { enabled: false };
  }
  if (reasoning?.mandatory !== true) {
    return undefined;
  }
  if (efforts === null) {
    return { effort: "minimal" };
  }
  const effort = Array.isArray(efforts) && EFFORTS.find((level) => efforts.includes(level));
  return effort ? { effort } : undefined;
}

function chatSettings(model: OpenRouterModel) {
  // The SDK's reasoning type requires an effort or token budget even for an on/off switch.
  return model.minimumReasoning ? { extraBody: { reasoning: model.minimumReasoning } } : undefined;
}

/**
 * The most tokens to ask the model for, or `undefined` to leave that to the model. OpenRouter refuses a request
 * whose prompt and limit do not fit the window together, and for the smallest windows cuts the prompt instead.
 * A window that small already ends an answer early.
 */
function answerLimit(model: OpenRouterModel): number | undefined {
  const limit = Math.min(MAX_ANSWER_TOKENS, model.maxAnswerTokens ?? MAX_ANSWER_TOKENS);
  const window = Math.min(model.contextLength, model.hostContextLength ?? model.contextLength);
  return limit < window * MAX_ANSWER_WINDOW_SHARE ? limit : undefined;
}

/** Whether a chat can be asked of the model. The list also has entries that only take batches of requests. */
function canChat({ endpoints }: OpenRouterModelPayload): boolean {
  return !Array.isArray(endpoints) || endpoints.includes(CHAT_PATH);
}

function modelInfo(value: unknown): OpenRouterModel | undefined {
  const record = asRecord(value) as OpenRouterModelPayload | undefined;
  const id = boundedString(record?.id);
  const name = boundedString(record?.name) ?? id;
  const context = tokenCount(record?.context_length);
  if (!id || !name || context === undefined) {
    return undefined;
  }
  const version = boundedString(record?.canonical_slug);
  const host = asRecord(record?.top_provider);
  const isModerated = host?.is_moderated;
  const maxAnswerTokens = tokenCount(host?.max_completion_tokens);
  const hostContextLength = tokenCount(host?.context_length);
  const supported = Array.isArray(record?.supported_parameters)
    ? record.supported_parameters.filter((item): item is string => typeof item === "string")
    : [];
  return {
    id,
    name,
    contextLength: context,
    minimumReasoning: supported.includes("reasoning") ? minimumReasoning(record?.reasoning) : undefined,
    pricing: { input: price(record?.pricing?.prompt), output: price(record?.pricing?.completion) },
    supports: {
      tools: supported.includes("tools"),
      structuredOutputs: supported.includes("structured_outputs"),
      jsonMode: supported.includes("response_format"),
    },
    ...(version === undefined ? {} : { version }),
    ...(typeof isModerated === "boolean" ? { isModerated } : {}),
    ...(maxAnswerTokens !== undefined && maxAnswerTokens < MAX_ANSWER_TOKENS ? { maxAnswerTokens } : {}),
    ...(hostContextLength !== undefined && hostContextLength < context ? { hostContextLength } : {}),
  };
}

function safeModelsBody(value: unknown): OpenRouterModelPayload[] {
  const boundary = object({
    data: array(guard("model entry", (item): item is OpenRouterModelPayload => asRecord(item) !== undefined)(), {
      max: MAX_MODELS,
    }),
  });
  const checked = boundary(value);
  if (!checked.ok) {
    throw new Error("Invalid model list");
  }
  return checked.value.data as OpenRouterModelPayload[];
}

function mapFinishReason(reason: unknown, rawReason?: unknown): FinishReason {
  if (rawReason === "content-filter" || rawReason === "content_filter" || rawReason === "contentFilter") {
    return "content-filter";
  }
  if (reason === "content-filter" || reason === "content_filter") {
    return "content-filter";
  }
  if (reason === "length") {
    return "length";
  }
  if (reason === "stop") {
    return "stop";
  }
  return "other";
}

function cacheMessages(messages: readonly PromptMessage[]): ModelMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.isCacheBreakpoint ? { providerOptions: { openrouter: { cacheControl: { type: "ephemeral" } } } } : {}),
  })) as ModelMessage[];
}

function jsonFromText(text: string): unknown {
  if (text.length > MAX_JSON_SCAN_LENGTH) {
    throw new Error("Structured response is too long");
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = (fenced ?? text).trim();
  let start = -1;
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let index = 0; index < candidate.length; index += 1) {
    const character = candidate[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{" || character === "[") {
      if (start < 0) {
        start = index;
      }
      stack.push(character === "{" ? "}" : "]");
      continue;
    }
    if (character === "}" || character === "]") {
      if (stack.at(-1) !== character) {
        continue;
      }
      stack.pop();
      if (stack.length === 0 && start >= 0) {
        return JSON.parse(candidate.slice(start, index + 1)) as unknown;
      }
    }
  }
  throw new Error("No JSON object in response");
}

function providerTools(tools: readonly Tool<never>[] | undefined, maxToolCalls: number): ToolSet {
  if (!tools?.length) {
    return {};
  }
  let executedToolCalls = 0;
  return Object.fromEntries(
    tools.map((item) => [
      item.name,
      tool({
        description: item.description,
        inputSchema: standardJsonSchema(item.input),
        execute: async (input: unknown, options: { abortSignal?: AbortSignal }) => {
          if (executedToolCalls >= maxToolCalls) {
            throw new Error("Maximum tool calls reached");
          }
          const checked = item.input(input);
          if (!checked.ok) {
            throw new Error(formatIssue(checked.error.issues[0]));
          }
          executedToolCalls += 1;
          return item.execute(checked.value as never, options.abortSignal);
        },
      }),
    ]),
  );
}

interface ResponseWatcher {
  onFinishReason: (reason: unknown) => void;
  onCost?: (dollars: number) => void;
}

/** Reads a chat answer, or one event of a streamed one, for what the SDK does not pass on for every answer. */
function watchAnswer(json: string, { onFinishReason, onCost }: ResponseWatcher): void {
  let value: Record<string, unknown> | undefined;
  try {
    value = asRecord(JSON.parse(json));
  } catch {
    // The SDK remains responsible for malformed answers, and a stream ends with `[DONE]`, which is not JSON.
    return;
  }
  const reason = asRecord(Array.isArray(value?.choices) ? value.choices[0] : undefined)?.finish_reason;
  if (reason !== undefined && reason !== null) {
    onFinishReason(reason);
  }
  const cost = asRecord(value?.usage)?.cost;
  if (typeof cost === "number" && Number.isFinite(cost) && cost >= 0) {
    onCost?.(cost);
  }
}

function watchingFetch(fetcher: typeof fetch, watcher: ResponseWatcher): typeof fetch {
  return async (input, init) => {
    const response = await fetcher(input, init);
    if (!String(input).endsWith("/chat/completions") || !response.ok || !response.body) {
      return response;
    }
    const { status, statusText, headers } = response;
    if (!headers.get("content-type")?.includes("text/event-stream")) {
      const text = await response.text();
      watchAnswer(text, watcher);
      return new Response(text, { status, statusText, headers });
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const watchLines = (lines: readonly string[]) => {
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          watchAnswer(line.slice(6), watcher);
        }
      }
    };
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const next = await reader.read();
        if (next.done) {
          watchLines([buffer + decoder.decode()]);
          controller.close();
          return;
        }
        buffer += decoder.decode(next.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        watchLines(lines);
        controller.enqueue(next.value);
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return new Response(stream, { status, statusText, headers });
  };
}

/**
 * Creates the OpenRouter provider. Pass the model returned by `listModels` to each request so the
 * provider can ask for the least reasoning that model allows without another catalog lookup.
 */
export function createOpenRouterProvider(options: {
  getKey: () => Promise<string | undefined>;
  fetch?: typeof fetch;
  appUrl?: string;
}): TextProvider {
  const fetcher = options.fetch ?? globalThis.fetch;
  const makeProvider = async (watched: typeof fetch) => {
    const key = await options.getKey();
    if (!key) {
      throw new ProviderError({ provider: "openrouter", kind: "auth", isKeyMissing: true });
    }
    return createOpenRouter({ apiKey: key, appName: "Racter", appUrl: options.appUrl, fetch: watched });
  };
  const requestJson = async (
    url: string,
    init: RequestInit | undefined,
    signal?: AbortSignal,
    secret?: string,
  ): Promise<{ response: Response; body: unknown }> => {
    try {
      const response = await fetcher(url, { ...init, signal });
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = undefined;
      }
      if (!response.ok) {
        const errorBody = asRecord(body)?.error;
        throw Object.assign(new Error("OpenRouter HTTP error"), {
          status: response.status,
          responseHeaders: response.headers,
          data: errorBody,
          code: asRecord(errorBody)?.code,
        });
      }
      return { response, body };
    } catch (error) {
      throw toProviderError(error, signal, secret);
    }
  };
  /** Which models are for roleplay. A label is not worth failing a list for, so a failure reads as none. */
  const listRoleplayIds = async (signal?: AbortSignal): Promise<ReadonlySet<string>> => {
    try {
      const { body } = await requestJson(ROLEPLAY_MODELS_URL, undefined, signal);
      return new Set(safeModelsBody(body).flatMap(({ id }) => boundedString(id) ?? []));
    } catch {
      return new Set();
    }
  };
  return {
    id: "openrouter",
    async listModels(signal) {
      const roleplay = listRoleplayIds(signal);
      const { body } = await requestJson(MODELS_URL, undefined, signal);
      const roleplayIds = await roleplay;
      try {
        const values = safeModelsBody(body).filter(canChat);
        const seen = new Set<string>();
        return values.flatMap((value) => {
          const model = modelInfo(value);
          if (!model || seen.has(model.id)) {
            return [];
          }
          seen.add(model.id);
          return [roleplayIds.has(model.id) ? { ...model, isForRoleplay: true } : model];
        });
      } catch {
        throw new ProviderError({
          provider: "openrouter",
          kind: "unknown",
          cause: { providerMessage: "Invalid model list" },
        });
      }
    },
    async checkKey(key, signal): Promise<KeyCheck> {
      let body: unknown;
      try {
        ({ body } = await requestJson(KEY_URL, { headers: { Authorization: `Bearer ${key}` } }, signal, key));
      } catch (error) {
        if (
          error instanceof ProviderError &&
          (error.kind === "auth" ||
            (error.kind === "invalid-request" &&
              typeof error.cause === "object" &&
              error.cause !== null &&
              (error.cause as { status?: unknown }).status === 403))
        ) {
          return { valid: false, reason: "rejected" };
        }
        if (error instanceof ProviderError && error.kind === "quota") {
          return { valid: false, reason: "no-credit" };
        }
        if (
          error instanceof ProviderError &&
          error.kind === "unavailable" &&
          typeof error.cause === "object" &&
          error.cause !== null &&
          typeof (error.cause as { status?: unknown }).status === "number" &&
          (error.cause as { status: number }).status >= 500
        ) {
          throw new ProviderError({
            provider: "openrouter",
            kind: "network",
            cause: { status: (error.cause as { status: number }).status },
          });
        }
        throw error;
      }
      const data = asRecord(asRecord(body)?.data);
      const remaining = data?.limit_remaining;
      return typeof remaining === "number" && remaining <= 0 ? { valid: false, reason: "no-credit" } : { valid: true };
    },
    streamText(request: TextRequest): AsyncIterable<TextEvent> {
      const run = async function* (): AsyncGenerator<TextEvent> {
        if (request.signal?.aborted) {
          throw new ProviderError({ provider: "openrouter", kind: "aborted" });
        }
        let requestKey: string | undefined;
        let rawFinishReason: unknown;
        try {
          requestKey = await options.getKey();
          if (!requestKey) {
            throw new ProviderError({ provider: "openrouter", kind: "auth", isKeyMissing: true });
          }
          const provider = createOpenRouter({
            apiKey: requestKey,
            appName: "Racter",
            appUrl: options.appUrl,
            fetch: watchingFetch(fetcher, {
              onFinishReason: (reason) => {
                rawFinishReason = reason;
              },
              onCost: request.onCost,
            }),
          });
          const result = streamText({
            model: provider.chat(request.model.id as never, chatSettings(request.model)),
            instructions: request.instructions,
            messages: cacheMessages(request.messages),
            maxOutputTokens: answerLimit(request.model),
            abortSignal: request.signal,
            maxRetries: 0,
            onError: () => undefined,
            includeRawChunks: true,
            include: { rawChunks: true },
          });
          for await (const part of result.stream) {
            if (part.type === "raw") {
              const raw = asRecord(part.rawValue);
              const choices = raw?.choices;
              const choice = Array.isArray(choices) ? asRecord(choices[0]) : undefined;
              rawFinishReason = choice?.finish_reason;
            } else if (part.type === "text-delta") {
              yield { type: "text", text: part.text };
            } else if (part.type === "error") {
              throw streamErrorToProviderError(part.error, request.signal, requestKey);
            } else if (part.type === "abort") {
              throw new ProviderError({ provider: "openrouter", kind: "aborted" });
            } else if (part.type === "finish") {
              yield {
                type: "finish",
                reason: mapFinishReason(part.finishReason, part.rawFinishReason ?? rawFinishReason),
              };
            }
          }
        } catch (error) {
          throw toProviderError(error, request.signal, requestKey);
        }
      };
      return run();
    },
    async generateObject<T>(request: ObjectRequest<T>): Promise<T> {
      if (request.signal?.aborted) {
        throw new ProviderError({ provider: "openrouter", kind: "aborted" });
      }
      const schema = toJsonSchema(request.schema);
      const maxToolCalls = request.maxToolCalls ?? 3;
      const tools = request.model.supports.tools ? providerTools(request.tools, maxToolCalls) : {};
      const toolCount = Object.keys(tools).length > 0 ? maxToolCalls : 0;
      const answerInstruction = JSON.stringify(schema);
      let previous = "";
      let failure = "";
      let finishReason: unknown;
      const provider = await makeProvider(
        watchingFetch(fetcher, {
          onFinishReason: (reason) => {
            finishReason = reason;
          },
          onCost: request.onCost,
        }),
      );
      for (let attempt = 0; attempt < 2; attempt += 1) {
        finishReason = undefined;
        try {
          // The request's own instructions and messages go first, unchanged, so every step of a reply starts
          // with the same text and the provider's prompt cache applies; what differs per step goes last.
          const tail: ModelMessage[] = [];
          if (!request.model.supports.structuredOutputs) {
            tail.push({ role: "user", content: `Return only JSON matching this schema: ${answerInstruction}` });
          }
          if (failure === TOO_LONG) {
            // Sending the runaway text back would bill the player for all of it again, and invite more of the same.
            tail.push({ role: "user", content: `${TOO_LONG}. Answer again, briefly. Return only the JSON.` });
          } else if (previous) {
            tail.push(
              { role: "assistant", content: previous },
              { role: "user", content: `That answer did not fit: ${failure}. Return only the corrected JSON.` },
            );
          }
          const output = request.model.supports.structuredOutputs
            ? Output.object({ schema: standardJsonSchema(request.schema), name: request.name })
            : request.model.supports.jsonMode
              ? Output.json()
              : Output.text();
          // A retry must wait for the previous model answer so its failure can be named.
          // oxlint-disable-next-line no-await-in-loop
          const result = await generateText({
            model: provider.chat(
              request.model.id as never,
              request.useDefaultReasoning ? undefined : chatSettings(request.model),
            ),
            instructions: request.instructions,
            messages: [...cacheMessages(request.messages), ...tail],
            output,
            maxOutputTokens: answerLimit(request.model),
            ...(Object.keys(tools).length > 0 ? { tools, stopWhen: isStepCount(toolCount + 1) } : {}),
            abortSignal: request.signal,
            maxRetries: 0,
          });
          const raw =
            (result as { output?: unknown; text?: string }).output ?? (result as { text?: string }).text ?? "";
          const parsed =
            request.model.supports.structuredOutputs || request.model.supports.jsonMode
              ? raw
              : jsonFromText(String(raw));
          // The two attempts must be sequential because the second prompt names the first failure.
          // oxlint-disable-next-line no-await-in-loop
          const checked = await request.schema(parsed);
          if (checked.ok) {
            return checked.value;
          }
          previous = typeof raw === "string" ? raw : JSON.stringify(raw);
          failure = describeIssue(checked.error.issues[0]);
        } catch (error) {
          if (error instanceof ProviderError) {
            throw error;
          }
          // The retry decision is made after this attempt has completed.
          // oxlint-disable-next-line no-await-in-loop
          const mapped = toProviderError(error, request.signal, await options.getKey());
          if (mapped.kind !== "unknown") {
            throw mapped;
          }
          const generatedText = NoObjectGeneratedError.isInstance(error) ? error.text : undefined;
          if (generatedText) {
            previous = generatedText;
            try {
              const parsed = jsonFromText(generatedText);
              // Validate the recovered raw answer before naming its failure in the retry.
              // oxlint-disable-next-line no-await-in-loop
              const checked = await request.schema(parsed);
              if (checked.ok) {
                return checked.value;
              }
              failure = describeIssue(checked.error.issues[0]);
            } catch {
              failure = "The response could not be parsed";
            }
          } else {
            previous = previous || "The response could not be parsed";
            failure = "The response could not be parsed";
          }
        }
        if (mapFinishReason(finishReason) === "length") {
          failure = TOO_LONG;
        }
      }
      throw invalidOutput(failure, mapFinishReason(finishReason) === "content-filter");
    },
  };
}
