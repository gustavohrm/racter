import { describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ScriptedStreamReply } from "../ai/scripted";
import { TEST_MODEL } from "../simulation/fixtures";
import { unwrapDraft, writeDraft } from "./write-draft";

describe("what a model puts around a text", () => {
  it.each([
    ['"The lamp is out."', "The lamp is out."],
    ["“The lamp is out.”", "The lamp is out."],
    ["```\nThe lamp is out.\n```", "The lamp is out."],
    ["```markdown\nThe lamp is out.```", "The lamp is out."],
    ["\n The lamp is out. ", "The lamp is out."],
  ])("takes it off %j", (text, bare) => {
    expect(unwrapDraft(text)).toBe(bare);
  });

  it.each(['"Go," she said. "Now."', "*closes the door*", '"', "", "The `lamp` is out."])("leaves %j alone", (text) => {
    expect(unwrapDraft(text)).toBe(text);
  });
});

async function write(reply: ScriptedStreamReply, max = 100) {
  const seen: string[] = [];
  const result = await writeDraft({
    provider: createScriptedProvider({ streamReplies: [reply] }),
    model: TEST_MODEL,
    request: { kind: "scenario", facts: [], notes: "" },
    max,
    signal: new AbortController().signal,
    onText: (text) => seen.push(text),
  });
  return { ...result, seen };
}

describe("writing a draft", () => {
  it("hands over the text as it arrives, and the whole of it at the end", async () => {
    expect(await write({ chunks: [" The lamp", " is out. "] })).toEqual({
      text: "The lamp is out.",
      isFiltered: false,
      seen: ["The lamp", "The lamp is out. "],
    });
  });

  it("stops at the most the field takes, and never shows more", async () => {
    const { text, seen } = await write({ chunks: ["12345", "67890", "never read"] }, 7);

    expect(text).toBe("1234567");
    expect(seen).toEqual(["12345", "1234567"]);
  });

  it("says when the provider's filter ended it", async () => {
    expect(await write({ chunks: ["The lamp"], finishReason: "content-filter" })).toMatchObject({
      text: "The lamp",
      isFiltered: true,
    });
  });
});
