import { cp } from "node:fs/promises";
import { join } from "node:path";

import { expect, it } from "vitest";

import plan from "../plans/harbour.json";
import { loadCorpus, loadTranscript, parseConfig, parsePlan } from "./data.ts";
import { config, temporary, files } from "./fixtures.ts";

it("requires three to five long stories for a real evaluation", async () => {
  const root = await temporary();
  await expect(loadCorpus(root, ["harbour"])).rejects.toThrow(/three/);
  const directory = join(root, "transcripts");
  const names = ["harbour", "coast", "inlet"];
  await Promise.all(
    names.slice(1).map((name) => cp(join(directory, "harbour"), join(directory, name), { recursive: true })),
  );
  await expect(loadCorpus(root, names)).rejects.toThrow(/300/);
});

it("reads the cast, history, plant locations and exact answers", async () => {
  const transcript = await loadTranscript(await temporary(), "harbour");
  expect(transcript.character).toEqual(files["character.json"]);
  expect(transcript.persona).toEqual(files["persona.json"]);
  expect(transcript.messages).toEqual(files["messages.json"]);
  expect(transcript.manifest).toEqual(files["manifest.json"]);
  expect(transcript.probes).toEqual(files["probes.json"]);
  expect(transcript.hash).toMatch(/^[a-f0-9]{64}$/);
});
it.each([
  ["character.json", {}],
  ["persona.json", {}],
  ["messages.json", [{ author: "other", text: "x" }]],
  ["manifest.json", { approved: true, items: [{ point: 5, kind: "fact", text: "late" }] }],
  ["manifest.json", { approved: false, items: plan.items.slice(0, 1) }],
  ["probes.json", [{ point: 0, kind: "voice", message: "?" }]],
  ["probes.json", [{ point: 5, kind: "voice", message: "?" }]],
  ["probes.json", [{ point: 2, kind: "recall", message: "?" }]],
  ["probes.json", [{ point: 2, kind: "voice", message: "?", expected: ["word"] }]],
  ["probes.json", [{ point: 2, kind: "recall", message: "?", expected: [" "] }]],
] as const)("rejects invalid or unapproved %s data", async (file, value) => {
  await expect(loadTranscript(await temporary({ [file]: value }), "harbour")).rejects.toThrow(file);
});
it("refuses a judge from a panel family", () => {
  expect(() => parseConfig({ ...config, judge: "B/different" })).toThrow(/family/);
});
it.each([
  { panel: ["one/x"] },
  { versions: ["baseline", "unknown"] },
  { transcripts: ["../escape"] },
  { budget: 0 },
  { panel: ["a/x", "a/x", "b/y"] },
])("rejects invalid run settings %o", (change) => {
  expect(() => parseConfig({ ...config, ...change })).toThrow(/config/);
});
it("accepts the example plan and rejects plants past its end", () => {
  expect(parsePlan(plan)).toEqual(plan);
  expect(() => parsePlan({ ...plan, length: 300, items: [{ point: 301, kind: "fact", text: "late" }] })).toThrow(
    /plan/,
  );
});
it("applies validated starting value overrides for selected versions", () => {
  const values = { full: { minRecentMessages: 18, maxAppraisalRevisions: 0 } };
  expect(parseConfig({ ...config, values }).values).toEqual(values);
  expect(() => parseConfig({ ...config, values: { full: { notAValue: 12 } } })).toThrow(/config/);
  expect(() => parseConfig({ ...config, values: { "without-check": { minRecentMessages: 6 } } })).toThrow(/config/);
});
