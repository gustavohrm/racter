import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ModelInfo } from "@racter/app/ai/types";
import { onTestFinished } from "vitest";

import plan from "../plans/harbour.json";

export const config = {
  versions: ["baseline", "full"],
  panel: ["a/cheap", "b/mid", "c/strong"],
  judge: "d/judge",
  transcripts: ["harbour"],
  budget: 20,
  seed: 47,
};
export const models: ModelInfo[] = [...config.panel, config.judge].map((id) => ({
  id,
  name: id,
  contextLength: 16000,
  pricing: { input: 1, output: 2 },
  supports: { tools: false, jsonMode: true, structuredOutputs: true },
}));
export const messages: { author: "user" | "character"; text: string }[] = [
  { author: "user", text: "What's that ship?" },
  { author: "character", text: "Kestrel." },
  { author: "user", text: "What happened?" },
  { author: "character", text: "A shipwreck!" },
];
export const files = {
  "character.json": plan.character,
  "persona.json": plan.persona,
  "messages.json": messages,
  "manifest.json": { approved: true, items: plan.items.slice(0, 1) },
  "probes.json": [
    { kind: "recall", point: 2, message: "Name?", expected: ["Kestrel", "Falcon"] },
    {
      kind: "voice",
      point: 4,
      message: "What now?",
      checks: "The reply should preserve the character's guarded voice.",
    },
  ],
};
export const pair = {
  character: plan.character,
  earlierEvents: ["The ferry is called Kestrel."],
  history: messages,
  message: "What now?",
  checks: "The reply should preserve the character's guarded voice.",
  A: "Row!",
  B: "We wait.",
};
export const reflection = {
  scene: { place: "harbour", present: [], time: "dawn", situation: "fog" },
  episodes: [],
  facts: [],
  intentions: [],
  grudges: [],
  relationshipChange: { trust: 0, affection: 0, tension: 0 },
  changeCause: "",
  mood: "alert",
};
export async function temporary(overrides: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), "racter-eval-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "transcripts", "harbour");
  await mkdir(dir, { recursive: true });
  await Promise.all(
    Object.entries({ ...files, ...overrides }).map(([file, value]) =>
      writeFile(join(dir, file), JSON.stringify(value)),
    ),
  );
  return root;
}
