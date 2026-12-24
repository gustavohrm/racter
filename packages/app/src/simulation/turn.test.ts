import { describe, expect, it } from "vitest";

import { character, message, persona, scene, story, version } from "../storage/fixtures";
import { USER, type Message } from "../stories/schema";
import { STARTING_VALUES } from "./constants";
import { TEST_MODEL, createStepProvider, turn } from "./fixtures";
import { castOf, type StoryCast } from "./people";
import { findLatestScene, guessSpeaker, presumeListeners, roundLimit, runTurn, type TurnInput } from "./turn";

const played = story({ cast: [{ characterId: "C" }, { characterId: "M" }, { characterId: "J" }] });

function castNamed(names: Record<string, string>): StoryCast {
  const characters = new Map(Object.entries(names).map(([id, name]) => [id, character({ id, name })]));
  return castOf({ story: played, persona: persona(), characters }, "C");
}

const cast = castNamed({ C: "Keeper", M: "Mara", J: "Jo" });
const everyone = ["C", "M", "J"];

let count = 0;
const said = (author: string, text = "…", heardBy = everyone.filter((id) => id !== author)): Message =>
  message({ id: `m${count++}`, author, text, heardBy });

describe("who hears a message until it is settled", () => {
  it("is everybody at first, and then whoever heard the one before, its author among them", () => {
    expect(presumeListeners(played, USER, undefined)).toEqual(everyone);
    expect(presumeListeners(played, USER, said("M", "Psst.", ["C"]))).toEqual(["C", "M"]);
    expect(presumeListeners(played, "C", said("M", "Psst.", ["C"]))).toEqual(["M"]);
  });

  it("is the one character left, whatever they missed", () => {
    const left = story({ cast: [{ characterId: "C" }, { characterId: "M", isSetAside: true }] });

    expect(presumeListeners(left, USER, said("M", "Psst.", []))).toEqual(["C"]);
  });
});

describe("who answers when the model could not say", () => {
  it.each([
    ["Jo", "Keeper, what did Jo say?", { C: "Keeper", M: "Mara", J: "Jo" }, "C"],
    ["a short name", "What do you say, jo?", { C: "Keeper", M: "Mara", J: "Jo" }, "J"],
    ["one word of a name", "And you, Voss?", { C: "Keeper", M: "Mara Voss", J: "Jo" }, "M"],
    ["no filler of a name", "The door is open.", { C: "Keeper", M: "The Duke", J: "Jo" }, "C"],
    ["no part of a word", "A marathon.", { C: "Keeper", M: "Mara", J: "Jo" }, "C"],
  ])("is whoever the message names first: %s", (_, text, names, expected) => {
    expect(guessSpeaker(castNamed(names), [said(USER, text)], everyone)).toBe(expected);
  });

  it("is then whom the user last spoke to, then who spoke last, then the first of the cast", () => {
    expect(guessSpeaker(cast, [said(USER), said("M"), said("J"), said(USER)], everyone)).toBe("M");
    expect(guessSpeaker(cast, [said("J"), said(USER)], everyone)).toBe("J");
    expect(guessSpeaker(cast, [said(USER)], everyone)).toBe("C");
  });

  it("is somebody who heard it, when anybody did", () => {
    expect(guessSpeaker(cast, [said(USER, "Keeper must not know.", ["J"])], everyone)).toBe("J");
    expect(guessSpeaker(cast, [said(USER, "Keeper!", [])], everyone)).toBe("C");
  });
});

describe("how long a round is", () => {
  it("is a few messages unless the story says otherwise", () => {
    const limits = ([undefined, "once", "few", "lot"] as const).map((talk) =>
      roundLimit(story(talk ? { talk } : {}), STARTING_VALUES),
    );

    expect(limits).toEqual([3, 1, 3, 6]);
  });
});

