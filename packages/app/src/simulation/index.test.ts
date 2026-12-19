import { describe, expect, it } from "vitest";

import { createInitialEmotions } from ".";
import { character } from "../storage/fixtures";

describe("the simulation's surface", () => {
  it("gives the screens a character's starting emotions", () => {
    expect(createInitialEmotions(character().personality)).toMatchObject({ mood: "Calm" });
  });
});
