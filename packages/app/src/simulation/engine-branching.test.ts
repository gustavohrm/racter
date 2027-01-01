import { describe, expect, it } from "vitest";

import { version } from "../storage/fixtures";
import {
  DIRECTIONS_MAX,
  lastBranch,
  MESSAGE_MAX,
  type BranchRef,
  type Direction,
  type Message,
  type Story,
} from "../stories/schema";
import type { BranchPoint } from "./engine";
import { collect, createPlayground, jo, mara, reflection, STORY, STORY_ID, type Playground } from "./fixtures";

/*
 * Starting, opening, and deleting a branch, as docs/specs/branches.md#branches sets them. What a story with
 * branches plays and remembers is in engine-branches.test.ts.
 */

const textsOf = async ({ storage }: Playground, ref: BranchRef = STORY) =>
  (await storage.messages.list(ref)).map(({ text }) => text);

const episodesOf = async ({ engine }: Playground, ref: BranchRef) =>
  (await engine.readMemory(ref, "C")).episodes.map(({ entry }) => entry.text);

const castOf = async ({ storage }: Playground, ref: BranchRef) =>
  (await storage.branches.getStory(ref))!.cast.map(({ characterId, isSetAside }) =>
    isSetAside ? `${characterId}, aside` : characterId,
  );

const directionsOf = async ({ storage }: Playground, ref: BranchRef) =>
  (await storage.branches.getStory(ref))!.directions?.map(({ id }) => id);

const once = (id: string, overrides: Partial<Direction> = {}): Direction => ({
  id,
  text: `Note ${id}.`,
  isOnce: true,
  ...overrides,
});

const use = ({ storage }: Playground, message: Message, ...usedDirections: Direction[]) =>
  storage.messages.put({ ...message, usedDirections });

/** Mara joins after the message named, and the Keeper is there from the start. */
const joining = (afterId: string | null): Partial<Story> => ({
  cast: [
    { characterId: "C", joinedAfterId: null },
    { characterId: "M", joinedAfterId: afterId },
  ],
});

const putSettings = async ({ storage }: Playground, changes: Partial<Story>) =>
  storage.stories.put({ ...(await storage.stories.get(STORY_ID))!, ...changes });

async function createSeeded(others = [mara()]) {
  const playground = await createPlayground({ others });
  const messages = await playground.seed(["One.", "Reply one.", "Two.", "Reply two."]);
  return { playground, messages, ids: messages.map(({ id }) => id) };
}

