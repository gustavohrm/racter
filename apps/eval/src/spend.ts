import { number, object } from "@codenhub/validation";
import { ProviderError } from "@racter/app/ai/types";

import { EvalError } from "./files.ts";
import { captureUsage, requestUsage, type RequestUsage } from "./usage.ts";

const ORIGIN = "https://openrouter.ai";
const INTERVAL = 20;
const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 10_000;
const Usage = object({ data: object({ usage: number({ min: 0, max: Number.MAX_SAFE_INTEGER }) }) });

async function readUsage(key: string, fetcher: typeof fetch): Promise<number | undefined> {
  try {
    const response = await fetcher(ORIGIN + "/api/v1/key", {
      method: "GET",
      headers: { Authorization: "Bearer " + key },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return undefined;
    }
    const bytes = Buffer.alloc(MAX_BYTES);
    let size = 0;
    for await (const chunk of response.body) {
      if (size + chunk.length > MAX_BYTES) {
        return undefined;
      }
      bytes.set(chunk, size);
      size += chunk.length;
    }
    const result = Usage(JSON.parse(bytes.toString("utf8", 0, size)));
    return result.ok ? result.value.data.usage : undefined;
  } catch {
    // Neither a response nor a transport error is safe to expose. The report records the fallback.
    return undefined;
  }
}

export interface Spending {
  actual: number | undefined;
  fallback: boolean;
}
export function describeSpending(result: Spending): string {
  if (result.actual === undefined) {
    return "Real spending unavailable. Key usage checks failed.";
  }
  return "Real spending: USD " + result.actual.toFixed(6) + " across this key.";
}
export type SpendTracker = ReturnType<typeof trackSpend>;
export function trackSpend(key: string, fetcher: typeof fetch) {
  const records: RequestUsage[] = [];
  const captures: Promise<void>[] = [];
  async function takeUsage() {
    await Promise.all(captures.splice(0));
    return records.splice(0);
  }
  let initial: number | undefined;
  let last: number | undefined;
  let limit: number | undefined;
  let requests = 0;
  let refused = false;
  let transportFailure: ProviderError | undefined;
  let fallback = false;
  async function start(budget?: number) {
    initial = await readUsage(key, fetcher);
    last = initial;
    limit = budget;
    fallback = initial === undefined;
    requests = 0;
    refused = false;
  }
  async function sample(): Promise<number | undefined> {
    const usage = await readUsage(key, fetcher);
    if (usage === undefined || last === undefined || usage < last) {
      fallback = true;
      return undefined;
    }
    last = usage;
    return usage;
  }
  const guarded: typeof fetch = async (input, init) => {
    transportFailure = undefined;
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== ORIGIN) {
      throw new EvalError("Unexpected provider origin.");
    }
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    let record: RequestUsage | undefined;
    if (method.toUpperCase() === "POST") {
      // Count HTTP calls inside tools and retries too. Sample between requests, once
      // the previous response (including a streamed reply) has been consumed.
      if (!refused && requests > 0 && requests % INTERVAL === 0) {
        const current = await sample();
        if (current !== undefined && initial !== undefined && limit !== undefined && current >= initial + limit) {
          refused = true;
        }
      }
      if (refused) {
        throw new EvalError("Key spending reached the budget.");
      }
      requests++;
      record = requestUsage(init?.body);
      if (record) {
        records.push(record);
      }
    }
    // Keep transport and server failures distinct from an invalid structured
    // answer, which the provider would otherwise ask the model to correct.
    let response: Response;
    try {
      response = await fetcher(input, { ...init, redirect: "error" });
    } catch (error) {
      if (error instanceof TypeError) {
        transportFailure = new ProviderError({ provider: "openrouter", kind: "network" });
        throw transportFailure;
      }
      throw error;
    }
    if (record) {
      captures.push(captureUsage(record, response));
    }
    if (response.status >= 500 && response.status < 600) {
      await response.body?.cancel();
      transportFailure = new ProviderError({
        provider: "openrouter",
        kind: "unavailable",
        cause: { status: response.status },
      });
      throw transportFailure;
    }
    return response;
  };
  async function finish(): Promise<Spending> {
    const final = await sample();
    return { actual: initial === undefined || final === undefined ? undefined : final - initial, fallback };
  }
  // The SDK turns some stream failures into generic errors. Only the most
  // recent request can supply the missing category, and only once.
  function takeFailure() {
    const failure = transportFailure;
    transportFailure = undefined;
    return failure;
  }
  return { start, fetch: guarded, blocked: () => refused, finish, takeFailure, takeUsage };
}
