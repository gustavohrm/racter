import { describe, expect, it } from "vitest";

import type { MemoryEntryOf } from "../memory/schema";
import { character, persona, story } from "../storage/fixtures";
import { USER } from "../stories/schema";
import {
  applyGrudgeMoves,
  listHeldGrudges,
  listKnownGrudges,
  resolveGrudges,
  type GrudgeMove,
  type HeldGrudge,
} from "./grudges";
import type { StoryCast } from "./people";
import type { GrudgeChange } from "./schemas";

type Grudge = MemoryEntryOf<"grudge">;

const cast: StoryCast = {
  character: character(),
  persona: persona(),
  story: story(),
  others: [{ id: "M", name: "Mara" }],
};
const player = persona().name;

const grudge = (overrides: Partial<Grudge> = {}): Grudge => ({
  kind: "grudge",
  person: USER,
  text: "Read the letter aloud.",
  episodeIds: ["E"],
  depth: "hurt",
  mends: "Saying sorry to the brother too.",
  status: "open",
  ...overrides,
});
const held = (overrides: Partial<Grudge> = {}, entryId = "G"): HeldGrudge => ({ entryId, entry: grudge(overrides) });

const change = (overrides: Partial<GrudgeChange> = {}): GrudgeChange => ({
  ref: "g1",
  person: "",
  text: "",
  depth: "slight",
  mends: "",
  status: "open",
  ...overrides,
});
const fresh = (overrides: Partial<GrudgeChange> = {}) =>
  change({
    ref: "",
    person: player,
    text: "Sold the boat.",
    depth: "betrayal",
    mends: "Buying it back.",
    ...overrides,
  });

function resolve(changes: readonly GrudgeChange[], known: readonly HeldGrudge[] = [], limit = 1): GrudgeMove[] {
  let count = 0;
  return resolveGrudges(cast, { known, changes, limit, ids: () => `new-${++count}` });
}

describe("a grudge that is held", () => {
  it.each([
    { from: "open", to: "softened", becomes: "softened" },
    { from: "open", to: "forgiven", becomes: "softened" },
    { from: "softened", to: "forgiven", becomes: "forgiven" },
    { from: "softened", to: "open", becomes: "open" },
    { from: "forgiven", to: "open", becomes: "open" },
  ] as const)("goes from $from to $becomes when $to is asked for", ({ from, to, becomes }) => {
    const moves = resolve([change({ status: to })], [held({ status: from })]);

    expect(moves.map(({ id, isNew, status }) => ({ id, isNew, status }))).toEqual([
      { id: "G", isNew: false, status: becomes },
    ]);
  });

  it.each([
    { from: "open", to: "open" },
    { from: "softened", to: "softened" },
    { from: "forgiven", to: "forgiven" },
    { from: "forgiven", to: "softened" },
  ] as const)("stays $from when $to is asked for", ({ from, to }) => {
    expect(resolve([change({ status: to })], [held({ status: from })])).toEqual([]);
  });

  it.each([
    { from: "slight", to: "hurt" },
    { from: "hurt", to: "betrayal" },
    { from: "betrayal", to: "betrayal" },
  ] as const)("comes back as $to after a forgiven $from", ({ from, to }) => {
    const [move] = resolve([change({ status: "open" })], [held({ status: "forgiven", depth: from })]);

    expect(move).toMatchObject({ status: "open", depth: to });
  });

  it("goes no deeper by opening again before it was forgiven", () => {
    const [move] = resolve([change({ status: "open", depth: "betrayal" })], [held({ status: "softened" })]);

    expect(move).toMatchObject({ status: "open", depth: "hurt" });
  });

  it("moves once a reply, and by whatever way the reference is written", () => {
    const changes = [change({ ref: " [G1] ", status: "softened" }), change({ status: "forgiven" })];

    expect(resolve(changes, [held()]).map(({ status }) => status)).toEqual(["softened"]);
  });

  it("does not move by a reference that was never given", () => {
    expect(resolve([change({ ref: "g2", status: "forgiven" })], [held()])).toEqual([]);
  });

  it("is the same one when it is told again without its reference", () => {
    const again = fresh({ text: "read the letter aloud. " });

    expect(resolve([again], [held()])).toEqual([]);
    expect(resolve([again], [held({ status: "forgiven" })])).toMatchObject([
      { id: "G", isNew: false, status: "open", depth: "betrayal" },
    ]);
  });
});

