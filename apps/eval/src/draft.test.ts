import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import plan from "../plans/harbour.json";
import { loadTranscript } from "./data.ts";
import { draft } from "./draft.ts";
import { readJson } from "./files.ts";
import { messages, models, temporary } from "./fixtures.ts";

const short = plan.items.filter((item) => item.point <= 300);
function chunk(i: number) {
  return {
    summary: "Through chunk " + (i + 1),
    messages: Array.from({ length: 5 }, () => messages).flat(),
    items: short.filter((item) => item.point > i * 20 && item.point <= (i + 1) * 20),
  };
}

it("allows retry after a failed model request, naming the part and why it failed", async () => {
  const root = await temporary();
  const provider = createScriptedProvider({ objects: [{}, {}, {}, {}] });
  const options = { root, provider, model: models[0]!, plan: { ...plan, name: "retry" } };
  const failure =
    /^Messages 1 to 20 could not be written\. The model returned an invalid structured answer: summary: Expected string/;
  await expect(draft(options)).rejects.toThrow(failure);
  await expect(draft(options)).rejects.toThrow(failure);
  await expect(readdir(join(root, "transcripts"))).resolves.toEqual(["harbour"]);
});

it("keeps the finished parts of a failed draft and continues them with another model", async () => {
  const root = await temporary();
  const name = "resumed";
  const draftPlan = { ...plan, items: short, length: 300, name };
  const first = createScriptedProvider({ objects: [0, 1, 2].map(chunk) });
  await expect(draft({ root, provider: first, model: models[0]!, plan: draftPlan })).rejects.toThrow(
    /^Messages 61 to 80 could not be written\. .*The 60 messages before them are saved\. Run the same command/,
  );
  await expect(readdir(join(root, "transcripts"))).resolves.toEqual(["harbour"]);

  const prompts: string[] = [];
  const second = createScriptedProvider({
    objects: Array.from({ length: 12 }, (_, i) => chunk(i + 3)),
    objectRequestObserver: (r) => prompts.push(JSON.stringify(r.messages)),
  });
  await draft({ root, provider: second, model: models[1]!, plan: draftPlan });
  const dir = join(root, "transcripts", name);
  expect(prompts).toHaveLength(12);
  expect(prompts[0]).toContain("Through chunk 3");
  expect(prompts[0]).toContain('\\"start\\":61');
  expect(await readJson(join(dir, "messages.json"))).toHaveLength(300);
  expect(await readJson(join(dir, "manifest.json"))).toEqual({ approved: false, items: short });
  const parts = ((await readJson(join(dir, "draft.json"))) as { parts: unknown[] }).parts;
  expect(parts).toHaveLength(15);
  expect(parts[2]).toEqual({ start: 41, end: 60, model: models[0]!.id });
  expect(parts[3]).toEqual({ start: 61, end: 80, model: models[1]!.id });
  await expect(readdir(join(root, ".out", "drafts"))).resolves.toEqual([]);
});

it("refuses to continue saved parts after the plan changed", async () => {
  const root = await temporary();
  const draftPlan = { ...plan, items: short, length: 300, name: "changed" };
  const provider = createScriptedProvider({ objects: [chunk(0)] });
  await expect(draft({ root, provider, model: models[0]!, plan: draftPlan })).rejects.toThrow(/Messages 21 to 40/);
  const later = createScriptedProvider({ objects: [chunk(1)] });
  await expect(
    draft({ root, provider: later, model: models[0]!, plan: { ...draftPlan, genre: "Other" } }),
  ).rejects.toThrow(/plan changed/);
  expect(later.log).toHaveLength(0);
});

it("drafts consecutive chunks, carries continuity and leaves approval and probes to the reader", async () => {
  const root = await temporary();
  const prompts: string[] = [];
  const items = short;
  const provider = createScriptedProvider({
    objects: Array.from({ length: 15 }, (_, i) => chunk(i)),
    objectRequestObserver: (r) => prompts.push(JSON.stringify(r.messages)),
  });
  const name = "fresh";
  await draft({ root, provider, model: models[2]!, plan: { ...plan, items, length: 300, name } });
  const dir = join(root, "transcripts", name);
  expect(prompts).toHaveLength(15);
  expect(prompts[1]).toContain("Through chunk 1");
  expect(prompts[0]).not.toContain("Old Moll");
  expect(await readJson(join(dir, "messages.json"))).toHaveLength(300);
  expect(await readJson(join(dir, "manifest.json"))).toEqual({ approved: false, items });
  expect(await readJson(join(dir, "probes.json"))).toEqual([]);
  await expect(loadTranscript(root, name)).rejects.toThrow(/approve/);
});
it("protects an existing transcript before requesting draft text", async () => {
  const provider = createScriptedProvider();
  await expect(draft({ root: await temporary(), provider, model: models[1]!, plan })).rejects.toThrow(/exists/);
  expect(provider.log).toHaveLength(0);
});
