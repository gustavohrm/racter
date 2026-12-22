import { mkdir, rmdir } from "node:fs/promises";
import { join } from "node:path";

import { array, object, string, type Infer } from "@codenhub/validation";
import type { ModelInfo, TextProvider } from "@racter/app/ai/types";

import { Item, Message, parsePlan } from "./data.ts";
import { EvalError, save } from "./files.ts";

const CHUNK = 20;
const INSTRUCTIONS =
  "Write the next chunk of a natural roleplay transcript. Alternate user and character starting with user. Follow the cast and genre, preserve continuity, and plant every requested item at its exact one-based message number. Return the messages, the items in order with their actual descriptions and absolute points, and a concise running summary for the next chunk. Do not mention the evaluation.";
interface DraftOptions {
  root: string;
  provider: TextProvider;
  model: ModelInfo;
  plan: unknown;
}
export async function draft(options: DraftOptions): Promise<void> {
  const { root, provider, model } = options;
  const plan = parsePlan(options.plan);
  const { name, character, persona } = plan;
  const base = join(root, "transcripts");
  await mkdir(base, { recursive: true });
  const dir = join(base, name);
  try {
    await mkdir(dir);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      throw new EvalError("Transcript already exists. Choose a new plan name.");
    }
    throw error;
  }
  let result;
  try {
    result = await writeChunks({ provider, model }, plan);
  } catch (error) {
    // Release only our empty reservation. Never remove a directory containing edits.
    await rmdir(dir);
    throw error;
  }
  await Promise.all([
    save(join(dir, "character.json"), character),
    save(join(dir, "persona.json"), persona),
    save(join(dir, "messages.json"), result.history),
    save(join(dir, "manifest.json"), { approved: false, items: result.manifest }),
    save(join(dir, "probes.json"), []),
  ]);
}
async function writeChunks(
  { provider, model }: Pick<DraftOptions, "provider" | "model">,
  plan: ReturnType<typeof parsePlan>,
) {
  const { character, persona, genre, items, length } = plan;
  const history: Infer<typeof Message>[] = [];
  const manifest: Infer<typeof Item>[] = [];
  let summary = "";
  for (let start = 1; start <= length; start += CHUNK) {
    const end = Math.min(start + CHUNK - 1, length);
    const count = end - start + 1;
    const plants = items.filter((i) => i.point >= start && i.point <= end);
    const schema = object({
      summary: string({ min: 1, max: 4000 }),
      messages: array(Message, { min: count, max: count }),
      items: array(Item, { min: plants.length, max: plants.length }),
    });
    const request = { character, persona, genre, length, start, end, plants, summary, recent: history.slice(-6) };
    // Each chunk needs the previous summary and the end of its dialogue.
    // oxlint-disable-next-line no-await-in-loop
    const answer = await provider.generateObject({
      model,
      name: "transcript",
      schema,
      instructions: INSTRUCTIONS,
      messages: [{ role: "user", content: JSON.stringify(request) }],
    });
    if (
      answer.items.some((item, i) => item.point !== plants[i]?.point || item.kind !== plants[i]?.kind) ||
      answer.messages.some((m, i) => m.author !== (i % 2 === 0 ? "user" : "character"))
    ) {
      throw new EvalError("The draft changed plant locations or speaker order. Review the plan before retrying.");
    }
    summary = answer.summary;
    history.push(...answer.messages);
    manifest.push(...answer.items);
  }
  return { history, manifest };
}