describe("a new grudge", () => {
  it("starts open, whatever it was said to be, against whoever is named", () => {
    expect(resolve([fresh({ status: "forgiven", person: " mara " })])).toEqual([
      {
        id: "new-1",
        isNew: true,
        person: "M",
        text: "Sold the boat.",
        depth: "betrayal",
        mends: "Buying it back.",
        status: "open",
      },
    ]);
  });

  it.each([
    { reason: "nobody in the story", overrides: { person: "The innkeeper" } },
    { reason: "the character themselves", overrides: { person: character().name } },
    { reason: "nothing in particular", overrides: { text: "  " } },
  ])("is not held against $reason", ({ overrides }) => {
    expect(resolve([fresh(overrides)])).toEqual([]);
  });

  it("is one a reply, and the known ones that move do not count", () => {
    const changes = [change({ status: "softened" }), fresh(), fresh({ text: "Told the crew." })];

    expect(resolve(changes, [held()]).map(({ id }) => id)).toEqual(["G", "new-1"]);
  });
});

describe("which grudges a step sees", () => {
  const grudges = [
    ...Array.from({ length: 7 }, (_, index) => held({ status: "forgiven" }, `F${index}`)),
    held({ status: "softened" }, "S"),
    held({}, "O"),
  ];

  it("is every one still held, and for the steps that can open one again, the latest five forgiven", () => {
    expect(listHeldGrudges({ grudges }).map(({ entryId }) => entryId)).toEqual(["S", "O"]);
    expect(listKnownGrudges({ grudges }).map(({ entryId }) => entryId)).toEqual([
      "S",
      "O",
      "F2",
      "F3",
      "F4",
      "F5",
      "F6",
    ]);
  });
});

describe("what a reply's moves do to memory", () => {
  const known = [held({}, "G"), held({ person: "M", text: "Left without a word." }, "H")];

  it("adds the new one with the episode behind it, and moves the known one", () => {
    const moves = resolve([change({ status: "softened" }), fresh()], known);

    const changed = applyGrudgeMoves(known, moves, "E2");

    expect(changed).toEqual([
      { entryId: "G", entry: grudge({ status: "softened" }) },
      {
        entryId: "new-1",
        entry: grudge({ text: "Sold the boat.", depth: "betrayal", mends: "Buying it back.", episodeIds: ["E2"] }),
      },
    ]);
  });

  it("puts the new episode behind one that opens again", () => {
    const forgiven = [held({ status: "forgiven" })];

    const changed = applyGrudgeMoves(forgiven, resolve([change({ status: "open" })], forgiven), "E2");

    expect(changed).toEqual([{ entryId: "G", entry: grudge({ depth: "betrayal", episodeIds: ["E", "E2"] }) }]);
  });

  it("holds a new one with no episode behind it when nothing was recorded", () => {
    expect(applyGrudgeMoves([], resolve([fresh()]), undefined)).toMatchObject([{ entry: { episodeIds: [] } }]);
  });

  it("moves it from how it stands now, one stage, when it changed since the reply", () => {
    const moves = resolve([change({ status: "forgiven" })], [held({ status: "softened" })]);

    expect(applyGrudgeMoves([held()], moves, undefined)).toMatchObject([{ entry: { status: "softened" } }]);
  });

  it("cannot be told when one it moves is not in memory any more", () => {
    const moves = resolve([change({ status: "softened" })], [held()]);

    expect(applyGrudgeMoves([], moves, undefined)).toBeUndefined();
  });
});
