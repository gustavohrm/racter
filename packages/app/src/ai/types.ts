/**
 * The text providers Racter talks to. Each one is reached straight from the browser with the user's own key;
 * there is no Racter server in between. `docs/specs/providers.md` records why these four and not others.
 */
export const PROVIDER_IDS = ["openrouter", "openai", "anthropic", "google"] as const;

/** One of {@link PROVIDER_IDS}. */
export type ProviderId = (typeof PROVIDER_IDS)[number];

/**
 * The origin each provider's API is served from. The web host's content security policy allows exactly these
 * for `connect-src`, and a test in `apps/web` fails when the two lists disagree.
 */
export const PROVIDER_ORIGINS: Readonly<Record<ProviderId, string>> = {
  openrouter: "https://openrouter.ai",
  openai: "https://api.openai.com",
  anthropic: "https://api.anthropic.com",
  google: "https://generativelanguage.googleapis.com",
};

/** A model a provider offers, as its model list reports it. */
export interface ModelInfo {
  /** The identifier sent back in {@link TextRequest.model}, such as `anthropic/claude-sonnet-5.5`. */
  id: string;
  /** The name to show in a picker. Falls back to `id` when the provider reports none. */
  name: string;
  /** The context window in tokens, when the provider reports it. */
  contextWindow?: number;
}

/** Who wrote a prompt message, in the provider's terms. */
export type PromptRole = "system" | "user" | "assistant";

/** One message of the prompt sent to a model. */
export interface PromptMessage {
  /** Who the model should take the message as coming from. */
  role: PromptRole;
  /** The message text. */
  content: string;
}

/** A request for a streamed reply. */
export interface TextRequest {
  /** A {@link ModelInfo.id} of the provider receiving the request. */
  model: string;
  /** The prompt, oldest message first. */
  messages: readonly PromptMessage[];
  /** Sampling temperature, from 0 to 2. Left out, the provider's default applies. */
  temperature?: number;
  /** The most tokens the reply may use. Left out, the provider's default applies. */
  maxOutputTokens?: number;
  /** Aborting it stops the stream, which then throws a `ProviderError` of kind `aborted`. */
  signal?: AbortSignal;
}

/** Why a reply ended. */
export type FinishReason = "stop" | "length" | "content-filter" | "other";

/** Tokens a reply used, when the provider reports them. */
export interface TokenUsage {
  /** Tokens in the prompt. */
  inputTokens: number;
  /** Tokens in the reply. */
  outputTokens: number;
}

/**
 * One event of a streamed reply. A stream yields any number of `text` events, then exactly one `finish` event,
 * and nothing after it.
 */
export type TextEvent = { type: "text"; text: string } | { type: "finish"; reason: FinishReason; usage?: TokenUsage };

/**
 * The result of checking a key. A key the provider refuses is an answer, not a failure, so it comes back as
 * `valid: false`; only a check that could not reach an answer, such as one made offline, throws.
 */
export type KeyCheck = { valid: true } | { valid: false; reason: "rejected" | "no-credit" };

/**
 * A text-generation provider, bound to one API key when it is created.
 *
 * @remarks
 * Every failure a method reports is a `ProviderError`, and no error, message, or event ever contains the key.
 * `src/ai/provider-contract.ts` turns these rules into a test suite every implementation runs.
 */
export interface TextProvider {
  /** Which provider this is. */
  readonly id: ProviderId;
  /**
   * Lists the models the key can use.
   *
   * @param signal - Aborting it rejects the call with a `ProviderError` of kind `aborted`.
   * @returns The models, each `id` once. An empty list is possible and means the key reaches no model.
   * @throws ProviderError When the provider cannot be reached or refuses the request.
   */
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  /**
   * Asks the provider whether the key works, as cheaply as the provider allows.
   *
   * @param signal - Aborting it rejects the call with a `ProviderError` of kind `aborted`.
   * @returns Whether the key works and, when it does not, why.
   * @throws ProviderError When the check cannot reach an answer, such as on a network failure.
   */
  checkKey(signal?: AbortSignal): Promise<KeyCheck>;
  /**
   * Streams a reply to a prompt.
   *
   * @param request - The model, the prompt, and the sampling options.
   * @returns The reply as events, in the order {@link TextEvent} describes. Iterating it throws a
   *   `ProviderError` on failure or abort.
   */
  streamText(request: TextRequest): AsyncIterable<TextEvent>;
}
