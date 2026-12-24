import { describe, expect, it } from "vitest";

import type { MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { character } from "../storage/fixtures";
import { USER } from "../stories/schema";
import { PIPELINE_VERSIONS } from "./engine";
import {
  STORY_ID,
  appraisal,
  collect,
  createPlayground,
  mara,
  reflection,
  verdict,
  type Playground,
  type RecordedRequest,
} from "./fixtures";
import { parseAppraisal, serializeAppraisal } from "./pipeline";
import type { GrudgeChange, GrudgeMove } from "./schemas";

type Grudge = MemoryEntryOf<"grudge">;

const LETTER = "Read the letter aloud.";
const BOAT = "Sold the boat.";

const grudge = (overrides: Partial<Grudge> = {}): Grudge => ({
  kind: "grudge",
  person: USER,
  text: LETTER,
  episodeIds: [],
  depth: "betrayal",
  mends: "Burning it.",
  status: "open",
  ...overrides,
});

const grudgeVersion = (overrides: Partial<Grudge> = {}, entryId = "G", owner = "C"): MemoryVersion => ({
  id: `0-${entryId}`,
  storyId: STORY_ID,
  characterId: owner,
  entryId,
  afterMessageId: `0-${entryId}`,
  source: "user",
  createdAt: 1,
  entry: grudge(overrides),
});

const change = (overrides: Partial<GrudgeChange> = {}): GrudgeChange => ({
  ref: "",
  person: "Sailor",
  text: LETTER,
  depth: "betrayal",
  mends: "Burning it.",
  status: "open",
  ...overrides,
});
const decides = (...grudges: GrudgeChange[]) => ({ ...appraisal(), others: [], directions: [], grudges });
const reflects = (...grudges: GrudgeChange[]) => ({ ...reflection(), others: [], grudges });

async function play(playground: Playground, said: string | { text: string; answerFrom: string } = "Hello.") {
  await collect(playground.engine.send(STORY_ID, said));
  await playground.engine.whenIdle(STORY_ID);
}

const requestsNamed = ({ provider }: Playground, name: RecordedRequest["name"]) =>
  provider.requests.filter((request) => request.name === name);
const notesOf = (playground: Playground, name: RecordedRequest["name"]) =>
  requestsNamed(playground, name).at(-1)!.messages.at(-1)!.content;

const grudgesOf = async ({ engine }: Playground, characterId = "C") =>
  (await engine.readMemory(STORY_ID, characterId)).grudges.map(({ entry }) => entry);
const levelsOf = async ({ engine }: Playground) =>
  (await engine.readMemory(STORY_ID, "C")).emotions!.entry.relationships[0]!.levels;

describe("a grudge", () => {
  it("starts from the appraisal, with the episode that affected them the most behind it", async () => {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", decides(change()));
    playground.provider.answer("reflection", {
      ...reflects(change({ text: "Something else." })),
      episodes: [
        { text: "The sailor laughed.", importance: 5, intensity: 2 },
        { text: "The sailor read the letter.", importance: 4, intensity: 5 },
      ],
    });

    await play(playground);

    const { episodes } = await playground.engine.readMemory(STORY_ID, "C");
    expect(await grudgesOf(playground)).toEqual([
      grudge({ episodeIds: [episodes.find(({ entry }) => entry.text.includes("read"))!.entryId] }),
    ]);
  });

  it("goes to every step that decides or writes, without anything having to recall it", async () => {
    const playground = await createPlayground();
    await playground.seedMemory([grudgeVersion()]);

    await play(playground);

    for (const step of ["recall", "appraisal", "check", "speak", "reflection"] as const) {
      expect(notesOf(playground, step)).toContain(LETTER);
    }
  });

  it("that is forgiven goes to the steps that can open it again, and not to Speak", async () => {
    const playground = await createPlayground();
    await playground.seedMemory([grudgeVersion({ status: "forgiven" })]);

    await play(playground);

    for (const step of ["appraisal", "check", "reflection"] as const) {
      expect(notesOf(playground, step)).toContain(LETTER);
    }
    for (const step of ["recall", "speak"] as const) {
      expect(notesOf(playground, step)).not.toContain(LETTER);
    }
  });

  it("softens before it is forgiven, and Speak is told what applies", async () => {
    const playground = await createPlayground();
    await playground.seedMemory([grudgeVersion()]);
    const forgives = decides(change({ ref: "g1", status: "forgiven" }));
    playground.provider.answer("appraisal", forgives, forgives);

    await play(playground, "I am sorry.");
    expect((await grudgesOf(playground)).map(({ status }) => status)).toEqual(["softened"]);
    expect(notesOf(playground, "speak")).toContain("softens");

    await play(playground, "I burned it.");
    expect((await grudgesOf(playground)).map(({ status }) => status)).toEqual(["forgiven"]);
  });

  it("is let go only as the second appraisal says, when Check sends the first one back", async () => {
    const playground = await createPlayground();
    await playground.seedMemory([grudgeVersion()]);
    playground.provider.answer("appraisal", decides(change({ ref: "g1", status: "softened" })), decides());
    playground.provider.answer("check", verdict({ verdict: "contradiction", note: "Nothing was said about it." }));

    await play(playground);

    expect((await grudgesOf(playground)).map(({ status }) => status)).toEqual(["open"]);
  });

  it("keeps trust from coming back, until it softens", async () => {
    const playground = await createPlayground({ options: { values: { driftAfterQuietReplies: 1 } } });
    await playground.seedMemory([
      grudgeVersion(),
      {
        ...grudgeVersion({}, "emotions"),
        entry: {
          kind: "emotions",
          mood: "Hurt",
          relationships: [
            {
              person: USER,
              levels: { trust: -2, affection: 0, tension: 2 },
              quietReplies: { trust: 0, affection: 0, tension: 0 },
              pushes: { trust: 0, affection: 0, tension: 0 },
            },
          ],
        },
      },
    ]);

    await play(playground);
    await play(playground);
    expect(await levelsOf(playground)).toEqual({ trust: -2, affection: 0, tension: 2 });

    playground.provider.answer("appraisal", decides(change({ ref: "g1", status: "softened" })));
    await play(playground, "I am sorry.");
    expect(await levelsOf(playground)).toEqual({ trust: -1, affection: 0, tension: 1 });
  });

  it("is held against another character as it is against the player, by the one who was wronged", async () => {
    const playground = await createPlayground({ others: [mara()] });
    playground.provider.answer("appraisal", decides(change({ person: "Keeper", text: BOAT })));

    await play(playground, { text: "Mara?", answerFrom: "M" });

    expect(await grudgesOf(playground, "M")).toEqual([grudge({ person: "C", text: BOAT })]);
    expect(await grudgesOf(playground, "C")).toEqual([]);
  });

  it("starts from the reflection when the reply kept no appraisal", async () => {
    const playground = await createPlayground({ options: { steps: { appraise: false } } });
    playground.provider.answer("reflection", reflects(change(), change({ text: BOAT })));

    await play(playground);

    expect(await grudgesOf(playground)).toEqual([grudge()]);
  });

  it("adds as many as a run allows", async () => {
    const playground = await createPlayground({ options: { values: { maxNewGrudges: 2 } } });
    playground.provider.answer("appraisal", decides(change(), change({ text: BOAT })));

    await play(playground);

    expect((await grudgesOf(playground)).map(({ text }) => text)).toEqual([LETTER, BOAT]);
    expect(notesOf(playground, "appraisal")).toContain("at most 2 new grudges");
  });

  it("is kept with the reply's thoughts, for the details panel", async () => {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", decides(change()));

    await play(playground);

    const reply = (await playground.storage.messages.list(STORY_ID)).at(-1)!;
    expect(parseAppraisal(reply.thoughts)?.grudges).toMatchObject([{ isNew: true, text: LETTER, status: "open" }]);
  });

  it("starts from what a character heard while they were quiet", async () => {
    const playground = await createPlayground({ others: [mara()], options: { values: { maxQuietMessages: 2 } } });
    await play(playground, { text: "Mara?", answerFrom: "M" });
    playground.provider.answer("reflection", { ...reflects() }, reflects(change()));

    await play(playground, { text: "Mara, again.", answerFrom: "M" });
    await play(playground, { text: "Keeper?", answerFrom: "C" });

    expect(await grudgesOf(playground)).toEqual([grudge()]);
  });

  it("is in the baseline's one request", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS.baseline });
    await playground.seedMemory([grudgeVersion()]);

    await play(playground);

    expect(notesOf(playground, "speak")).toContain(LETTER);
  });

  it("is nowhere in the notes when there is none", async () => {
    const playground = await createPlayground();

    await play(playground);

    for (const step of ["recall", "appraisal", "check", "speak", "reflection"] as const) {
      expect(notesOf(playground, step)).not.toContain("## Grudges");
    }
  });

  it("can be corrected and deleted by the player", async () => {
    const playground = await createPlayground();
    await playground.seedMemory([grudgeVersion()]);

    const entry = grudge({ status: "forgiven" });
    await playground.engine.correctMemory(STORY_ID, { characterId: "C", entryId: "G", entry });
    expect(await grudgesOf(playground)).toEqual([entry]);

    await playground.engine.correctMemory(STORY_ID, { characterId: "C", entryId: "G", isDeleted: true });
    expect(await grudgesOf(playground)).toEqual([]);
  });
});

