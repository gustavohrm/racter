import { describe, expect, it } from "vitest";

import { character } from "../storage/fixtures";
import { RELATIONSHIP_LEVELS, USER, type Relationship } from "../stories/schema";
import { STARTING_VALUES } from "./constants";
import {
  HIGHEST_STEP,
  LOWEST_STEP,
  RELATIONSHIP_STEP_NAMES,
  applyEmotionProposal,
  createInitialEmotions,
  feelingsToward,
  nameRelationshipStep,
  type Emotions,
  type EmotionRules,
} from "./emotions";

const BOUNDED: EmotionRules = {
  maxChange: STARTING_VALUES.maxRelationshipChange,
  driftAfterQuietReplies: STARTING_VALUES.driftAfterQuietReplies,
  driftFromEndAfterQuietReplies: STARTING_VALUES.driftFromEndAfterQuietReplies,
  isBounded: true,
};
const REST = { trust: 0, affection: 0, tension: 0 };
const NO_CHANGE = { trust: 0, affection: 0, tension: 0 };

function feelings(person: string, levels: Relationship, quiet = 0) {
  return { person, levels, quietReplies: { trust: quiet, affection: quiet, tension: quiet }, pushes: REST };
}

function emotions(levels: Relationship, quiet = 0): Emotions {
  return { mood: "Calm", relationships: [feelings(USER, levels, quiet)] };
}

