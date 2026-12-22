import { describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ObjectRequest } from "../ai/types";
import { TEST_MODEL } from "../simulation/fixtures";
import { createCharacterTask, createPersonaTask } from "./sketch-task";
import type { CharacterPart } from "./sketch-task";

const EMPTY: Record<CharacterPart, string> = {
  name: "",
  description: "",
  scenario: "",
  openingMessage: "",
  exampleDialogue: "",
};
const LABELS: Record<CharacterPart, string> = {
  name: "Name",
  description: "Description",
  scenario: "Scenario",
  openingMessage: "Opening message",
  exampleDialogue: "Example dialogue",
};

function setup(answer: unknown) {
  const requests: Pick<ObjectRequest<unknown>, "messages" | "instructions">[] = [];
  const scripted = createScriptedProvider({ models: [TEST_MODEL], objectReplies: [answer] });
  const provider: typeof scripted = {
    ...scripted,
    generateObject(request) {
      requests.push(request);
      return scripted.generateObject(request);
    },
  };
  return { requests, tools: { provider, model: TEST_MODEL, signal: new AbortController().signal } };
}

describe("writing a character from an idea", () => {
  it("asks only for what is still empty, and gives the rest to write around", async () => {
    const { requests, tools } = setup({ description: " Runs a shop. ", scenario: "", openingMessage: "Hi." });
    const task = createCharacterTask({
      written: { ...EMPTY, name: "Oriel", exampleDialogue: "You: Roses?" },
      labels: LABELS,
    });

    const { texts } = await task.write({ notes: "a smuggler" }, tools, () => {});

    expect(task.parts.map(({ label }) => label)).toEqual(["Description", "Scenario", "Opening message"]);
    expect(texts).toEqual({ description: "Runs a shop.", scenario: "", openingMessage: "Hi." });
    expect(requests[0]!.messages[0]!.content).toContain("a smuggler");
    expect(requests[0]!.messages[0]!.content).toContain("Oriel");
    expect(requests[0]!.instructions).not.toContain("exampleDialogue:");
  });

  it("leaves a part empty where the model only marked its place", async () => {
    const { tools } = setup({ name: "Oriel", description: "Runs a shop.", scenario: "...", exampleDialogue: " — " });
    const task = createCharacterTask({ written: { ...EMPTY, openingMessage: "Hi." }, labels: LABELS });

    const { texts } = await task.write({ notes: "a smuggler" }, tools, () => {});

    expect(texts).toEqual({ name: "Oriel", description: "Runs a shop.", scenario: "", exampleDialogue: "" });
  });

  it("sends the version in view back with the change", async () => {
    const { requests, tools } = setup({ name: "Oriel", description: "Runs a shop." });
    const task = createPersonaTask({
      written: { name: "", description: "" },
      labels: { name: "Name", description: "Description" },
    });

    await task.write(
      { notes: "a smuggler", previous: { texts: { name: "Bo", description: "Sells fish." }, change: "Older" } },
      tools,
      () => {},
    );

    expect(requests[0]!.messages.map(({ role }) => role)).toEqual(["user", "assistant", "user"]);
    expect(requests[0]!.messages[1]!.content).toContain("Sells fish.");
    expect(requests[0]!.messages[2]!.content).toContain("Older");
  });
});
