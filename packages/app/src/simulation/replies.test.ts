import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { message, version } from "../storage/fixtures";
import { USER, type Message } from "../stories/schema";
import {
  findReflectedThrough,
  listExchange,
  listHeard,
  listOwnVersions,
  listReplies,
  listSpeakers,
  listUnreflectedReplies,
} from "./replies";

function said(id: string, author: string, ...heardBy: string[]): Message {
  return message({ id, author, heardBy });
}

function reflected(characterId: string, afterMessageId: string): MemoryVersion {
  return version({
    id: `${characterId}-${afterMessageId}`,
    characterId,
    entryId: "emotions",
    afterMessageId,
    entry: { kind: "emotions", mood: "Calm", relationships: [] },
  });
}

const ids = (messages: readonly Message[]) => messages.map(({ id }) => id);

/** C opens, the user speaks to both, C answers, D answers C, C whispers to the user, and D speaks again. */
const STORY = [
  said("1", "C", "D"),
  said("2", USER, "C", "D"),
  said("3", "C", "D"),
  said("4", "D", "C"),
  said("5", "C"),
  said("6", "D", "C"),
];

describe("a character's replies", () => {
  it("are their messages after somebody else's, so the opening they wrote is none", () => {
    expect(ids(listReplies(STORY, "C"))).toEqual(["3", "5"]);
    expect(ids(listReplies(STORY, "D"))).toEqual(["4", "6"]);
  });

  it("include an answer to another character's opening", () => {
    expect(ids(listReplies([said("1", "C", "D"), said("2", "D", "C")], "D"))).toEqual(["2"]);
  });

  it("start only once they have heard somebody", () => {
    expect(ids(listReplies([said("1", USER, "C"), said("2", "D", "C"), said("3", "D", "C")], "D"))).toEqual([]);
  });

  it("are each reflected in their own memory", () => {
    const versions = [reflected("C", "3"), reflected("D", "6")];

    expect(ids(listUnreflectedReplies(STORY, versions, "C"))).toEqual(["5"]);
    expect(ids(listUnreflectedReplies(STORY, versions, "D"))).toEqual([]);
  });
});

describe("what a character knows", () => {
  it("is what they heard or said", () => {
    expect(ids(listHeard(STORY, "D"))).toEqual(["1", "2", "3", "4", "6"]);
  });

  it("is their own memory and the scene", () => {
    const scene = version({ id: "s", entryId: "scene" });
    delete scene.characterId;

    expect(listOwnVersions([reflected("C", "3"), reflected("D", "4"), scene], "D").map(({ id }) => id)).toEqual([
      "D-4",
      "s",
    ]);
  });
});

describe("an exchange", () => {
  it("runs from a character's reply before it, over everything they heard since", () => {
    expect(ids(listExchange(listHeard(STORY, "D"), "D", undefined))).toEqual(["6"]);
    expect(ids(listExchange(listHeard(STORY, "C").slice(0, 4), "C", undefined))).toEqual(["4"]);
  });

  it("starts with the story for a first reply, the opening included", () => {
    expect(ids(listExchange(STORY.slice(0, 3), "C", undefined))).toEqual(["1", "2", "3"]);
  });

  it("leaves out what they reflected on while they were quiet", () => {
    const heard = [said("1", USER, "D"), said("2", "D"), said("3", USER, "D"), said("4", USER, "D"), said("5", "D")];

    expect(ids(listExchange(heard, "D", "3"))).toEqual(["4", "5"]);
    expect(ids(listExchange(heard, "D", "1"))).toEqual(["3", "4", "5"]);
  });
});

it("lists who spoke, without the user", () => {
  expect(listSpeakers(STORY)).toEqual(["C", "D"]);
});

it("reads how far memory reaches from the latest reflection, never from a correction", () => {
  const corrected = { ...reflected("C", "5"), source: "user" as const };

  expect(findReflectedThrough([reflected("C", "3"), reflected("C", "1"), corrected])).toBe("3");
});
