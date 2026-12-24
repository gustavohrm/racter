import { describe, expect, it } from "vitest";

import { buildPersonalityMessage, PERSONALITY_INSTRUCTIONS } from "./personality-prompt";

describe("the personality prompt", () => {
  it("sends the name and the description", () => {
    expect(buildPersonalityMessage({ name: "Keeper", description: "Keeps a lighthouse." })).toBe(
      "Name: Keeper\n\nDescription:\nKeeps a lighthouse.",
    );
  });

  it("adds the example dialogue only when there is some", () => {
    expect(buildPersonalityMessage({ name: "K", description: "D", exampleDialogue: "  " })).not.toContain("Example");
    expect(buildPersonalityMessage({ name: "K", description: "D", exampleDialogue: "Hi." })).toContain(
      "Example dialogue:\nHi.",
    );
  });

  it("asks for how they forgive, which grudges move by", () => {
    expect(PERSONALITY_INSTRUCTIONS).toMatch(/forgiveness \(.*never forgive\)/);
  });

  it("asks for the profile and gives no content direction", () => {
    expect(PERSONALITY_INSTRUCTIONS).toContain("answer with the profile and nothing else");
    expect(PERSONALITY_INSTRUCTIONS).not.toMatch(/content policy|appropriate|safe|refuse/i);
  });
});
