import { join } from "node:path";

import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import plan from "../plans/harbour.json";
import { loadTranscript } from "./data.ts";
import { draft } from "./draft.ts";
import { readJson } from "./files.ts";
import { messages, models, temporary } from "./fixtures.ts";

it("allows retry after a failed model request", async () => {
  const root = await temporary();
  const provider = createScriptedProvider();
  const options = { root, provider, model: models[0]!, plan: { ...plan, name: "retry" } };
  await expect(draft(options)).rejects.toMatchObject({ kind: "invalid-output" });
  await expect(draft(options)).rejects.toMatchObject({ kind: "invalid-output" });
});

it("drafts consecutive chunks, carries continuity and leaves approval and probes to the reader", async () => {
  const root = await temporary();
  const prompts: string[] = [];
  const items = plan.items.filter((item) => item.point <= 300);
  const provider = createScriptedProvider({
    objects: Array.from({ length: 15 }, (_, i) => ({
      summary: "Through chunk " + (i + 1),
      messages: Array.from({ length: 5 }, () => messages).flat(),
      items: items.filter((item) => item.point > i * 20 && item.point <= (i + 1) * 20),
    })),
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
