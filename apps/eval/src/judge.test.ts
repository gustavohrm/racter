import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import { loadTranscript } from "./data.ts";
import { readJson, hash, save } from "./files.ts";
import { models, pair, temporary } from "./fixtures.ts";
import {
  agreement,
  calibrate,
  requireCalibration,
  orderPair,
  contextFor,
  judge,
  sampleRun,
  serializePair,
} from "./judge.ts";
it("shows the judge old events through the point and only recent dialogue", async () => {
  const transcript = await loadTranscript(await temporary(), "harbour");
  transcript.messages = Array.from({ length: 451 }, (_, i) => ({ author: "user", text: "line " + (i + 1) }));
  transcript.manifest.items = [
    { point: 40, kind: "old-event", text: "The crew was robbed." },
    { point: 450, kind: "promise", text: "I owe you." },
    { point: 451, kind: "fact", text: "Future revelation" },
  ];
  const context = contextFor(transcript, { point: 450, kind: "relevance", message: "A loan?" });
  expect(context.earlierEvents).toEqual(["The crew was robbed.", "I owe you."]);
  expect(context.history.map((m) => m.text)).toEqual(Array.from({ length: 12 }, (_, i) => "line " + (439 + i)));
  const input = { ...context, A: "No.", B: "Sure." };
  let prompt = "";
  const provider = createScriptedProvider({
    objects: [{ choice: "A", reason: "Fits." }],
    objectRequestObserver: (r) => {
      prompt = r.messages[0]!.content;
    },
  });
  await judge({ provider, model: models[3]! }, input);
  expect(prompt).toContain("Earlier events in the story");
  expect(prompt).toContain("The crew was robbed.");
  expect(prompt).not.toMatch(/Future revelation|line 451/);
});
it("rotates blind pairs across story, model and kind using the run seed", async () => {
  const groups = [
    ["harbour", "a/cheap", "voice"],
    ["harbour", "a/cheap", "scene"],
    ["coast", "a/cheap", "voice"],
    ["harbour", "b/mid", "voice"],
  ];
  const pairs = groups.flatMap(([story, model, kind], i) =>
    Array.from({ length: 40 }, (_, j) => ({ story, model, kind, pair: { ...pair, message: i + "-" + j } })),
  );
  const sample = sampleRun({ seed: 10, pairs });
  expect(sample).toEqual(sampleRun({ seed: 10, pairs }));
  expect(sample.pairs).not.toEqual(sampleRun({ seed: 11, pairs }).pairs);
  expect(new Set(sample.pairs.map((p) => p.message)).size).toBe(30);
  for (let i = 0; i < 28; i += 4) {
    expect(new Set(sample.pairs.slice(i, i + 4).map((p) => p.message[0])).size).toBe(4);
  }
  const root = await temporary();
  const model = models[3]!;
  const provider = createScriptedProvider({
    objects: Array(30).fill({ choice: "A", reason: "Fits." }),
    objectRequestObserver: (r) => {
      expect(r.messages[0]!.content).not.toContain("a/cheap");
    },
  });
  await calibrate({
    root,
    model,
    provider,
    ...sample,
    ask: async (shown) => {
      expect(shown).not.toHaveProperty("model");
      return "A";
    },
  });
  expect(await readJson(join(root, ".out", "calibration", hash(model.id) + ".json"))).toMatchObject({ seed: 10 });
});
it("keeps a fully filtered reply in the blind calibration sample", () => {
  const record = { story: "harbour", model: "a/cheap", kind: "scene", pair: { ...pair, A: "" } };
  expect(sampleRun({ seed: 0, pairs: Array(30).fill(record) }).pairs[0]?.A).toBe("");
});
it("ignores human ties only and passes at exactly 80 percent", () => {
  expect(agreement(["A", "A", "B", "B", "A", "tie"], ["A", "A", "B", "B", "tie", "A"])).toEqual({
    matched: 4,
    total: 5,
    passed: true,
  });
  expect(agreement(["tie"], ["tie"]).passed).toBe(false);
  expect(agreement(["A", "B", "B", "A"], ["A", "B", "B", "B"]).passed).toBe(false);
});
it("assigns both orders repeatably", () => {
  const order = () => Array.from({ length: 20 }, (_, i) => orderPair(73, i));
  expect(order()).toEqual(order());
  expect(new Set(order())).toEqual(new Set([false, true]));
});
it("asks the human blind before judging and binds the pass to model and prompt", async () => {
  const root = await temporary();
  const model = models[3]!;
  const shownPrompts: string[] = [];
  const provider = createScriptedProvider({
    models,
    objectRequestObserver: (request) => {
      expect(request.messages[0]?.content).toBe(shownPrompts.shift());
    },
    objects: Array.from({ length: 30 }, () => ({ choice: "A", reason: "Fits." })),
  });
  const pairs = Array.from({ length: 30 }, () => pair);
  await expect(requireCalibration(root, model.id)).rejects.toThrow(/calibrat/);
  let asked = 0;
  const result = await calibrate({
    root,
    model,
    provider,
    pairs,
    ask: async (shown) => {
      expect(shown).toEqual(pair);
      shownPrompts.push(serializePair(shown));
      expect(provider.log).toHaveLength(0);
      asked++;
      return "A";
    },
  });
  expect(asked).toBe(30);
  expect(result.passed).toBe(true);
  const record = await readJson(join(root, ".out", "calibration", hash(model.id) + ".json"));
  expect(record).toMatchObject({ inputHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  await expect(requireCalibration(root, model.id)).resolves.toBeUndefined();
  await expect(requireCalibration(root, models[1]!.id)).rejects.toThrow(/calibrat/);
  await expect(requireCalibration(root, model.id, "changed")).rejects.toThrow(/calibrat/);
  await save(join(root, ".out", "calibration", hash(model.id) + ".json"), {
    ...Object(record),
    inputHash: "0".repeat(64),
  });
  await expect(requireCalibration(root, model.id)).rejects.toThrow(/calibrat/);
});