describe("starting a branch", () => {
  it("shares what was said up to a message, and has the story open on it with nothing sent", async () => {
    const { playground, ids } = await createSeeded();
    const before = (await playground.storage.stories.get(STORY_ID))!;

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });
    await playground.engine.whenIdle(ref);

    expect(await textsOf(playground, ref)).toEqual(["One.", "Reply one."]);
    expect(await textsOf(playground)).toEqual(["One.", "Reply one.", "Two.", "Reply two."]);
    const after = (await playground.storage.stories.get(STORY_ID))!;
    expect(lastBranch(after)).toEqual(ref);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(playground.provider.requests).toEqual([]);
  });

  it("gives it a place after everything there is, whatever clock made it", async () => {
    const { playground, ids } = await createSeeded();
    await playground.seedMemory([
      version({ id: "900000", storyId: STORY_ID, afterMessageId: ids[1]!, source: "user" }),
    ]);

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    expect(ref.branchId > "900000").toBe(true);
    expect(await playground.storage.memory.list(ref)).toHaveLength(1);
  });

  it("waits for the reply being written, and not for the memory of the one before", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    playground.provider.stream({ chunks: ["Reply one."] });
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "They met.", importance: 3, intensity: 3 }] }),
    );
    await collect(playground.engine.send(STORY, "One."));
    await held.reached;
    const [, reply] = await playground.storage.messages.list(STORY);

    const ref = await playground.engine.startBranch(STORY, { messageId: reply!.id });

    expect(await playground.engine.getStatus(ref)).toMatchObject({ activity: "reflecting", isMemoryBehind: false });
    held.release();
    await playground.engine.whenIdle(STORY);
    await playground.engine.whenIdle(ref);
    expect(await episodesOf(playground, ref)).toEqual(["They met."]);
    expect(playground.provider.names().filter((name) => name === "reflection")).toHaveLength(1);
  });

  it("goes on from a version of a reply that is not on show, as it was remembered", async () => {
    const playground = await createPlayground();
    const remember = (text: string) => reflection({ episodes: [{ text, importance: 3, intensity: 3 }] });
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] }, { chunks: ["On."] });
    playground.provider.answer("reflection", remember("The first."), remember("The second."), remember("On."));
    await collect(playground.engine.send(STORY, "Hello."));
    await playground.engine.whenIdle(STORY);
    const [, first] = await playground.storage.messages.list(STORY);
    await collect(playground.engine.regenerate(STORY));
    await playground.engine.whenIdle(STORY);
    await collect(playground.engine.send(STORY, "Go on."));
    await playground.engine.whenIdle(STORY);

    const ref = await playground.engine.startBranch(STORY, { messageId: first!.id });

    expect(await textsOf(playground, ref)).toEqual(["Hello.", "First."]);
    expect(await episodesOf(playground, ref)).toEqual(["The first."]);
    expect(await textsOf(playground)).toEqual(["Hello.", "Second.", "Go on.", "On."]);
  });

  it("starts nothing at a message the branch does not hold", async () => {
    const { playground, ids } = await createSeeded();
    const other = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    for (const point of [{ messageId: "nothing" }, { messageId: ids[2]! }] satisfies BranchPoint[]) {
      // Each in turn, so a branch one made would show.
      // oxlint-disable-next-line no-await-in-loop
      await expect(playground.engine.startBranch(other, point)).rejects.toMatchObject({ code: "simulation.not-found" });
    }
    expect(await playground.storage.branches.list(STORY_ID)).toHaveLength(2);
  });

  it("loses nothing that was said when it is cut short", async () => {
    const { playground, ids } = await createSeeded();
    const { storage } = playground;
    const fail = () => Promise.reject(new Error("The tab closed"));
    const cuts = [
      { ...storage, branches: { ...storage.branches, split: fail } },
      { ...storage, messages: { ...storage.messages, put: fail } },
      { ...storage, branches: { ...storage.branches, putStory: fail } },
    ];
    for (const cut of cuts) {
      const { engine } = playground.openTab({ storage: cut });
      // oxlint-disable-next-line no-await-in-loop
      await expect(engine.startBranch(STORY, { messageId: ids[2]!, text: "Else." })).rejects.toThrow("The tab closed");
      // oxlint-disable-next-line no-await-in-loop
      expect(await textsOf(playground)).toEqual(["One.", "Reply one.", "Two.", "Reply two."]);
    }
    const open = lastBranch((await storage.stories.get(STORY_ID))!);
    expect(await textsOf(playground, open)).toHaveLength(4);
  });
});

