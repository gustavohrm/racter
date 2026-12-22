import { AsyncLocalStorage } from "node:async_hooks";
import { join } from "node:path";

import { array, boolean, number, oneOf, optional, strictObject as object, type Infer } from "@codenhub/validation";
import type { ObjectRequest, TextProvider } from "@racter/app/ai/types";

import { Model, VersionName, type Version } from "./data.ts";
import { checked, missing, readJson } from "./files.ts";

const Step = oneOf(["recall", "appraise", "check", "speak", "reflect", "beliefs", "summary", "judge", "other"]);
const Tokens = optional(number({ int: true, min: 0, max: Number.MAX_SAFE_INTEGER }));
const RecordSchema = object({
  model: Model,
  version: VersionName,
  step: Step,
  toolRound: boolean(),
  input: Tokens,
  cached: Tokens,
  written: Tokens,
  output: Tokens,
  reasoning: Tokens,
  cost: optional(number({ min: 0, max: Number.MAX_SAFE_INTEGER })),
});
export type RequestUsage = Infer<typeof RecordSchema>;
type Context = Pick<RequestUsage, "model" | "version" | "step">;
const context = new AsyncLocalStorage<Context>();

export function withUsage<T>(model: string, version: Version, work: () => Promise<T>) {
  // Speak is the only text stream. Structured calls override it, even on models
  // where the SDK sends neither a schema name nor tools.
  return context.run({ model, version, step: "speak" }, work);
}

const steps = new Map<string, Context["step"]>([
  ["recall", "recall"],
  ["appraisal", "appraise"],
  ["check", "check"],
  ["reflection", "reflect"],
  ["beliefs", "beliefs"],
  ["summary", "summary"],
  ["judgment", "judge"],
]);

export function labelSteps(provider: TextProvider): TextProvider {
  return {
    ...provider,
    generateObject<T>(request: ObjectRequest<T>) {
      const current = context.getStore();
      const call = () => provider.generateObject(request);
      return current ? context.run({ ...current, step: steps.get(request.name) ?? "other" }, call) : call();
    },
  };
}

export async function previousUsage(raw: string) {
  try {
    return checked(array(RecordSchema), await readJson(join(raw, "usage.json")), "request usage");
  } catch (error) {
    if (missing(error)) {
      return [];
    }
    throw error;
  }
}

function toolResults(body: RequestInit["body"]) {
  if (typeof body !== "string") {
    return false;
  }
  try {
    const messages: unknown = JSON.parse(body)?.messages;
    return Array.isArray(messages) && messages.some((message) => message?.role === "tool");
  } catch {
    return false;
  }
}

export function requestUsage(body: RequestInit["body"]): RequestUsage | undefined {
  const current = context.getStore();
  if (current) {
    return { ...current, toolRound: current.step === "appraise" && toolResults(body) };
  }
  return undefined;
}

function extract(record: RequestUsage, json: string) {
  try {
    const usage = JSON.parse(json)?.usage;
    if (!usage) {
      return;
    }
    const fields = {
      input: usage.prompt_tokens,
      output: usage.completion_tokens,
      cached: usage.prompt_tokens_details?.cached_tokens,
      written: usage.prompt_tokens_details?.cache_write_tokens,
      reasoning: usage.completion_tokens_details?.reasoning_tokens,
      cost: usage.cost,
    };
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      const value: unknown = fields[key];
      if (
        typeof value === "number" &&
        value >= 0 &&
        value <= Number.MAX_SAFE_INTEGER &&
        (key === "cost" || Number.isInteger(value))
      ) {
        record[key] = value;
      }
    }
  } catch {
    // Malformed frames and [DONE] carry no usage. Never expose the payload.
  }
}

export async function captureUsage(record: RequestUsage, response: Response) {
  try {
    const copy = response.clone();
    if (!copy.headers.get("content-type")?.includes("text/event-stream")) {
      extract(record, await copy.text());
      return;
    }
    if (!copy.body) {
      return;
    }
    let pending = "";
    for await (const chunk of copy.body.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        if (line.startsWith("data:")) {
          extract(record, line.slice(5));
        }
      }
    }
    if (pending.startsWith("data:")) {
      extract(record, pending.slice(5));
    }
  } catch {
    // A broken stream still counts as a request. The provider handles its own failure.
  }
}
