import { formatIssue, formatPath } from "@codenhub/validation";
import type { ValidationIssue } from "@codenhub/validation";

import { ProviderError } from "./types";
import type { ProviderErrorKind } from "./types";

const MAX_PROVIDER_MESSAGE_LENGTH = 300;

type ErrorLike = {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  message?: unknown;
  responseHeaders?: unknown;
  headers?: unknown;
  data?: unknown;
  error?: unknown;
  name?: unknown;
};

/** A small, secret-free summary retained as the cause of a provider failure. */
export interface SanitizedProviderCause {
  status?: number;
  providerCode?: string;
  providerMessage?: string;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringValue(value: unknown, secret?: string): string | undefined {
  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }
  const redacted = secret && secret.length > 0 ? value.split(secret).join("[redacted]") : value;
  return redacted.slice(0, MAX_PROVIDER_MESSAGE_LENGTH);
}

/** Creates a cause containing only bounded provider metadata and never a caught error object. */
export function sanitizeProviderCause(error: unknown, status?: number, secret?: string): SanitizedProviderCause {
  const source = (typeof error === "object" && error !== null ? error : {}) as ErrorLike;
  const nested = typeof source.error === "object" && source.error !== null ? (source.error as ErrorLike) : undefined;
  const resolvedStatus = numberValue(source.statusCode) ?? numberValue(source.status) ?? status;
  const providerCode = stringValue(source.code, secret) ?? stringValue(nested?.code, secret);
  // Provider message text can quote the entire request. Keep a fixed summary instead of retaining it.
  const providerMessage = resolvedStatus === undefined ? undefined : `HTTP ${resolvedStatus}`;
  return {
    ...(resolvedStatus === undefined ? {} : { status: resolvedStatus }),
    ...(providerCode === undefined ? {} : { providerCode }),
    ...(providerMessage === undefined ? {} : { providerMessage }),
  };
}

/**
 * Words the first validation issue of a structured answer with the field it is about, such as
 * `messages: Expected at most 20 items`, for the retry prompt and for {@link invalidOutput}.
 */
export function describeIssue(issue: ValidationIssue): string {
  const path = formatPath(issue.path);
  return path ? `${path}: ${formatIssue(issue)}` : formatIssue(issue);
}

/**
 * The error for a structured answer that failed validation twice. The cause names the last failure, so a
 * caller can say why. That wording describes the answer's shape; at most it quotes a short piece of it, such
 * as a key the schema does not know, and it stays within the length every provider message keeps.
 * `isBlocked` says that the provider's filter is what ended the last answer.
 */
export function invalidOutput(failure: string, isBlocked = false): ProviderError {
  const reason = failure ? `: ${failure}` : "";
  return new ProviderError({
    provider: "openrouter",
    kind: "invalid-output",
    isBlocked,
    cause: {
      providerMessage: `The model returned an invalid structured answer${reason}`.slice(0, MAX_PROVIDER_MESSAGE_LENGTH),
    },
  });
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers) {
    return undefined;
  }
  if (headers instanceof Headers) {
    return headers.get(name) ?? headers.get(name.toLowerCase()) ?? undefined;
  }
  if (typeof headers === "object") {
    const record = headers as Record<string, unknown>;
    const value = record[name] ?? record[name.toLowerCase()] ?? record[name.toUpperCase()];
    return typeof value === "string" ? value : undefined;
  }
  return undefined;
}

