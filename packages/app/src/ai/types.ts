import type { Validator } from "@codenhub/validation";

/*
 * The provider contract: how the app reaches a model. docs/specs/providers.md#contract states its rules, and
 * `describeProviderContract` in ./contract.ts tests them for every implementation. Only src/ai/ imports the
 * AI SDK; everything else sees this file.
 */

/** The providers Racter supports, as docs/specs/providers.md#supported-providers lists them. */
export type ProviderId = "openrouter";

/** A model as the provider lists it. */
export interface ModelInfo {
  /** The provider's id for the model, such as `anthropic/claude-sonnet-4.5`. */
  id: string;
  /** The name to show. Never empty. */
  name: string;
  /** How many tokens a request and its reply may hold together. */
  contextLength: number;
  /** US dollars per million tokens, as listed; `null` when the provider lists none, such as for a router. */
  pricing: { input: number | null; output: number | null };
  supports: ModelSupport;
  /** Whether the provider names the model among the ones people roleplay with. Left out when it does not say. */
  isForRoleplay?: boolean;
  /**
   * The exact version behind the id, such as `deepseek/deepseek-v4.1-flash-20261214`, which changes when the
   * maker updates the model. Left out when the provider does not say.
   */
  version?: string;
  /** Whether the provider puts a content filter in front of the model. Left out when it does not say. */
  isModerated?: boolean;
}

/** What the provider lists a model as supporting, which decides how the pipeline asks it for things. */
export interface ModelSupport {
  tools: boolean;
  /** The provider holds the answer to a JSON Schema. */
  structuredOutputs: boolean;
  /** The provider promises JSON, but not its shape. */
  jsonMode: boolean;
}

/** The answer to checking a key. */
export type KeyCheck = { valid: true } | { valid: false; reason: "rejected" | "no-credit" };

/** One message sent to the model. */
export interface PromptMessage {
  role: "user" | "assistant";
  content: string;
  /**
   * Marks the end of a stretch that stays the same between requests, where providers that need it told, such
   * as Anthropic's models, cache what came before.
   */
  isCacheBreakpoint?: boolean;
}

/** A request for text. */
export interface TextRequest {
  model: ModelInfo;
  /** The system instruction, sent first. */
  instructions: string;
  messages: readonly PromptMessage[];
  signal?: AbortSignal;
  /**
   * Told what each request to the provider cost, in US dollars, once per request that reports it. One call can
   * make several: a structured answer that is asked for again, or that uses a tool. A request stopped partway
   * reports nothing, though the provider may still charge for it.
   */
  onCost?: (dollars: number) => void;
}

/** Why a reply ended. `content-filter` means the provider's filter ended it. */
export type FinishReason = "stop" | "length" | "content-filter" | "other";

/** What a streamed reply yields: any number of `text` events, then one `finish`, last. */
export type TextEvent = { type: "text"; text: string } | { type: "finish"; reason: FinishReason };

/** A tool the model may call while it works out a structured answer. */
export interface Tool<TInput = unknown> {
  /** Letters, digits, and underscores. */
  name: string;
  description: string;
  input: Validator<TInput>;
  /** Runs the call, and returns what the model is told. */
  execute(input: TInput, signal: AbortSignal | undefined): Promise<string>;
}

/** A request for an answer in a fixed shape, as docs/specs/simulation.md#structured-answers describes. */
export interface ObjectRequest<T> extends TextRequest {
  /** The evaluation judge keeps the model's own reasoning setting. Story requests use the least it allows. */
  useDefaultReasoning?: boolean;
  /** Names the answer to the model, such as `appraisal`. */
  name: string;
  /** Checks the answer. It must be representable as JSON Schema. */
  schema: Validator<T>;
  /** Offered only when the model supports tool calls; ignored otherwise. */
  tools?: readonly Tool<never>[];
  /** At most this many tool calls before the model must answer. */
  maxToolCalls?: number;
}

/**
 * A model provider, reached with the user's key.
 *
 * Every failure is a {@link ProviderError}, and none contains the key, in its message, stack, or cause.
 */
export interface TextProvider {
  readonly id: ProviderId;
  /**
   * Checks a key with the provider, at no cost.
   *
   * @throws {@link ProviderError} of kind `network` when no answer could be reached.
   */
  checkKey(key: string, signal?: AbortSignal): Promise<KeyCheck>;
  /** The provider's models, each id once. */
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  /** Streams a reply. A failure is thrown from the iteration, as a {@link ProviderError}. */
  streamText(request: TextRequest): AsyncIterable<TextEvent>;
  /**
   * Asks for an answer in the schema's shape, using the strongest promise the model makes.
   *
   * @remarks
   * An answer that fails the schema is asked for again once, with the failure named. One that ended at the
   * longest answer a request may get is not sent back with it.
   *
   * @throws {@link ProviderError} of kind `invalid-output` when the second answer fails too.
   */
  generateObject<T>(request: ObjectRequest<T>): Promise<T>;
}

/** The kinds of failure docs/specs/providers.md#failures lists, plus a structured answer that never fit. */
export const PROVIDER_ERROR_KINDS = [
  "auth",
  "quota",
  "rate-limit",
  "network",
  "unavailable",
  "invalid-request",
  "invalid-output",
  "aborted",
  "unknown",
] as const;
export type ProviderErrorKind = (typeof PROVIDER_ERROR_KINDS)[number];

/** The code of a failure the provider's content filter caused, whatever its kind: what helps is the same for each. */
export const BLOCKED_CODE = "provider.blocked";

/** The code of a request that was never sent, since no key is saved. */
export const NO_KEY_CODE = "provider.no-key";

export interface ProviderErrorOptions {
  provider: ProviderId;
  kind: ProviderErrorKind;
  /** How long the provider asked to wait, when it said. */
  retryAfterMs?: number;
  /** Whether the provider's content filter is what stopped the request. */
  isBlocked?: boolean;
  /** Whether there was no key to send the request with, which is not the provider refusing one. */
  isKeyMissing?: boolean;
  /** What was caught. Never anything that holds the key. */
  cause?: unknown;
}

/** A failure a provider reported, or one reaching it. */
export class ProviderError extends Error {
  override readonly name = "ProviderError";
  readonly provider: ProviderId;
  readonly kind: ProviderErrorKind;
  /** The code `@codenhub/error` maps to a message, such as `provider.rate-limit`. */
  readonly code: string;
  readonly retryAfterMs: number | undefined;
  /** Whether the provider's content filter is what stopped the request, whatever the kind. */
  readonly isBlocked: boolean;

  constructor({ provider, kind, retryAfterMs, isBlocked = false, isKeyMissing = false, cause }: ProviderErrorOptions) {
    super(`The ${provider} request failed: ${kind}`, { cause });
    this.provider = provider;
    this.kind = kind;
    this.code = isBlocked ? BLOCKED_CODE : isKeyMissing ? NO_KEY_CODE : `provider.${kind}`;
    this.retryAfterMs = retryAfterMs;
    this.isBlocked = isBlocked;
  }
}