describe("the scene Turn reads", () => {
  const CALM = { kind: "emotions" as const, mood: "Calm", relationships: [] };
  const at = (place: string) => ({ kind: "scene" as const, place, present: [], time: "Dusk", situation: "Rain" });

  it("is the one written after the latest message, whoever's it is and whichever was stored last", () => {
    const versions = [
      scene({ id: "V1", characterId: "M", afterMessageId: "m3", entry: at("The pier") }),
      scene({ id: "V2", characterId: "C", afterMessageId: "m2", entry: at("The hall") }),
    ];

    expect(findLatestScene(versions)?.place).toBe("The pier");
    expect(findLatestScene([])).toBeUndefined();
  });

  it("counts a scene a later reflection left unchanged as that recent", () => {
    const versions = [
      scene({ id: "V1", characterId: "M", afterMessageId: "m2", entry: at("The pier") }),
      scene({ id: "V2", characterId: "C", afterMessageId: "m3", entry: at("The hall") }),
      version({ id: "V3", characterId: "M", afterMessageId: "m4", entryId: "emotions", entry: CALM }),
    ];

    expect(findLatestScene(versions)?.place).toBe("The pier");
  });

  it("is a character's as it stands now, not one replaced or deleted since", () => {
    const versions = [
      scene({ id: "V1", characterId: "M", afterMessageId: "m3", entry: at("The pier") }),
      scene({ id: "V2", characterId: "C", afterMessageId: "m2", entry: at("The hall") }),
      scene({ id: "V3", characterId: "M", afterMessageId: "m3", entry: at("The pier"), isDeleted: true }),
    ];

    expect(findLatestScene(versions)?.place).toBe("The hall");
  });
});

describe("asking who heard and who speaks", () => {
  const ask = async (answer: unknown, overrides: Partial<TurnInput> = {}) => {
    const provider = createStepProvider();
    provider.answer("turn", answer);
    const decision = await runTurn(provider, {
      cast,
      model: TEST_MODEL,
      messages: [said("M"), said(USER, "Keeper?")],
      scene: undefined,
      speakers: everyone,
      isFirst: true,
      values: STARTING_VALUES,
      signal: undefined,
      ...overrides,
    });
    return { decision, prompt: provider.requests[0]!.messages[0]!.content };
  };

  it("reads names however they are cased, and drops those that are nobody's", async () => {
    const { decision } = await ask(turn({ heard: ["keeper", " JO ", "A gull"], next: "jo", isCuttingIn: true }));

    expect(decision).toEqual({ heardBy: ["C", "J"], next: { characterId: "J", isCuttingIn: true } });
  });

  it.each(["Sailor", "A gull", ""])("takes %j as the user's turn", async (next) => {
    expect((await ask(turn({ next }))).decision.next).toBeUndefined();
  });

  it("never has the author hear themselves, or somebody speak who may not", async () => {
    const { decision } = await ask(turn({ heard: ["Mara", "Keeper"], next: "Mara" }), {
      messages: [said("M")],
      speakers: ["C", "J"],
      isFirst: false,
    });

    expect(decision).toEqual({ heardBy: ["C"], next: undefined });
  });

  it("offers the user's turn only once somebody has answered", async () => {
    expect((await ask(turn())).prompt).toContain('"next", who answers now, one of Keeper, Mara, or Jo.');
    expect((await ask(turn(), { isFirst: false })).prompt).toContain("one of Keeper, Mara, Jo, or Sailor.");
  });

  it("says whom the user was speaking to", async () => {
    const { prompt } = await ask(turn(), { messages: [said(USER), said("J"), said("M"), said(USER)] });

    expect(prompt).toContain("Sailor was last speaking to Jo, who answers unless");
  });

  it("reads the latest messages alone, long ones by their end, and says who missed one", async () => {
    const { prompt } = await ask(turn(), {
      values: { turnMessages: 2 },
      messages: [said(USER, "Long ago."), said("M", `${"a".repeat(3000)}The end.`, ["C"]), said(USER, "Keeper?")],
    });

    expect(prompt).not.toContain("Long ago.");
    expect(prompt).toContain("Mara (heard by Keeper): …");
    expect(prompt).toContain("The end.");
    expect(prompt.length).toBeLessThan(4000);
  });
});
