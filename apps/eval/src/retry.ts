import { setTimeout as sleep } from "node:timers/promises";

import {
  ProviderError,
  type ObjectRequest,
  type TextProvider,
  type TextRequest,
  type TextEvent,
} from "@racter/app/ai/types";

const RETRIES = 3;
const INITIAL_DELAY_MS = 1000;
const MAX_MESSAGE = 100_000;
export type Wait = (ms: number, signal?: AbortSignal) => Promise<void>;

function transient(error: ProviderError): boolean {
  const cause = error.cause;
  const status = typeof cause === "object" && cause !== null && "status" in cause ? cause.status : undefined;
  return (
    error.kind === "network" ||
    error.kind === "rate-limit" ||
    error.kind === "unavailable" ||
    (typeof status === "number" && (status === 429 || (status >= 500 && status < 600)))
  );
}

// A failed stream may have produced text. Only expose the successful attempt to
// the engine. Keep one excess character so its own message limit still marks a stop.
async function collect(provider: TextProvider, request: TextRequest): Promise<TextEvent[]> {
  let text = "";
  for await (const event of provider.streamText(request)) {
    if (event.type === "finish") {
      return [{ type: "text", text }, event];
    }
    text += event.text.slice(0, MAX_MESSAGE + 1 - text.length);
    if (text.length > MAX_MESSAGE) {
      break;
    }
  }
  return [{ type: "text", text }];
}

export function withRetries(
  provider: TextProvider,
  options: { wait?: Wait; blocked?: () => boolean; takeFailure?: () => ProviderError | undefined } = {},
): TextProvider {
  const wait =
    options.wait ??
    (async (ms, signal) => {
      await sleep(ms, undefined, { signal });
    });
  async function attempt<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    for (let retries = 0; ; retries++) {
      // A retry follows a failed attempt and its backoff, never another concurrent call.
      /* oxlint-disable no-await-in-loop */
      try {
        return await operation();
      } catch (caught) {
        const transport = options.takeFailure?.();
        const error = transport && caught instanceof ProviderError && caught.kind === "unknown" ? transport : caught;
        if (
          !(error instanceof ProviderError) ||
          !transient(error) ||
          retries >= RETRIES ||
          signal?.aborted ||
          options.blocked?.()
        ) {
          throw error;
        }
        const delay = Math.max(INITIAL_DELAY_MS * 2 ** retries, error.retryAfterMs ?? 0);
        if (!Number.isSafeInteger(delay) || delay > 2_147_483_647) {
          throw error;
        }
        await wait(delay, signal);
      }
      /* oxlint-enable no-await-in-loop */
    }
  }
  // Reflect and summary can start together. Serialize their entire retry loops
  // so the second observes all charges and cannot outlive a failed run.
  let pending: Promise<unknown> | undefined;
  return {
    ...provider,
    listModels: (signal) => attempt(() => provider.listModels(signal), signal),
    async generateObject<T>(request: ObjectRequest<T>) {
      const prior = pending;
      const task = (async () => {
        await prior;
        return attempt(() => provider.generateObject(request), request.signal);
      })();
      pending = task;
      try {
        return await task;
      } finally {
        if (pending === task) {
          pending = undefined;
        }
      }
    },
    async *streamText(request) {
      yield* await attempt(() => collect(provider, request), request.signal);
    },
  };
}
