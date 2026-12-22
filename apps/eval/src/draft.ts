import { mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { array, object, string, type Infer } from "@codenhub/validation";
import { ProviderError } from "@racter/app/ai/types";
import type { ModelInfo, TextProvider } from "@racter/app/ai/types";

import { Item, Message, parsePlan, Point } from "./data.ts";
import { checked, EvalError, hash, missing, readJson, save } from "./files.ts";

const CHUNK = 20;
const INSTRUCTIONS =
  "Write the next chunk of a natural roleplay transcript. Alternate user and character starting with user. Follow the cast and genre, preserve continuity, and plant every requested item at its exact one-based message number. Return the messages, the items in order with their actual descriptions and absolute points, and a concise running summary for the next chunk. Do not mention the evaluation.";
const Progress = object({
  plan: string({ min: 64, max: 64 }),
  summary: string({ max: 4000 }),
  history: array(Message, { max: 600 }),
  manifest: array(Item, { max: 600 }),
  parts: array(object({ start: Point, end: Point, model: string({ min: 1, max: 200 }) }), { max: 30 }),
});
type Progress = Infer<typeof Progress>;
interface DraftOptions {
  root: string;
  provider: TextProvider;
  model: ModelInfo;
  plan: unknown;
}

/**
 * Drafts a transcript 20 messages at a time. Each finished part is saved under `.out/drafts`, so a failed
 * draft continues from its first unfinished part when run again, with the same model or another. The
 * transcript directory is written only once every part is done, and never over an existing one.
 */
export async function draft(options: DraftOptions): Promise<void> {
  const { root, provider, model } = options;
  const plan = parsePlan(options.plan);
  const { name, character, persona } = plan;
  const dir = join(root, "transcripts", name);
  const exists = new EvalError("Transcript already exists. Choose a new plan name.");
  if (await present(dir)) {
    throw exists;
  }
  const file = join(root, ".out", "drafts", name + ".json");
  const progress = await readProgress(file, hash(plan));
  await writeParts({ provider, model, file }, plan, progress);
  try {
    await mkdir(dir);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      throw exists;
    }
    throw error;
  }
  await Promise.all([
    save(join(dir, "character.json"), character),
    save(join(dir, "persona.json"), persona),
    save(join(dir, "messages.json"), progress.history),
    save(join(dir, "manifest.json"), { approved: false, items: progress.manifest }),
    save(join(dir, "probes.json"), []),
    save(join(dir, "draft.json"), { parts: progress.parts }),
  ]);
  await rm(file);
}

async function present(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (missing(error)) {
      return false;
    }
    throw error;
  }
}

async function readProgress(file: string, plan: string): Promise<Progress> {
  let raw: unknown;
  try {
    raw = await readJson(file);
  } catch (error) {
    if (missing(error)) {
      return { plan, summary: "", history: [], manifest: [], parts: [] };
    }
    throw error;
  }
  const progress = checked(Progress, raw, "draft progress in " + file);
  if (progress.plan !== plan) {
    throw new EvalError(
      "The plan changed since its saved parts were written. Give the plan a new name, or delete " +
        file +
        " to start over.",
    );
  }
  return progress;
}

async function writeParts(
  { provider, model, file }: Pick<DraftOptions, "provider" | "model"> & { file: string },
  plan: ReturnType<typeof parsePlan>,
  progress: Progress,
) {
  const { character, persona, genre, items, length } = plan;
  const { history, manifest } = progress;
  for (let start = history.length + 1; start <= length; start += CHUNK) {
    const end = Math.min(start + CHUNK - 1, length);
    const count = end - start + 1;
    const plants = items.filter((i) => i.point >= start && i.point <= end);
    const schema = object({
      summary: string({ min: 1, max: 4000 }),
      messages: array(Message, { min: count, max: count }),
      items: array(Item, { min: plants.length, max: plants.length }),
    });
    const request = {
      character,
      persona,
      genre,
      length,
      start,
      end,
      plants,
      summary: progress.summary,
      recent: history.slice(-6),
    };
    let answer;
    try {
      // Each chunk needs the previous summary and the end of its dialogue.
      // oxlint-disable-next-line no-await-in-loop
      answer = await provider.generateObject({
        model,
        name: "transcript",
        schema,
        instructions: INSTRUCTIONS,
        messages: [{ role: "user", content: JSON.stringify(request) }],
      });
    } catch (error) {
      throw partFailed(start, end, error);
    }
    if (
      answer.items.some((item, i) => item.point !== plants[i]?.point || item.kind !== plants[i]?.kind) ||
      answer.messages.some((m, i) => m.author !== (i % 2 === 0 ? "user" : "character"))
    ) {
      throw partFailed(start, end, "The draft changed plant locations or speaker order");
    }
    progress.summary = answer.summary;
    history.push(...answer.messages);
    manifest.push(...answer.items);
    progress.parts.push({ start, end, model: model.id });
    // The next part's request waits for this one, and a failure must find it saved.
    // oxlint-disable-next-line no-await-in-loop
    await save(file, progress);
  }
}

function partFailed(start: number, end: number, failure: unknown): Error {
  let reason: string;
  if (typeof failure === "string") {
    reason = failure;
  } else if (failure instanceof ProviderError) {
    const cause = failure.cause as { providerMessage?: unknown } | undefined;
    reason =
      typeof cause?.providerMessage === "string"
        ? cause.providerMessage
        : "OpenRouter request failed (" + failure.kind + ")";
  } else {
    return failure instanceof Error ? failure : new Error("The draft failed", { cause: failure });
  }
  const saved = start === 1 ? "" : " The " + (start - 1) + " messages before them are saved.";
  return new EvalError(
    "Messages " +
      start +
      " to " +
      end +
      " could not be written. " +
      reason +
      "." +
      saved +
      " Run the same command to continue, with this model or another.",
    { cause: failure },
  );
}
