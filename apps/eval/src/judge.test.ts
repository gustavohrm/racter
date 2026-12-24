import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import { judgedStory, loadTranscript, type Probe } from "./data.ts";
import { EvalError, readJson, hash, save } from "./files.ts";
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
  type Choice,
} from "./judge.ts";
it("shows the judge old events through the point and only recent dialogue", async () => {
  const transcript = await loadTranscript(await temporary(), "harbour");
  transcript.messages = Array.from({ length: 451 }, (_, i) => ({
    author: "user",
    heardBy: [],
    text: "line " + (i + 1),
  }));
  transcript.manifest.items = [
    { point: 40, kind: "old-event", text: "The crew was robbed." },
    { point: 450, kind: "promise", text: "I owe you." },
    { point: 451, kind: "fact", text: "Future revelation" },
  ];
  const probe: Probe = {
    point: 450,
    kind: "relevance",
    message: "A loan?",
    checks: "The reply should set hard terms after the robbery.",
  };
  const context = contextFor(judgedStory(transcript, probe), probe);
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
  expect(prompt).toContain("What this probe checks");
  expect(prompt).toContain("The reply should set hard terms after the robbery.");
  expect(prompt).toContain("The crew was robbed.");
  expect(prompt).not.toMatch(/Future revelation|line 451/);
});
it("lets the judge use the model's default reasoning", async () => {
  const provider = createScriptedProvider({
    objects: [{ choice: "A", reason: "Fits." }],
    objectRequestObserver: (request) => {
      expect(request.useDefaultReasoning).toBe(true);
    },
  });
  await judge({ provider, model: models[3]! }, pair);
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
  // The whole pool, in rotation, so pairs asked after the first 30 rotate the same way.
  expect(new Set(sample.pairs.map((p) => p.message)).size).toBe(160);
  for (let i = 0; i < 160; i += 4) {
    expect(new Set(sample.pairs.slice(i, i + 4).map((p) => p.message[0])).size).toBe(4);
  }
  const root = await temporary();
  const model = models[3]!;
  const provider = createScriptedProvider({
    objects: Array(160).fill({ choice: "A", reason: "Fits." }),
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
it("ignores human ties only and passes at exactly 80 percent of at least 20 preferences", () => {
  const human = [...Array<Choice>(20).fill("A"), "tie" as const];
  // 16 of 20 agree; the judge's tie on the 17th counts against it, and the human tie drops out.
  const answers = [...Array<Choice>(16).fill("A"), "tie" as const, ...Array<Choice>(3).fill("B"), "A" as const];
  expect(agreement(human, answers)).toEqual({ matched: 16, total: 20, passed: true });
  expect(agreement(human, ["B", ...answers.slice(1)])).toEqual({ matched: 15, total: 20, passed: false });
  expect(agreement(["tie"], ["tie"]).passed).toBe(false);
});
it("fails fewer than 20 preferences however well the judge agrees", () => {
  // 80% of a handful is noise: 4 of 5 has a 95% Wilson interval from 38% to 96%.
  expect(agreement([...Array<Choice>(25).fill("tie"), ...Array<Choice>(5).fill("A")], Array(30).fill("A"))).toEqual({
    matched: 5,
    total: 5,
    passed: false,
  });
  expect(agreement(Array(19).fill("A"), Array(19).fill("A")).passed).toBe(false);
});
it("asks for more pairs, in sample order, until 20 are not ties", async () => {
  const root = await temporary();
  const model = models[3]!;
  const pairs = Array.from({ length: 40 }, (_, index) => ({ ...pair, message: "Pair " + index }));
  const provider = createScriptedProvider({ objects: Array(40).fill({ choice: "A", reason: "Fits." }) });
  const shown: string[] = [];

  const result = await calibrate({
    root,
    model,
    provider,
    pairs,
    // The first 15 are ties, so the first 30 hold 15 preferences, and 5 more are needed.
    ask: async ({ message }) => (shown.push(message) <= 15 ? "tie" : "A"),
  });

  expect(shown).toEqual(pairs.slice(0, 35).map(({ message }) => message));
  expect(provider.log).toHaveLength(35);
  expect(result).toEqual({ matched: 20, total: 20, passed: true });
  await expect(requireCalibration(root, model.id)).resolves.toBeUndefined();
});
it("fails, saying so, when the pairs run out before 20 preferences, without paying the judge", async () => {
  const root = await temporary();
  const model = models[3]!;
  const provider = createScriptedProvider({ objects: Array(32).fill({ choice: "A", reason: "Fits." }) });
  let asked = 0;

  const calibration = calibrate({
    root,
    model,
    provider,
    pairs: Array(32).fill(pair),
    ask: async () => (++asked <= 13 ? "tie" : "A"),
  });

  await expect(calibration).rejects.toThrow(/19 of the 32 pairs.*at least 20/);
  await expect(calibration).rejects.toBeInstanceOf(EvalError);
  expect(asked).toBe(32);
  expect(provider.log).toHaveLength(0);
  await expect(requireCalibration(root, model.id)).rejects.toThrow(/calibrat/);
});
it("keeps the previous calibration when the pairs run out", async () => {
  const root = await temporary();
  const model = models[3]!;
  const verdicts = Array(30).fill({ choice: "A", reason: "Fits." });
  await calibrate({
    root,
    model,
    provider: createScriptedProvider({ objects: verdicts }),
    pairs: Array(30).fill(pair),
    ask: async () => "A",
  });

  const calibration = calibrate({
    root,
    model,
    provider: createScriptedProvider(),
    pairs: Array(30).fill(pair),
    ask: async () => "tie",
  });

  await expect(calibration).rejects.toThrow(/at least 20/);
  await expect(requireCalibration(root, model.id)).resolves.toBeUndefined();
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
