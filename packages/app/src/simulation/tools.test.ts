import { describe, expect, it } from "vitest";

import { createFakeEmbedder } from "../memory/fake";
import { character, message, persona, story } from "../storage/fixtures";
import { USER, type Message } from "../stories/schema";
import { MAX_TOOL_OUTPUT_CHARACTERS, MAX_TOOL_RESULTS } from "./constants";
import { NOTHING_FOUND } from "./prompts";
import { createAppraisalTools } from "./tools";

function messages(texts: readonly string[]): Message[] {
  return texts.map((text, index) =>
    message({
      id: String(index).padStart(4, "0"),
      author: index % 2 ? "C" : USER,
      text,
      thoughts: undefined,
    }),
  );
}

function tools(story_: readonly Message[]) {
  const list = createAppraisalTools({
    cast: { character: character(), persona: persona(), story: story(), others: [] },
    messages: story_,
    episodes: [],
    embedder: createFakeEmbedder(),
  });
  return Object.fromEntries(list.map((tool) => [tool.name, tool])) as Record<
    string,
    { execute(input: unknown, signal: AbortSignal | undefined): Promise<string> }
  >;
}

describe("the Appraise tools", () => {
  it("find earlier messages by a word, numbered as the story counts them", async () => {
    const found = await tools(messages(["Hello.", "Orsolya sold the map.", "Who?"])).search_messages!.execute(
      { words: "Orsolya" },
      undefined,
    );
    expect(found).toBe("#2 Keeper: Orsolya sold the map.");
  });

  it("say so when nothing matches", async () => {
    const found = await tools(messages(["Hello."])).search_messages!.execute({ words: "lantern" }, undefined);
    expect(found).toBe(NOTHING_FOUND);
  });

  it("read at most a few messages of a stretch", async () => {
    const story_ = messages(Array.from({ length: 30 }, (_, index) => `Message ${index + 1}.`));
    const read = await tools(story_).read_messages!.execute({ from: 1, to: 30 }, undefined);
    expect(read.split("\n")).toHaveLength(MAX_TOOL_RESULTS);
  });

  it("keep their answer within a bound, however long the messages", async () => {
    const story_ = messages(Array.from({ length: 30 }, () => `storm ${"x".repeat(5000)}`));
    const found = await tools(story_).search_messages!.execute({ words: "storm" }, undefined);
    expect(found.length).toBeLessThanOrEqual(MAX_TOOL_OUTPUT_CHARACTERS);
  });
});