describe("when the story is changed behind it", () => {
  /** A grudge that starts with the first reply and softens with the second. */
  async function playTwice() {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", decides(change()), decides(change({ ref: "g1", status: "softened" })));
    await play(playground, "I read it to them.");
    await play(playground, "I am sorry.");
    return { playground, messages: await playground.storage.messages.list(STORY_ID) };
  }

  it("goes through the same moves when memory is built again", async () => {
    const { playground, messages } = await playTwice();
    const before = await playground.engine.readMemory(STORY_ID, "C");

    await playground.engine.editMessage(STORY_ID, messages[0]!.id, "I read it to all of them.");
    await playground.engine.whenIdle(STORY_ID);

    const after = await playground.engine.readMemory(STORY_ID, "C");
    expect(after.grudges.map(({ entryId, entry }) => [entryId, entry])).toEqual(
      before.grudges.map(({ entryId, entry }) => [entryId, entry]),
    );
    expect(after.grudges[0]!.entry.status).toBe("softened");
  });

  it("moves as the reflection says when the reply it started with was rewritten", async () => {
    const { playground, messages } = await playTwice();
    playground.provider.answer(
      "reflection",
      reflects(change({ text: BOAT })),
      reflects(change({ ref: "g1", status: "softened" })),
    );

    await playground.engine.editMessage(STORY_ID, messages[1]!.id, "He says nothing.");
    await playground.engine.whenIdle(STORY_ID);

    expect(await grudgesOf(playground)).toEqual([grudge({ text: BOAT, status: "softened" })]);
  });
});

