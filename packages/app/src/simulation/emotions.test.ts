import { describe, expect, it } from "vitest";

import { character } from "../storage/fixtures";
import { RELATIONSHIP_LEVELS } from "../stories/schema";
import { STARTING_VALUES } from "./constants";
import {
  HIGHEST_STEP,
  LOWEST_STEP,
  RELATIONSHIP_STEP_NAMES,
  applyEmotionProposal,
  createInitialEmotions,
  nameRelationshipStep,
  type Emotions,
  type EmotionRules,
} from "./emotions";

const BOUNDED: EmotionRules = {
  maxChange: STARTING_VALUES.maxRelationshipChange,
  driftAfterQuietReplies: STARTING_VALUES.driftAfterQuietReplies,
  isBounded: true,
};
const REST = { trust: 0, affection: 0, tension: 0 };
const NO_CHANGE = { trust: 0, affection: 0, tension: 0 };

function emotions(relationship: Emotions["relationship"], quiet = 0): Emotions {
  return { mood: "Calm", relationship, quietReplies: { trust: quiet, affection: quiet, tension: quiet } };
}

describe("emotions", () => {
  it("names seven steps for every level, from the lowest to the highest", () => {
    for (const level of RELATIONSHIP_LEVELS) {
      expect(RELATIONSHIP_STEP_NAMES[level]).toHaveLength(HIGHEST_STEP - LOWEST_STEP + 1);
    }
    expect(nameRelationshipStep("trust", LOWEST_STEP)).toBe("deep distrust");
    expect(nameRelationshipStep("tension", HIGHEST_STEP)).toBe("on the edge of conflict");
  });

  it("starts a story at the character's temperament", () => {
    const personality = character().personality;
    expect(createInitialEmotions(personality)).toEqual({
      mood: personality.temperament.mood,
      relationship: personality.temperament.relationship,
      quietReplies: { trust: 0, affection: 0, tension: 0 },
    });
  });

  it("moves a level at most one step in a reply, however large the proposed change", () => {
    const next = applyEmotionProposal(
      emotions(REST),
      { change: { trust: 3, affection: -2, tension: 1 }, mood: "Shaken" },
      REST,
      BOUNDED,
    );
    expect(next.relationship).toEqual({ trust: 1, affection: -1, tension: 1 });
    expect(next.mood).toBe("Shaken");
  });

  it("keeps every level on the scale", () => {
    const next = applyEmotionProposal(
      emotions({ trust: 3, affection: -3, tension: 0 }),
      { change: { trust: 1, affection: -1, tension: 0 }, mood: "" },
      REST,
      BOUNDED,
    );
    expect(next.relationship).toMatchObject({ trust: 3, affection: -3 });
  });

  it("keeps the mood when the proposal gives none", () => {
    expect(applyEmotionProposal(emotions(REST), { change: NO_CHANGE, mood: "  " }, REST, BOUNDED).mood).toBe("Calm");
  });

  it("drifts a quiet level one step toward temperament after six quiet replies, and not before", () => {
    let state = emotions({ trust: 3, affection: 0, tension: 0 });
    const history: number[] = [];
    for (let reply = 0; reply < 12; reply++) {
      state = applyEmotionProposal(state, { change: NO_CHANGE, mood: "" }, REST, BOUNDED);
      history.push(state.relationship.trust);
    }
    expect(history).toEqual([3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 1]);
  });

  it("restarts the count of quiet replies when a level changes", () => {
    let state = emotions(REST, 5);
    state = applyEmotionProposal(state, { change: { trust: 1, affection: 0, tension: 0 }, mood: "" }, REST, BOUNDED);
    expect(state.quietReplies.trust).toBe(0);
    expect(state.quietReplies.affection).toBe(0);
    expect(state.relationship.affection).toBe(0);
  });

  it("applies the whole change within the scale, and never drifts, when emotions are not bounded", () => {
    const rules = { ...BOUNDED, isBounded: false };
    const changed = applyEmotionProposal(
      emotions(REST),
      { change: { trust: 3, affection: -5, tension: 0 }, mood: "" },
      REST,
      rules,
    );
    expect(changed.relationship).toEqual({ trust: 3, affection: -3, tension: 0 });
    let quiet = changed;
    for (let reply = 0; reply < 10; reply++) {
      quiet = applyEmotionProposal(quiet, { change: NO_CHANGE, mood: "" }, REST, rules);
    }
    expect(quiet.relationship).toEqual(changed.relationship);
  });
});