function toward(state: Emotions, person: string = USER) {
  return feelingsToward(state, person, REST);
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
      relationships: [feelings(USER, personality.temperament.relationship)],
    });
  });

  it("moves a level at most one step in a reply, however large the proposed change", () => {
    const next = applyEmotionProposal(
      emotions(REST),
      { person: USER, change: { trust: 3, affection: -2, tension: 1 }, mood: "Shaken" },
      REST,
      BOUNDED,
    );
    expect(toward(next).levels).toEqual({ trust: 1, affection: -1, tension: 1 });
    expect(next.mood).toBe("Shaken");
  });

  /** The trust after each of `changes`, one a reply, starting from `from`. */
  function playTrust(from: number, changes: readonly number[], rest: Relationship = REST): number[] {
    let state = emotions({ trust: from, affection: 0, tension: 0 });
    return changes.map((trust) => {
      state = applyEmotionProposal(state, { person: USER, change: { ...NO_CHANGE, trust }, mood: "" }, rest, BOUNDED);
      return toward(state).levels.trust;
    });
  }

  it.each([
    { name: "up", changes: [1, 1, 1, 1, 1, 1], levels: [1, 1, 2, 2, 2, 3] },
    { name: "down", changes: [-1, -1, -1, -1, -1, -1], levels: [-1, -1, -2, -2, -2, -3] },
  ])("takes one more reply for each step $name away from the middle", ({ changes, levels }) => {
    expect(playTrust(0, changes)).toEqual(levels);
  });

  it.each([
    { from: 3, changes: [-1, -1, -1], levels: [2, 1, 0] },
    { from: -3, changes: [1, 1, 1], levels: [-2, -1, 0] },
  ])("takes one reply for each step back toward the middle from $from", ({ from, changes, levels }) => {
    expect(playTrust(from, changes)).toEqual(levels);
  });

  it("keeps what pushed a level through a reply that does not, and loses it to one that pushes back", () => {
    expect(playTrust(1, [1, 0, 1])).toEqual([1, 1, 2]);
    expect(playTrust(2, [1, 1, -1, 1, 1])).toEqual([2, 2, 1, 1, 2]);
  });

  it("starts over what pushed a level once the level drifts", () => {
    const quiet = Array.from({ length: STARTING_VALUES.driftAfterQuietReplies }, () => 0);
    expect(playTrust(2, [1, 1, ...quiet, 1, 1]).slice(-3)).toEqual([1, 1, 2]);
  });

  it("keeps what pushed a level that rests where it is, however many quiet replies go by", () => {
    const quiet = Array.from({ length: 2 * STARTING_VALUES.driftAfterQuietReplies }, () => 0);
    expect(playTrust(1, [1, ...quiet, 1], { ...REST, trust: 1 }).slice(-2)).toEqual([1, 2]);
  });

  it("does not store up pushes past the end of the scale", () => {
    expect(playTrust(3, [1, 1, 1, -1, 1, 1, 1])).toEqual([3, 3, 3, 2, 2, 2, 3]);
  });

  it("keeps every level on the scale", () => {
    const next = applyEmotionProposal(
      emotions({ trust: 3, affection: -3, tension: 0 }),
      { person: USER, change: { trust: 1, affection: -1, tension: 0 }, mood: "" },
      REST,
      BOUNDED,
    );
    expect(toward(next).levels).toMatchObject({ trust: 3, affection: -3 });
  });

  it("rests at temperament toward someone it holds nothing about yet", () => {
    const temperament = { trust: 1, affection: 0, tension: -1 };
    expect(feelingsToward(emotions(REST), "B", temperament)).toEqual(feelings("B", temperament));
  });

  it("moves what it feels toward one person, and leaves the others as they were", () => {
    const first = applyEmotionProposal(
      emotions(REST, 2),
      { person: "B", change: { trust: -1, affection: 0, tension: 1 }, mood: "" },
      REST,
      BOUNDED,
    );
    expect(first.relationships).toEqual([
      feelings(USER, REST, 2),
      {
        person: "B",
        levels: { trust: -1, affection: 0, tension: 1 },
        quietReplies: { trust: 0, affection: 1, tension: 0 },
        pushes: REST,
      },
    ]);

    const second = applyEmotionProposal(
      first,
      { person: "B", change: { trust: 1, affection: 0, tension: 0 }, mood: "" },
      REST,
      BOUNDED,
    );
    expect(second.relationships.map(({ person, levels }) => [person, levels.trust])).toEqual([
      [USER, 0],
      ["B", 0],
    ]);
  });

  it("keeps the mood when the proposal gives none", () => {
    expect(
      applyEmotionProposal(emotions(REST), { person: USER, change: NO_CHANGE, mood: "  " }, REST, BOUNDED).mood,
    ).toBe("Calm");
  });

  it("drifts a quiet level one step toward temperament after six quiet replies, and not before", () => {
    const quiet = Array.from({ length: 12 }, () => 0);
    expect(playTrust(2, quiet)).toEqual([2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 0]);
  });

  it.each([
    { from: 3, levels: [3, 2, 2, 2, 2, 2, 2, 1] },
    { from: -3, levels: [-3, -2, -2, -2, -2, -2, -2, -1] },
  ])("leaves the end at $from after two quiet replies", ({ from, levels }) => {
    const quiet = levels.map(() => 0);
    expect(playTrust(from, quiet)).toEqual(levels);
  });

  it("stays at an end that is the character's own temperament", () => {
    const quiet = Array.from({ length: 12 }, () => 0);
    expect(playTrust(3, quiet, { ...REST, trust: 3 })).toEqual(quiet.map(() => 3));
  });

  it("restarts the count of quiet replies when a level changes", () => {
    let state = emotions(REST, 5);
    state = applyEmotionProposal(
      state,
      { person: USER, change: { trust: 1, affection: 0, tension: 0 }, mood: "" },
      REST,
      BOUNDED,
    );
    expect(toward(state).quietReplies.trust).toBe(0);
    expect(toward(state).quietReplies.affection).toBe(0);
    expect(toward(state).levels.affection).toBe(0);
  });

  it("applies the whole change within the scale, and never drifts, when emotions are not bounded", () => {
    const rules = { ...BOUNDED, isBounded: false };
    const changed = applyEmotionProposal(
      emotions(REST),
      { person: USER, change: { trust: 3, affection: -5, tension: 0 }, mood: "" },
      REST,
      rules,
    );
    expect(toward(changed).levels).toEqual({ trust: 3, affection: -3, tension: 0 });
    const nearTheEnd = emotions({ trust: 2, affection: 0, tension: 0 });
    const pushed = { person: USER, change: { trust: 1, affection: 0, tension: 0 }, mood: "" };
    expect(toward(applyEmotionProposal(nearTheEnd, pushed, REST, rules)).levels.trust).toBe(3);
    let quiet = changed;
    for (let reply = 0; reply < 10; reply++) {
      quiet = applyEmotionProposal(quiet, { person: USER, change: NO_CHANGE, mood: "" }, REST, rules);
    }
    expect(toward(quiet).levels).toEqual(toward(changed).levels);
  });

  it("counts no quiet reply for somebody the reply had nothing to do with", () => {
    const quiet = emotions({ trust: 2, affection: 0, tension: 0 }, STARTING_VALUES.driftAfterQuietReplies - 1);
    const proposal = { person: USER, change: { trust: 0, affection: 1, tension: 0 }, mood: "" };

    const after = applyEmotionProposal(quiet, proposal, REST, { ...BOUNDED, canDrift: false });

    expect(toward(after).levels).toEqual({ trust: 2, affection: 1, tension: 0 });
    expect(toward(after).quietReplies.trust).toBe(STARTING_VALUES.driftAfterQuietReplies - 1);
  });

  it("does not recover while a grudge is open, and counts no quiet reply toward it", () => {
    const rest = { trust: 1, affection: 1, tension: -1 };
    let state = emotions({ trust: -2, affection: 0, tension: 2 });
    for (let reply = 0; reply < 20; reply++) {
      state = applyEmotionProposal(state, { person: USER, change: NO_CHANGE, mood: "" }, rest, {
        ...BOUNDED,
        isHeld: true,
      });
    }
    expect(toward(state)).toEqual(feelings(USER, { trust: -2, affection: 0, tension: 2 }));
  });

  it("still cools while a grudge is open, and still moves for a reason", () => {
    const held = { ...BOUNDED, isHeld: true };
    const rest = { trust: -1, affection: 0, tension: 1 };
    let state = emotions({ trust: 0, affection: 1, tension: 0 }, STARTING_VALUES.driftAfterQuietReplies - 1);

    state = applyEmotionProposal(state, { person: USER, change: NO_CHANGE, mood: "" }, rest, held);
    expect(toward(state).levels).toEqual({ trust: -1, affection: 0, tension: 1 });

    const change = { trust: 1, affection: 1, tension: -1 };
    state = applyEmotionProposal(state, { person: USER, change, mood: "" }, rest, held);
    expect(toward(state).levels).toEqual({ trust: 0, affection: 1, tension: 0 });
  });
});
