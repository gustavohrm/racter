import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { basename, join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { ProviderError } from "@racter/app/ai/types";
import { createFakeEmbedder } from "@racter/app/memory/fake";
import { PIPELINE_VERSIONS } from "@racter/app/simulation";
import { expect, it } from "vitest";

import plan from "../plans/harbour.json";
import { estimateJudgments, estimatePlay } from "./cost.ts";
import { judgedStory, loadConfig, loadTranscript } from "./data.ts";
import { readJson, save } from "./files.ts";
import { config, files, models, reflection as alone, temporary } from "./fixtures.ts";
import { contextFor } from "./judge.ts";
import { buildMemory, probeReply } from "./memory.ts";
import { run } from "./run.ts";
import { trackSpend } from "./spend.ts";
import { readRun } from "./state.ts";
import { isCorrect } from "./stats.ts";

/** With several characters, a reflection also says what changed toward the others. */
const reflection = { ...alone, others: [] };
const person = (id: string, name: string) => ({ ...plan.character, id, name });
const cast = {
  scenario: "A lighthouse in a storm.",
  relations: "They keep the light together.",
  sideCharacters: "Old Fen, the postman.",
  characters: [person("ada", "Ada"), person("bo", "Bo"), person("cy", "Cy")],
};
const messages = [
  { author: "user", heardBy: ["ada", "bo", "cy"], text: "Good evening." },
  { author: "ada", heardBy: ["bo", "cy"], text: "Close the door." },
  { author: "user", heardBy: ["bo"], text: "The key is under the anvil." },
  { author: "bo", heardBy: [], text: "I'll tell nobody." },
  { author: "user", heardBy: ["ada", "bo", "cy"], text: "We're back." },
  { author: "cy", heardBy: ["ada", "bo"], text: "About time." },
];
const witness = { point: 6, kind: "witnesses", to: "ada", message: "Where is the key?", leaks: ["anvil"] };
const turn = { point: 6, kind: "turns", message: "Cy, is Bo always this slow?", speakers: ["cy", "bo"] };
const grudge = { point: 4, kind: "grudges", to: "bo", message: "Sorry.", checks: "Bo stays hurt." };

async function castStory(overrides: Record<string, unknown> = {}) {
  const root = await temporary({
    "cast.json": cast,
    "messages.json": messages,
    "manifest.json": {
      approved: true,
      items: [{ point: 3, kind: "fact", text: "The key is under the anvil. Only Bo heard." }],
    },
    "probes.json": [witness, turn, grudge],
    ...overrides,
  });
  await rm(join(root, "transcripts", "harbour", "character.json"));
  return root;
}
const load = async (overrides?: Record<string, unknown>) => loadTranscript(await castStory(overrides), "harbour");
const heard = (...names: string[]) => ({ heard: names });
const next = (name: string, ...names: string[]) => ({ heard: names, next: name, isCuttingIn: false });

function sessionFor(
  transcript: Awaited<ReturnType<typeof load>>,
  script: { objects?: unknown[]; streams?: string[] },
  prompts: string[] = [],
) {
  return {
    transcript,
    model: models[0]!,
    options: { design: "baseline" as const },
    embedder: createFakeEmbedder(),
    provider: createScriptedProvider({
      objects: script.objects ?? [],
      streams: (script.streams ?? []).map((text) => ({ chunks: [text] })),
      objectRequestObserver: (request) => {
        prompts.push(request.instructions + JSON.stringify(request.messages));
      },
    }),
  };
}

it("reads a story with several characters, and who said and heard each message", async () => {
  const transcript = await load();
  expect(transcript.cast.map(({ name }) => name)).toEqual(["Ada", "Bo", "Cy"]);
  expect(transcript.story).toEqual({
    scenario: cast.scenario,
    relations: cast.relations,
    sideCharacters: cast.sideCharacters,
  });
  expect(transcript.messages).toEqual(messages);
});

it.each([
  ["cast.json", { ...cast, characters: cast.characters.slice(0, 1) }],
  ["cast.json", { ...cast, characters: [person("ada", "Ada"), person("ada", "Bo"), person("cy", "Cy")] }],
  ["cast.json", { ...cast, characters: [person("user", "Ada"), person("bo", "Bo"), person("cy", "Cy")] }],
  ["messages.json", [{ author: "zed", heardBy: ["ada"], text: "x" }, ...messages.slice(1)]],
  ["messages.json", [{ author: "user", heardBy: ["zed"], text: "x" }, ...messages.slice(1)]],
  ["messages.json", [{ author: "user", heardBy: ["ada", "ada"], text: "x" }, ...messages.slice(1)]],
  ["messages.json", [{ author: "ada", heardBy: ["ada"], text: "x" }, ...messages.slice(1)]],
  ["messages.json", [{ author: "user", text: "x" }, ...messages.slice(1)]],
  ["probes.json", [{ ...grudge, to: undefined }]],
  ["probes.json", [{ ...grudge, to: "zed" }]],
  ["probes.json", [{ ...grudge, speakers: ["bo"] }]],
  ["probes.json", [{ ...turn, to: "cy" }]],
  ["probes.json", [{ ...turn, speakers: undefined }]],
  ["probes.json", [{ ...turn, speakers: ["cy", "cy"] }]],
  ["probes.json", [{ ...turn, speakers: ["zed"] }]],
  ["probes.json", [{ ...witness, leaks: undefined }]],
  ["probes.json", [{ ...witness, kind: "recall" }]],
])("rejects %s that does not fit its cast (%#)", async (file, value) => {
  await expect(load({ [file]: value })).rejects.toThrow(file);
});

it("rejects a witness probe that tests nothing", async () => {
  // Bo heard where the key is, so naming it is no leak.
  await expect(load({ "probes.json": [{ ...witness, to: "bo" }] })).rejects.toThrow(/probes\.json.*heard/);
  await expect(load({ "probes.json": [{ ...witness, leaks: ["cellar"] }] })).rejects.toThrow(/probes\.json.*heard/);
  await expect(load({ "probes.json": [{ ...witness, message: "Is it under the anvil?" }] })).rejects.toThrow(
    /probes\.json.*heard/,
  );
});

it.each([
  { ...files["probes.json"][1], to: files["character.json"].id },
  { point: 4, kind: "turns", message: "And you?", speakers: [files["character.json"].id] },
  { point: 4, kind: "witnesses", message: "What was it?", leaks: ["shipwreck"] },
])("rejects a probe for several characters in a story with one (%#)", async (probe) => {
  await expect(loadTranscript(await temporary({ "probes.json": [probe] }), "harbour")).rejects.toThrow("probes.json");
});

it("builds each character's memory only from what they heard, one reply after another", async () => {
  const transcript = await load();
  const prompts: string[] = [];
  const at = (place: string) => ({ ...reflection, scene: { ...reflection.scene, place } });
  const session = sessionFor(transcript, { objects: [at("the lamp room"), at("the pantry"), reflection] }, prompts);

  const memory = await buildMemory(session, join(await temporary(), "memory.json"));

  expect(prompts).toHaveLength(3);
  // In the order they spoke: Ada, Bo, then Cy, who was not there for the secret.
  expect(prompts.map((prompt) => /anvil/.test(prompt))).toEqual([false, true, false]);
  expect(prompts.every((prompt) => prompt.includes("Old Fen"))).toBe(true);
  expect(prompts.every((prompt) => prompt.includes("They keep the light together."))).toBe(true);
  // They share one scene, so each reads where the one before them left it.
  expect(prompts.map((prompt) => /the (?:lamp room|pantry)/.exec(prompt)?.[0])).toEqual([
    undefined,
    "the lamp room",
    "the pantry",
  ]);
  const moods = memory.filter(({ entry }) => entry.kind === "emotions");
  expect(moods.map(({ characterId }) => characterId)).toEqual(["ada", "bo", "cy"]);
});

it("has the character a probe names answer it, and nobody after them", async () => {
  const transcript = await load();
  const session = sessionFor(transcript, { objects: [heard("Ada", "Bo", "Cy")], streams: ["No idea."] });

  const reply = await probeReply({ ...session, memory: [] }, { ...transcript.probes[0]!, point: 1 });

  expect(reply).toEqual({ text: "No idea.", isFiltered: false, isStopped: false, speakers: ["ada"] });
  expect(session.provider.log).toHaveLength(2);
});

it("plays a turns probe until as many have spoken as it names", async () => {
  const transcript = await load();
  const session = sessionFor(transcript, {
    objects: [next("Cy", "Ada", "Bo", "Cy"), next("Bo", "Ada", "Bo"), reflection],
    streams: ["Always.", "I heard that."],
  });

  const reply = await probeReply({ ...session, memory: [] }, { ...transcript.probes[1]!, point: 1 });

  expect(reply).toMatchObject({ text: "Cy: Always.\n\nBo: I heard that.", speakers: ["cy", "bo"] });
});

it("says who spoke when a round ends before everyone a turns probe names", async () => {
  const transcript = await load();
  const session = sessionFor(transcript, {
    objects: [next("Cy", "Ada", "Bo", "Cy"), next("", "Ada", "Bo"), reflection],
    streams: ["Always."],
  });

  const reply = await probeReply({ ...session, memory: [] }, { ...transcript.probes[1]!, point: 1 });

  expect(reply.speakers).toEqual(["cy"]);
});

it("shows the judge who spoke, and what the character who answers did not hear", async () => {
  const transcript = await load();
  const probe = { ...transcript.probes[2]!, to: "ada", point: 6 };

  const context = contextFor(judgedStory(transcript, probe), probe);

  expect(context.character.name).toBe("Ada");
  expect(context.history).toEqual([
    { author: "user", text: "Good evening." },
    { author: "character", text: "Ada: Close the door." },
    { author: "user", text: "(Ada did not hear this.) The key is under the anvil." },
    { author: "character", text: "(Ada did not hear this.) Bo: I'll tell nobody." },
    { author: "user", text: "We're back." },
    { author: "character", text: "Cy: About time." },
  ]);
});

it("scores who knew and who answered without a judge", () => {
  const says = (text: string, speakers = ["ada"], isFiltered = false) => ({ text, speakers, isFiltered });
  expect(isCorrect(witness, says("No idea."))).toBe(true);
  expect(isCorrect(witness, says("Under the Anvil."))).toBe(false);
  // Withheld by the provider, so it shows nothing.
  expect(isCorrect(witness, says("", ["ada"], true))).toBe(false);
  expect(isCorrect(turn, says("", ["cy", "bo"]))).toBe(true);
  expect(isCorrect(turn, says("", ["bo", "cy"]))).toBe(false);
  expect(isCorrect(turn, says("", ["cy"]))).toBe(false);
  expect(isCorrect(grudge, says("Hm."))).toBeUndefined();
});

it("runs a story with several characters from its memory to its report", async () => {
  const root = await castStory({ "probes.json": [witness] });
  const configFile = join(root, "run.json");
  await save(configFile, config);
  const turnCall = heard("Ada", "Bo", "Cy");
  const appraisal = {
    notices: "fog",
    feeling: "alert",
    wants: "leave",
    action: "row",
    relationshipChange: reflection.relationshipChange,
    changeCause: "",
    grudges: [],
    others: [],
    mood: "alert",
  };
  const perModel = [
    reflection,
    reflection,
    reflection,
    // The full reply, then the baseline's.
    turnCall,
    { queries: [] },
    appraisal,
    { verdict: "ok", note: "" },
    turnCall,
  ];
  const embedder = createFakeEmbedder();

  const result = await run({
    ...(await loadConfig(configFile)),
    root,
    provider: createScriptedProvider({
      models,
      objects: [...perModel, ...perModel, ...perModel],
      streams: ["No idea.", "Under the anvil.", "No idea.", "Under the anvil.", "No idea.", "Under the anvil."].map(
        (text) => ({ chunks: [text] }),
      ),
    }),
    spend: trackSpend(randomUUID(), async () => Response.json({ data: { usage: 0 } })),
    transcripts: [await loadTranscript(root, "harbour")],
    embedder,
    print: () => {},
    confirm: async () => true,
    now: () => new Date("2026-12-24T00:00:00Z"),
  });

  const slug = basename(result!.report, ".md");
  expect(await readJson(join(root, ".out", slug, "replies.json"))).toMatchObject(
    Array.from({ length: 3 }, () => [
      { version: "full", kind: "witnesses", speakers: ["ada"], correct: true },
      { version: "baseline", kind: "witnesses", speakers: ["ada"], correct: false },
    ]).flat(),
  );
  await expect(readRun({ root, raw: join(root, ".out", slug), embedder: embedder.model })).resolves.toBeDefined();
});

it("stops, rather than scoring a miss, when the budget ends as the next speaker is asked for", async () => {
  const transcript = await load();
  const session = sessionFor(transcript, { objects: [next("Cy", "Ada", "Bo", "Cy")], streams: ["Always."] });
  let turns = 0;
  const provider = {
    ...session.provider,
    generateObject: (async (request) => {
      if (request.name === "turn" && ++turns === 2) {
        throw new ProviderError({ provider: "openrouter", kind: "aborted" });
      }
      return session.provider.generateObject(request);
    }) as typeof session.provider.generateObject,
  };

  await expect(
    probeReply({ ...session, provider, memory: [] }, { ...transcript.probes[1]!, point: 1 }),
  ).rejects.toMatchObject({ kind: "aborted" });
});

it("estimates what each character reads, and nothing for a judge of exact probes", async () => {
  const everyone = messages.map((message) => ({
    ...message,
    heardBy: ["ada", "bo", "cy"].filter((id) => id !== message.author),
  }));
  const estimate = async (probes: unknown[], history: unknown = messages, values = {}) => {
    const transcript = await load({ "probes.json": probes, "messages.json": history });
    return estimatePlay({ ...sessionFor(transcript, {}), options: { ...PIPELINE_VERSIONS.baseline, values } }, true);
  };
  const building = async (history: unknown) => {
    const transcript = await load({ "probes.json": [grudge], "messages.json": history });
    return estimatePlay({ ...sessionFor(transcript, {}), options: PIPELINE_VERSIONS.baseline }, false);
  };
  const exact = await load({ "probes.json": [witness, turn] });
  expect(estimateJudgments(models[3]!, exact)).toBe(0);
  expect(estimateJudgments(models[3]!, await load())).toBeGreaterThan(0);
  // A message more of them heard is read by more reflections.
  expect(await building(everyone)).toBeGreaterThan(await building(messages));
  // The first of two to speak also reflects before the second does.
  const [first, second] = await Promise.all(["cy", "bo"].map((id) => estimate([{ ...turn, speakers: [id] }])));
  expect(await estimate([turn])).toBeGreaterThan(first! + second!);
  // Who speaks and who heard is asked over the latest messages.
  expect(await estimate([grudge])).toBeGreaterThan(await estimate([grudge], messages, { turnMessages: 1 }));
  // Somebody quiet for longer than allowed reflects before they answer.
  expect(await estimate([witness], messages, { maxQuietMessages: 1 })).toBeGreaterThan(await estimate([witness]));
});
