import { expect, it } from "vitest";

import { character, message, persona, story } from "../storage/fixtures";
import { buildMessageBrief } from "./message-brief";

function brief(messages = [message({ author: "user", text: "Who sails it?", thoughts: undefined })]) {
  const { facts } = buildMessageBrief({
    story: story({ scenario: "A storm is coming." }),
    character: character({ description: "Keeps the lighthouse." }),
    persona: persona({ description: "Sails the coast." }),
    personaName: "Sailor",
    characterName: "Keeper",
    messages,
  });
  return facts.map(({ text }) => text ?? "").join("\n---\n");
}

it("has who is there, the scene and what was said, by name", () => {
  const text = brief();

  for (const part of ["Sails the coast.", "Keeps the lighthouse.", "A storm is coming.", "Sailor: Who sails it?"]) {
    expect(text).toContain(part);
  }
});

it("never has what the character thought, which the player did not hear", () => {
  const said = message({ author: "character", text: "Nobody." });
  const thoughts = { ...said.thoughts!, feeling: "Afraid of the sail." };

  expect(brief([{ ...said, thoughts }])).not.toContain("Afraid of the sail.");
});

it("has only the latest messages, and the end of a very long one", () => {
  const many = Array.from({ length: 40 }, (_, index) =>
    message({ author: "user", text: `line ${index}.`, thoughts: undefined }),
  );
  many.push(message({ author: "user", text: `START${"x".repeat(5000)}END`, thoughts: undefined }));

  const text = brief(many);

  expect(text).not.toContain("line 10.");
  expect(text).toContain("line 39.");
  expect(text).not.toContain("START");
  expect(text).toContain("xEND");
});