/** Parses Retry-After seconds or an HTTP date into milliseconds. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return undefined;
  }
  return Math.max(0, timestamp - now);
}

function statusKind(status: number | undefined, error: ErrorLike): ProviderErrorKind {
  if (status === 401) {
    return "auth";
  }
  if (status === 402) {
    return "quota";
  }
  if (status === 429) {
    return "rate-limit";
  }
  if (status === 403) {
    const metadata = metadataOf(error.data);
    if (typeof metadata?.limit_source === "string") {
      return "quota";
    }
    return metadata ? "invalid-request" : "auth";
  }
  if (status === 400 || status === 404 || status === 413 || status === 422) {
    return "invalid-request";
  }
  if (status === 408 || status === 500 || status === 502 || status === 503 || status === 504) {
    return "unavailable";
  }
  return "unknown";
}

/** What OpenRouter says about a failure. The SDK hands over the whole body for a refused request, and only its `error` mid-stream. */
function metadataOf(data: unknown): { reasons?: unknown; limit_source?: unknown } | undefined {
  const body = data as { error?: { metadata?: unknown }; metadata?: unknown } | null | undefined;
  const metadata = body?.error?.metadata ?? body?.metadata;
  return typeof metadata === "object" && metadata !== null ? metadata : undefined;
}

/**
 * Whether a 403 came from a content filter. OpenRouter answers a spent limit with the same status, which its
 * `limit_source` tells, and flagged input with the list of reasons for flagging it.
 */
function isModeration(status: number, data: unknown): boolean {
  return status === 403 && Array.isArray(metadataOf(data)?.reasons);
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError")
  );
}

/** Maps SDK, HTTP, fetch, and stream failures to the provider contract. */
export function toProviderError(error: unknown, signal?: AbortSignal, secret?: string): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }
  if (isAbortError(error, signal)) {
    return new ProviderError({ provider: "openrouter", kind: "aborted" });
  }

  const source = (typeof error === "object" && error !== null ? error : {}) as ErrorLike;
  const status = numberValue(source.statusCode) ?? numberValue(source.status);
  if (status !== undefined) {
    const kind = statusKind(status, source);
    const retryAfterMs =
      kind === "rate-limit"
        ? parseRetryAfter(
            headerValue(source.responseHeaders, "retry-after") ?? headerValue(source.headers, "retry-after"),
          )
        : undefined;
    return new ProviderError({
      provider: "openrouter",
      kind,
      retryAfterMs,
      isBlocked: isModeration(status, source.data),
      cause: sanitizeProviderCause(error, status, secret),
    });
  }
  if (error instanceof TypeError || source.name === "TypeError") {
    return new ProviderError({
      provider: "openrouter",
      kind: "network",
      cause: sanitizeProviderCause(error, undefined, secret),
    });
  }
  return new ProviderError({
    provider: "openrouter",
    kind: "unknown",
    cause: sanitizeProviderCause(error, undefined, secret),
  });
}

/** Turns a stream error payload into a safe provider failure. */
export function streamErrorToProviderError(error: unknown, signal?: AbortSignal, secret?: string): ProviderError {
  if (signal?.aborted) {
    return new ProviderError({ provider: "openrouter", kind: "aborted" });
  }
  if (typeof error === "object" && error !== null) {
    const outer = error as {
      error?: unknown;
      code?: unknown;
      message?: unknown;
      data?: unknown;
      metadata?: unknown;
      status?: unknown;
      statusCode?: unknown;
      responseHeaders?: unknown;
    };
    const value =
      typeof outer.error === "object" && outer.error !== null
        ? (outer.error as {
            code?: unknown;
            message?: unknown;
            data?: unknown;
            metadata?: unknown;
            status?: unknown;
            statusCode?: unknown;
            responseHeaders?: unknown;
          })
        : outer;
    const status = numberValue(value.statusCode) ?? numberValue(value.status) ?? numberValue(value.code);
    if (status !== undefined) {
      return toProviderError(
        {
          status,
          code: value.code,
          message: value.message,
          data: value.data ?? { metadata: value.metadata },
          responseHeaders: value.responseHeaders,
        },
        signal,
        secret,
      );
    }
    if (typeof value.message === "string") {
      return new ProviderError({
        provider: "openrouter",
        kind: "unknown",
        cause: sanitizeProviderCause(value, undefined, secret),
      });
    }
  }
  return toProviderError(error, signal, secret);
}
