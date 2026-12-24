import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, it } from "vitest";

import plan from "../plans/harbour.json";
import { loadCorpus, loadTranscript, parseConfig, parsePlan } from "./data.ts";
import { hash } from "./files.ts";
import { config, temporary, files } from "./fixtures.ts";

it("keeps the README comparison on identical starting values for all versions", async () => {
  const readme = await readFile(join(import.meta.dirname, "../README.md"), "utf8");
  const example = readme.split("## Run configuration")[1]!.split("```json")[1]!.split("```")[0]!;
  const parsed = parseConfig(JSON.parse(example));
  expect(parsed.values?.full).toEqual({ minRecentMessages: 16 });
  for (const version of parsed.versions) {
    expect(parsed.values?.[version]).toEqual(parsed.values?.full);
  }
});

it("accepts one to five approved long stories, retaining length checks", async () => {
  const root = await temporary({ "messages.json": Array.from({ length: 75 }, () => files["messages.json"]).flat() });
  await expect(loadCorpus(root, ["harbour"])).resolves.toHaveLength(1);
  const directory = join(root, "transcripts");
  const names = ["harbour", "coast", "inlet", "hill", "lake"];
  await Promise.all(
    names.slice(1).map((name) => cp(join(directory, "harbour"), join(directory, name), { recursive: true })),
  );
  await expect(loadCorpus(root, names.slice(0, 2))).resolves.toHaveLength(2);
  await expect(loadCorpus(root, names)).resolves.toHaveLength(5);
  await expect(loadCorpus(root, [])).rejects.toThrow(/one to five/);
  await expect(loadCorpus(root, [...names, "extra"])).rejects.toThrow(/one to five/);
  await expect(loadCorpus(await temporary(), ["harbour"])).rejects.toThrow(/300/);
});

it("reads the cast, history, plant locations and exact answers", async () => {
  const transcript = await loadTranscript(await temporary(), "harbour");
  expect(transcript.cast).toEqual([files["character.json"]]);
  expect(transcript.persona).toEqual(files["persona.json"]);
  const { id } = files["character.json"];
  expect(transcript.messages.map(({ text }) => text)).toEqual(files["messages.json"].map(({ text }) => text));
  expect(transcript.messages.slice(0, 2)).toMatchObject([
    { author: "user", heardBy: [id] },
    { author: id, heardBy: [] },
  ]);
  expect(transcript.manifest).toEqual(files["manifest.json"]);
  expect(transcript.probes).toEqual(files["probes.json"]);
  expect(transcript.hash).toMatch(/^[a-f0-9]{64}$/);
});
it("requires checks on judged probes and rejects them on exact probes", async () => {
  const root = await temporary({
    "probes.json": [{ point: 4, kind: "voice", message: "What now?", checks: "  Keep the guarded voice.  " }],
  });
  await expect(loadTranscript(root, "harbour")).resolves.toMatchObject({
    probes: [{ checks: "Keep the guarded voice." }],
  });
  await expect(
    loadTranscript(await temporary({ "probes.json": [{ point: 4, kind: "voice", message: "What now?" }] }), "harbour"),
  ).rejects.toThrow(/probes/);
  await expect(
    loadTranscript(
      await temporary({
        "probes.json": [{ point: 2, kind: "recall", message: "Name?", expected: "Kestrel", checks: "Recall it." }],
      }),
      "harbour",
    ),
  ).rejects.toThrow(/probes/);
});
it("keeps the reply hash equal to the old transcript hash when probes have no checks", async () => {
  const probes = [{ point: 2, kind: "recall", message: "Name?", expected: "Kestrel" }];
  const root = await temporary({ "probes.json": probes });
  const transcript = await loadTranscript(root, "harbour");
  expect(transcript.hash).toBe(
    hash([files["character.json"], files["persona.json"], files["messages.json"], files["manifest.json"], probes]),
  );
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
it("accepts a panel of up to eight models", () => {
  const panel = Array.from({ length: 8 }, (_, index) => `m${index}/x`);
  expect(parseConfig({ ...config, panel }).panel).toEqual(panel);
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
  { panel: Array.from({ length: 9 }, (_, index) => `m${index}/x`) },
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
  const values = {
    full: {
      minRecentMessages: 18,
      maxAppraisalRevisions: 0,
      maxNewGrudges: 1,
      maxRoundMessages: 2,
      turnMessages: 8,
      maxQuietMessages: 20,
    },
  };
  expect(parseConfig({ ...config, values }).values).toEqual(values);
  expect(() => parseConfig({ ...config, values: { full: { notAValue: 12 } } })).toThrow(/config/);
  expect(() => parseConfig({ ...config, values: { "without-check": { minRecentMessages: 6 } } })).toThrow(/config/);
});
