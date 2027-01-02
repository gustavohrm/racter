import { describe, expect, it } from "vitest";

import type { Direction, Message } from "../stories/schema";
import { PIPELINE_VERSIONS } from "./engine";
import {
  STORY,
  STORY_ID,
  appraisal,
  collect,
  createPlayground,
  lastEvent,
  mara,
  turn,
  type Playground,
  type RecordedRequest,
} from "./fixtures";

const SAD = "When her brother comes up, she gets sad.";
const SLOW = "Slow down, no time skips.";
const LEAVE = "Have her leave now.";

const forAll: Direction = { id: "1", text: SLOW };
const forMara: Direction = { id: "2", text: SAD, characterId: "M" };
const once: Direction = { id: "3", text: LEAVE, isOnce: true };

async function play(playground: Playground, said: string | { text: string; answerFrom: string } = "Hello.") {
  const events = await collect(playground.engine.send(STORY, said));
  await playground.engine.whenIdle(STORY);
  return events;
}

const requestsNamed = ({ provider }: Playground, name: RecordedRequest["name"]) =>
  provider.requests.filter((request) => request.name === name);

/** The closing message of a step's latest request, which holds all that changes from one request to the next. */
const notesOf = (playground: Playground, name: RecordedRequest["name"]) =>
  requestsNamed(playground, name).at(-1)!.messages.at(-1)!.content;

const latestMessage = async ({ storage }: Playground): Promise<Message> => (await storage.messages.list(STORY)).at(-1)!;

const directionsOf = async ({ storage }: Playground) => (await storage.stories.get(STORY_ID))!.directions;

describe("the directions in force", () => {
  it("go to every step that decides or writes, last before what it is asked, and never to memory", async () => {
    const playground = await createPlayground({ story: { directions: [forAll] } });

    await play(playground);

    for (const step of ["recall", "appraisal", "check", "speak"] as const) {
      const titles = notesOf(playground, step).match(/^## .+$/gm)!;
      expect(notesOf(playground, step)).toContain(SLOW);
      expect(titles.slice(-2)).toEqual(["## Directions", "## Task"]);
    }
    const [reflection] = requestsNamed(playground, "reflection");
    expect(JSON.stringify(reflection)).not.toContain(SLOW);
  });

  it("go to the character they are for alone, and to Turn, which is told whose they are", async () => {
    const playground = await createPlayground({ others: [mara()], story: { directions: [forAll, forMara] } });

    await play(playground, { text: "Keeper?", answerFrom: "C" });
    expect(notesOf(playground, "speak")).not.toContain(SAD);
    expect(notesOf(playground, "speak")).toContain(SLOW);
    expect(notesOf(playground, "turn")).toContain(`- ${SLOW}\n- (for Mara alone) ${SAD}`);

    await play(playground, { text: "Mara?", answerFrom: "M" });
    expect(notesOf(playground, "speak")).toContain(SAD);
    expect(notesOf(playground, "speak")).toContain(SLOW);
  });

  it("change nothing about a story that has none", async () => {
    const [without, withNone] = await Promise.all([
      createPlayground(),
      createPlayground({ story: { directions: [] } }),
    ]);

    await Promise.all([play(without), play(withNone)]);

    expect(withNone.provider.requests).toEqual(without.provider.requests);
    expect(JSON.stringify(without.provider.requests)).not.toMatch(/directions/i);
    expect((await latestMessage(without)).thoughts).not.toHaveProperty("directions");
  });

  it("go into the evaluation's single request too", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS.baseline, story: { directions: [forAll] } });

    await play(playground);

    expect(notesOf(playground, "speak")).toContain(SLOW);
  });

  it("are not a contradiction to the critic", async () => {
    const playground = await createPlayground({ story: { directions: [forAll] } });

    await play(playground);

    expect(notesOf(playground, "check")).toContain("Following a direction is never a contradiction");
  });
});

describe("what a direction said before", () => {
  const changed: Direction = {
    id: "1",
    text: "She has moved on.",
    earlier: [
      { text: "She denies it.", until: 1 },
      { text: "She cries.", until: 2 },
      { text: SAD, until: 11 },
    ],
  };

  it("goes to the appraisal alone, the latest two, with how long ago each stopped", async () => {
    const playground = await createPlayground({ story: { directions: [changed] } });
    await playground.seed(["Hello.", "Who goes there?", "Me."]);

    await play(playground);

    const notes = notesOf(playground, "appraisal");
    expect(notes).toContain(
      `She has moved on.\n  before, until 4 messages ago: She cries.\n  before, until 3 messages ago: ${SAD}`,
    );
    expect(notes).not.toContain("She denies it.");
    for (const step of ["recall", "check", "speak"] as const) {
      expect(notesOf(playground, step)).toContain("She has moved on.");
      expect(notesOf(playground, step)).not.toContain(SAD);
    }
  });

  it("goes there for a direction that is over too, which nothing else is told of", async () => {
    const playground = await createPlayground({
      story: { directions: [{ id: "1", earlier: [{ text: SAD, until: 99 }] }] },
    });

    await play(playground);

    expect(notesOf(playground, "appraisal")).toContain(`ended, until the latest message: ${SAD}`);
    expect(notesOf(playground, "speak")).not.toContain("Directions");
    expect((await latestMessage(playground)).thoughts).not.toHaveProperty("directions");
  });
});