describe("the settings a branch starts with", () => {
  it("records when somebody joins, and keeps it as they are set aside", async () => {
    const { playground, ids } = await createSeeded();
    await putSettings(playground, { cast: [{ characterId: "C" }] });

    const joined = await playground.engine.updateStory(STORY, ({ cast }) => ({
      cast: [...cast, { characterId: "M" }],
    }));

    expect(joined.cast).toEqual([{ characterId: "C" }, { characterId: "M", joinedAfterId: ids[3] }]);
  });

  it("records that somebody was there from the start when nothing was said before they joined", async () => {
    const playground = await createPlayground({ others: [mara()], story: { cast: [{ characterId: "C" }] } });

    const joined = await playground.engine.updateStory(STORY, ({ cast }) => ({
      cast: [...cast, { characterId: "M" }],
    }));

    expect(joined.cast.at(-1)).toEqual({ characterId: "M", joinedAfterId: null });
  });

  it("leaves out who joined after the split, with the Notes for them, and keeps who was there", async () => {
    const { playground, ids } = await createSeeded();
    const directions = [once("N1", { characterId: "M" }), once("N2"), once("N3", { characterId: "C" })];
    await putSettings(playground, { ...joining(ids[1]!), directions });

    const before = await playground.engine.startBranch(STORY, { messageId: ids[0]! });
    const at = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    expect(await castOf(playground, before)).toEqual(["C"]);
    expect(await directionsOf(playground, before)).toEqual(["N2", "N3"]);
    expect(await castOf(playground, at)).toEqual(["C", "M"]);
    expect(await directionsOf(playground, at)).toEqual(["N1", "N2", "N3"]);
    expect(await castOf(playground, STORY)).toEqual(["C", "M"]);
  });

  it("brings back whoever was there when everybody else was not", async () => {
    const { playground, ids } = await createSeeded();
    const [keeper, late] = joining(ids[2]!).cast!;
    await putSettings(playground, { cast: [{ ...keeper!, isSetAside: true }, late!] });

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[0]! });

    expect(await castOf(playground, ref)).toEqual(["C"]);
  });

  it("keeps the cast when nobody left in it was there", async () => {
    const { playground, ids } = await createSeeded();
    const cast = ["C", "M"].map((characterId) => ({ characterId, joinedAfterId: ids[2]! }));
    await putSettings(playground, { cast });

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[0]! });

    expect(await castOf(playground, ref)).toEqual(["C", "M"]);
  });

  it("asks who was there only of whom nothing says so", async () => {
    const { playground, messages, ids } = await createSeeded([mara(), jo()]);
    const alone = (message: Message) => playground.storage.messages.put({ ...message, heardBy: ["C"] });
    await Promise.all([alone(messages[0]!), playground.storage.messages.put({ ...messages[1]!, heardBy: ["J"] })]);
    const { engine } = playground;

    expect(await engine.listUnsure(STORY, { messageId: ids[1]! })).toEqual(["M"]);
    expect(await engine.listUnsure(STORY, { messageId: ids[0]! })).toEqual(["M", "J"]);
    expect(await engine.listUnsure(STORY, { messageId: ids[1]!, text: "Else." })).toEqual(["M", "J"]);
    expect(await engine.listUnsure(STORY, { messageId: ids[0]!, text: "Else." })).toEqual(["C", "M", "J"]);
    expect(await engine.listUnsure(STORY, { messageId: ids[2]! })).toEqual([]);
    expect(await engine.listUnsure(STORY, { messageId: ids[3]! })).toEqual([]);
    const without = await engine.startBranch(STORY, { messageId: ids[1]! });
    const withMara = await engine.startBranch(STORY, { messageId: ids[1]! }, { present: ["M"] });
    expect(await castOf(playground, without)).toEqual(["C", "J"]);
    expect(await castOf(playground, withMara)).toEqual(["C", "M", "J"]);
  });

  it("does not ask about the latest message, where whoever is there now is there", async () => {
    const { playground, messages, ids } = await createSeeded();
    await Promise.all(messages.map((message) => playground.storage.messages.put({ ...message, heardBy: [] })));

    expect(await playground.engine.listUnsure(STORY, { messageId: ids[3]! })).toEqual([]);
    expect(await playground.engine.listUnsure(STORY, { messageId: ids[2]! })).toEqual(["M"]);
    await putSettings(playground, { cast: [{ characterId: "C" }] });
    expect(await playground.engine.listUnsure(STORY, { messageId: ids[0]!, text: "Else." })).toEqual([]);
    const ref = await playground.engine.startBranch(STORY, { messageId: ids[0]!, text: "Else." });
    expect(await castOf(playground, ref)).toEqual(["C"]);
  });

  it("gives back the Notes for one reply that were used after the split, and no others", async () => {
    const { playground, messages, ids } = await createSeeded();
    await use(playground, messages[1]!, once("N1"));
    await use(playground, messages[3]!, once("N1"), once("N2"), once("N3"), once("N4", { characterId: "M" }));
    await putSettings(playground, { ...joining(ids[2]!), directions: [once("N3")] });

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    expect(await directionsOf(playground, ref)).toEqual(["N3", "N2"]);
  });

  it("gives back no more Notes than a story can hold", async () => {
    const { playground, messages, ids } = await createSeeded();
    await use(playground, messages[3]!, once("N1"), once("N2"));
    const directions = Array.from({ length: DIRECTIONS_MAX - 1 }, (_, index) => once(`A${index}`));
    await putSettings(playground, { directions });

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    expect((await directionsOf(playground, ref))?.slice(-2)).toEqual([`A${DIRECTIONS_MAX - 2}`, "N1"]);
  });
});

