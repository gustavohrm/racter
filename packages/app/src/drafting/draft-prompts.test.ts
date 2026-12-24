import { expect, it } from "vitest";

import { buildDraftPrompt, SHORTER } from "./draft-prompts";

const FACTS = [
  { label: "Name", text: "Keeper" },
  { label: "Scenario", text: "  " },
  { label: "Description", text: undefined },
];

it("sends the author's notes with what is known, and nothing for what is empty", () => {
  const { messages } = buildDraftPrompt({ kind: "scenario", facts: FACTS, notes: " storm, late " });

  expect(messages).toEqual([
    { role: "user", content: expect.stringMatching(/^Name:\nKeeper\n\nThe author's notes:\nstorm, late\n\n/) },
  ]);
});

it("asks for the text itself when there are no notes", () => {
  const { messages } = buildDraftPrompt({ kind: "scenario", facts: FACTS, notes: "\n" });

  expect(messages).toEqual([
    { role: "user", content: "Name:\nKeeper\n\nWrite the text, in the language of what is above." },
  ]);
});

it("asks for a change to the last draft, still from the first notes", () => {
  const previous = { text: "A long storm.", change: SHORTER };
  const { messages } = buildDraftPrompt({ kind: "scenario", facts: [], notes: "storm", previous });

  expect(messages.map(({ role }) => role)).toEqual(["user", "assistant", "user"]);
  expect(messages[0]!.content).toContain("storm");
  expect(messages[1]!.content).toBe("A long storm.");
  expect(messages[2]!.content).toContain(SHORTER);
});

it("asks for a different take when no change is named", () => {
  const { messages } = buildDraftPrompt({
    kind: "scenario",
    facts: [],
    notes: "storm",
    previous: { text: "A storm.", change: " " },
  });

  expect(messages[2]!.content).toMatch(/different take/);
});

it("never asks for a kind of content or against one, as docs/specs/content.md says of every prompt", () => {
  for (const kind of [
    "character",
    "persona",
    "scenario",
    "opening",
    "relations",
    "side",
    "example",
    "personality",
    "message",
  ] as const) {
    expect(buildDraftPrompt({ kind, facts: [], notes: "" }).instructions).not.toMatch(
      /explicit|nsfw|appropriate|safe for|refuse|adult|violen|sexual/i,
    );
  }
});