describe("the directions a reply followed", () => {
  it("are kept with its thoughts, by what they said, and one nobody gave is dropped", async () => {
    const playground = await createPlayground({ story: { directions: [forAll, { id: "2", text: SAD }] } });
    playground.provider.answer("appraisal", { ...appraisal(), directions: ["d2", "[d1]", "d2", "d9", "slow"] });

    await play(playground);

    expect((await latestMessage(playground)).thoughts?.directions).toEqual([SAD, SLOW]);
  });

  it("are none when it followed none", async () => {
    const playground = await createPlayground({ story: { directions: [forAll] } });
    playground.provider.answer("appraisal", { ...appraisal(), directions: [] });

    await play(playground);

    expect((await latestMessage(playground)).thoughts?.directions).toEqual([]);
  });

  it("are asked for in a story of several too", async () => {
    const playground = await createPlayground({ others: [mara()], story: { directions: [forAll] } });
    playground.provider.answer("appraisal", { ...appraisal(), others: [], directions: ["d1"] });

    await play(playground, { text: "Mara?", answerFrom: "M" });

    expect((await latestMessage(playground)).thoughts?.directions).toEqual([SLOW]);
  });
});

describe("a direction for the next reply only", () => {
  it("is used up by the reply it goes into", async () => {
    const playground = await createPlayground({ story: { directions: [forAll, once] } });

    await play(playground);
    expect(notesOf(playground, "speak")).toContain(LEAVE);
    expect(await directionsOf(playground)).toEqual([forAll]);
    expect((await latestMessage(playground)).usedDirections).toEqual([once]);

    await play(playground);
    expect(notesOf(playground, "speak")).not.toContain(LEAVE);
    expect(await latestMessage(playground)).not.toHaveProperty("usedDirections");
  });

  it("waits for the character it is for", async () => {
    const mine = { ...once, characterId: "M" };
    const playground = await createPlayground({ others: [mara()], story: { directions: [mine] } });

    await play(playground, { text: "Keeper?", answerFrom: "C" });
    expect(await directionsOf(playground)).toEqual([mine]);

    playground.provider.answer("turn", turn({ next: "Mara" }));
    await play(playground);
    expect(await directionsOf(playground)).toEqual([]);
  });

  it("goes into one message of a round, not all of them", async () => {
    const playground = await createPlayground({ others: [mara()], story: { directions: [once] } });
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }));

    await play(playground);

    expect(
      requestsNamed(playground, "speak").map((request) => request.messages.at(-1)!.content.includes(LEAVE)),
    ).toEqual([true, false]);
  });

  it("is still there when no reply came", async () => {
    const playground = await createPlayground({ story: { directions: [once] } });
    playground.provider.stream({ chunks: [], failureKind: "unavailable" });

    const events = await play(playground);

    expect(lastEvent(events).type).toBe("failed");
    expect(await directionsOf(playground)).toEqual([once]);
  });

  it("goes into the reply again when it is written again, whoever writes it", async () => {
    const mine = { ...once, id: "4", characterId: "C", text: "He whistles." };
    const playground = await createPlayground({ others: [mara()], story: { directions: [once, mine] } });
    await play(playground, { text: "Keeper?", answerFrom: "C" });

    await collect(playground.engine.regenerate(STORY, undefined, { answerFrom: "M" }));
    expect(notesOf(playground, "speak")).toContain(LEAVE);
    expect(notesOf(playground, "speak")).not.toContain("He whistles.");

    await collect(playground.engine.regenerate(STORY, undefined, { answerFrom: "C" }));
    expect(notesOf(playground, "speak")).toContain("He whistles.");
    expect((await latestMessage(playground)).usedDirections).toEqual([once, mine]);
    expect(await directionsOf(playground)).toEqual([]);
  });

  it("can be given for a reply to be written again", async () => {
    const playground = await createPlayground();
    await play(playground);

    await playground.engine.updateStory(STORY, () => ({ directions: [once] }));
    await collect(playground.engine.regenerate(STORY));

    expect(notesOf(playground, "speak")).toContain(LEAVE);
    expect(await directionsOf(playground)).toEqual([]);
  });
});