describe("how a character forgives", () => {
  it("goes to every step with the rest of the personality, when it was written", async () => {
    const playground = await createPlayground();
    await play(playground);
    expect(requestsNamed(playground, "appraisal")[0]!.instructions).not.toContain("How they forgive");

    const { personality } = character();
    await playground.storage.characters.put(
      character({ personality: { ...personality, forgiveness: "Says it is fine; it is not." } }),
    );
    await play(playground);
    expect(requestsNamed(playground, "appraisal")[1]!.instructions).toContain(
      "How they forgive: Says it is fine; it is not.",
    );
  });
});

describe("the moves a reply's thoughts keep", () => {
  const move = (index: number, text: string): GrudgeMove => ({
    id: `G${index}`,
    isNew: false,
    person: USER,
    text,
    depth: "hurt",
    mends: "",
    status: "softened",
  });

  it("are whole beside a long appraisal", () => {
    const grudges = [move(0, "x".repeat(1000))];

    const kept = parseAppraisal({
      appraisal: serializeAppraisal(appraisal({ notices: "y".repeat(4000), feeling: "z".repeat(6000), grudges })),
      recalled: [],
    });

    expect(kept?.grudges).toEqual(grudges);
  });

  it("are left out together when there is no room for all of them", () => {
    const grudges = Array.from({ length: 60 }, (_, index) => move(index, "x".repeat(200)));

    const kept = parseAppraisal({ appraisal: serializeAppraisal(appraisal({ grudges })), recalled: [] });

    expect(kept).toMatchObject({ notices: "A sail on the horizon." });
    expect(kept?.grudges).toBeUndefined();
  });
});