describe("a branch that starts with something else said", () => {
  it("plays on from what the user says instead", async () => {
    const { playground, ids } = await createSeeded();
    await putSettings(playground, joining(ids[3]!));

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[2]!, text: "Else." });
    playground.provider.stream({ chunks: ["Another way."] });
    await collect(playground.engine.retry(ref));
    await playground.engine.whenIdle(ref);

    const line = await playground.storage.messages.list(ref);
    expect(line.map(({ text }) => text)).toEqual(["One.", "Reply one.", "Else.", "Another way."]);
    expect(line[2]).toMatchObject({ parentId: ids[1], branchId: ref.branchId, heardBy: ["C"] });
    expect(await textsOf(playground)).toEqual(["One.", "Reply one.", "Two.", "Reply two."]);
  });

  it("can start with the first message", async () => {
    const { playground, ids } = await createSeeded();

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[0]!, text: "Else." });

    expect(await playground.storage.messages.list(ref)).toMatchObject([{ text: "Else.", parentId: null }]);
    expect(await textsOf(playground)).toHaveLength(4);
  });

  it("remembers what a character says instead", async () => {
    const { playground, ids } = await createSeeded();

    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]!, text: "Else." });
    await playground.engine.whenIdle(ref);

    expect(await textsOf(playground, ref)).toEqual(["One.", "Else."]);
    expect(playground.provider.names()).toEqual(["reflection"]);
    expect(await playground.engine.getStatus(ref)).toMatchObject({ isMemoryBehind: false });
  });

  it("starts with no text storage would refuse", async () => {
    const { playground, ids } = await createSeeded();

    await expect(
      playground.engine.startBranch(STORY, { messageId: ids[0]!, text: "x".repeat(MESSAGE_MAX + 1) }),
    ).rejects.toMatchObject({
      code: "simulation.invalid-input",
    });
    expect(await playground.storage.branches.list(STORY_ID)).toEqual([]);
  });
});

describe("opening and deleting a branch", () => {
  it("has the story open on the one opened last, as last played when it was", async () => {
    const { playground, ids } = await createSeeded();
    const before = (await playground.storage.stories.get(STORY_ID))!;
    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    await playground.engine.openBranch(STORY);
    expect(lastBranch((await playground.storage.stories.get(STORY_ID))!)).toEqual(STORY);
    await playground.engine.openBranch(ref);

    const after = (await playground.storage.stories.get(STORY_ID))!;
    expect(lastBranch(after)).toEqual(ref);
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it("deletes one with what only it holds, and never the last", async () => {
    const { playground, ids } = await createSeeded();
    const ref = await playground.engine.startBranch(STORY, { messageId: ids[1]! });

    expect(await playground.engine.deleteBranch(STORY)).toBe(true);

    expect((await playground.storage.messages.listAll(STORY_ID)).map(({ id }) => id)).toEqual(ids.slice(0, 2));
    expect(await playground.engine.deleteBranch(ref)).toBe(false);
    expect(await textsOf(playground, ref)).toEqual(["One.", "Reply one."]);
  });
});
