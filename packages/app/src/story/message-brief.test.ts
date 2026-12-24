import { expect, it } from "vitest";

import { character, message, persona, story } from "../storage/fixtures";
import { createPeople } from "../stories/people";
import { buildMessageBrief } from "./message-brief";

const KEEPER = character({ description: "Keeps the lighthouse." });

function brief(messages = [message({ author: "user", text: "Who sails it?", thoughts: undefined })], cast = [KEEPER]) {
  const sailor = persona({ description: "Sails the coast." });
  const { facts } = buildMessageBrief({
    story: story({ scenario: "A storm is coming.", sideCharacters: "Tom, the barman." }),
    cast,
    persona: sailor,
    personOf: createPeople(sailor, new Map(cast.map((one) => [one.id, one]))),
    messages,
  });
  return facts.map(({ text }) => text ?? "").join("\n---\n");
}

it("has who is there, the scene and what was said, by name", () => {
  const text = brief();

  for (const part of [
    "Sails the coast.",
    "Keeps the lighthouse.",
    "A storm is coming.",
    "Tom, the barman.",
    "Sailor: Who sails it?",
  ]) {
    expect(text).toContain(part);
  }
});

it("has everybody who is there, and who said what", () => {
  const mara = character({ id: "M", name: "Mara", description: "Came back for the funeral." });
  const text = brief([message({ author: "M", text: "Is that the tide?", thoughts: undefined })], [KEEPER, mara]);

  for (const part of ["Keeps the lighthouse.", "Came back for the funeral.", "Mara: Is that the tide?"]) {
    expect(text).toContain(part);
  }
});

it("never has what the character thought, which the player did not hear", () => {
  const said = message({ author: "C", text: "Nobody." });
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
