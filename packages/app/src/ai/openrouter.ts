import { array, formatIssue, guard, object, standardJsonSchema, toJsonSchema } from "@codenhub/validation";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, isStepCount, Output, streamText, tool } from "ai";
import type { ModelMessage, ToolSet } from "ai";

import { streamErrorToProviderError, toProviderError } from "./errors";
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
const KEY_URL = `${OPENROUTER_ORIGIN}/api/v1/key`;
const MAX_MODELS = 2_000;
const MAX_MODEL_STRING = 1_000;

interface OpenRouterModelPayload {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
  supported_parameters?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function boundedString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 && value.length <= MAX_MODEL_STRING
    ? value.trim()
    : undefined;
}

function contextLength(value: unknown): number | undefined {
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

function modelInfo(value: unknown): ModelInfo | undefined {
  const record = asRecord(value) as OpenRouterModelPayload | undefined;
  const id = boundedString(record?.id);
  const name = boundedString(record?.name) ?? id;
  const context = contextLength(record?.context_length);
  if (!id || !name || context === undefined) {
    return undefined;
  }
  const supported = Array.isArray(record?.supported_parameters)
    ? record.supported_parameters.filter((item): item is string => typeof item === "string")
    : [];
  return {
    id,
    name,
    contextLength: context,
    pricing: { input: price(record?.pricing?.prompt), output: price(record?.pricing?.completion) },
    supports: {
      tools: supported.includes("tools"),
      structuredOutputs: supported.includes("structured_outputs"),
      jsonMode: supported.includes("response_format"),
    },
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

function mapFinishReason(reason: unknown): FinishReason {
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
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = (fenced ?? text).trim();
  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const starts = [candidate.indexOf("{"), candidate.indexOf("[")].filter((index) => index >= 0);
    const start = starts.length > 0 ? Math.min(...starts) : -1;
    if (start < 0) {
      throw new Error("No JSON object in response");
    }
    for (let end = candidate.length; end > start; end -= 1) {
      try {
        return JSON.parse(candidate.slice(start, end)) as unknown;
      } catch {
        /* keep searching */
      }
    }
    throw new Error("No JSON object in response");
  }
}

function providerTools(tools: readonly Tool<never>[] | undefined): ToolSet {
  if (!tools?.length) {
    return {};
  }
  return Object.fromEntries(
    tools.map((item) => [
      item.name,
      tool({
        description: item.description,
        inputSchema: standardJsonSchema(item.input),
        execute: async (input: unknown, options: { abortSignal?: AbortSignal }) => {
          const checked = item.input(input);
          if (!checked.ok) {
            throw new Error(formatIssue(checked.error.issues[0]));
          }
          return item.execute(checked.value as never, options.abortSignal);
        },
      }),
    ]),
  );
}

/** Creates the browser OpenRouter implementation of the provider contract. */
export function createOpenRouterProvider(options: {
  getKey: () => Promise<string | undefined>;
  fetch?: typeof fetch;
  appUrl?: string;
}): TextProvider {
  const fetcher = options.fetch ?? globalThis.fetch;
  const makeProvider = async () => {
    const key = await options.getKey();
    if (!key) {
      throw new ProviderError({ provider: "openrouter", kind: "auth" });
    }
    return createOpenRouter({ apiKey: key, appName: "Racter", appUrl: options.appUrl, fetch: fetcher });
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
          data: asRecord(errorBody)?.metadata,
          code: asRecord(errorBody)?.code,
        });
      }
      return { response, body };
    } catch (error) {
      throw toProviderError(error, signal, secret);
    }
  };
  return {
    id: "openrouter",
    async listModels(signal) {
      const { body } = await requestJson(MODELS_URL, undefined, signal);
      try {
        const values = safeModelsBody(body);
        const seen = new Set<string>();
        return values.flatMap((value) => {
          const model = modelInfo(value);
          if (!model || seen.has(model.id)) {
            return [];
          }
          seen.add(model.id);
          return [model];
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
        try {
          requestKey = await options.getKey();
          if (!requestKey) {
            throw new ProviderError({ provider: "openrouter", kind: "auth" });
          }
          const provider = createOpenRouter({
            apiKey: requestKey,
            appName: "Racter",
            appUrl: options.appUrl,
            fetch: fetcher,
          });
          const result = streamText({
            model: provider.chat(request.model.id as never),
            instructions: request.instructions,
            messages: cacheMessages(request.messages),
            abortSignal: request.signal,
            maxRetries: 0,
            onError: () => undefined,
          });
          for await (const part of result.stream) {
            if (part.type === "text-delta") {
              yield { type: "text", text: part.text };
            } else if (part.type === "error") {
              throw streamErrorToProviderError(part.error, request.signal, requestKey);
            } else if (part.type === "abort") {
              throw new ProviderError({ provider: "openrouter", kind: "aborted" });
            } else if (part.type === "finish") {
              yield { type: "finish", reason: mapFinishReason(part.finishReason) };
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
      const provider = await makeProvider();
      const schema = toJsonSchema(request.schema);
      const tools = request.model.supports.tools ? providerTools(request.tools) : {};
      const toolCount = Object.keys(tools).length > 0 ? (request.maxToolCalls ?? 3) : 0;
      const answerInstruction = JSON.stringify(schema);
      let previous = "";
      let failure = "";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const instruction = [
            request.instructions,
            request.model.supports.structuredOutputs
              ? ""
              : `Return only JSON matching this schema: ${answerInstruction}`,
            previous ? `Previous answer:\n${previous}\nValidation failure: ${failure}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");
          const output = request.model.supports.structuredOutputs
            ? Output.object({ schema: standardJsonSchema(request.schema), name: request.name })
            : request.model.supports.jsonMode
              ? Output.json()
              : Output.text();
          // A retry must wait for the previous model answer so its failure can be named.
          // oxlint-disable-next-line no-await-in-loop
          const result = await generateText({
            model: provider.chat(request.model.id as never),
            instructions: instruction,
            messages: cacheMessages(request.messages),
            output,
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
          failure = formatIssue(checked.error.issues[0]);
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
          previous = previous || "The response could not be parsed";
          failure = "The response could not be parsed";
        }
      }
      throw new ProviderError({
        provider: "openrouter",
        kind: "invalid-output",
        cause: { providerMessage: "The model returned an invalid structured answer" },
      });
    },
  };
}
