import { describe, expect, it } from "vitest";

import type { Branch, Message } from "../stories/schema";
import { branch as record, message, version } from "./fixtures";
import { createTree } from "./tree";

// Ids are numbers as text, so their order is plain to read: a message's sorts after the one it follows.
const said = (id: string, overrides: Partial<Message> = {}) => message({ id, ...overrides });
/** A message from before branches, which names nothing. */
const legacy = (...ids: string[]) => ids.map((id) => said(id));
const on = (branchId: string, id: string, parentId: string | null) => said(id, { branchId, parentId });

const branch = (id: string, overrides: Partial<Branch> = {}) => record({ id, ...overrides });

const ids = (messages: readonly Message[]) => messages.map(({ id }) => id);
const remembered = (id: string, afterMessageId: string) => version({ id, afterMessageId, source: "user" });

describe("a story without branches", () => {
  it("reads messages that name nothing in order, and new ones after them", () => {
    const messages = [said("04", { parentId: "03" }), ...legacy("03", "01", "02"), said("05", { parentId: "04" })];
    expect(ids(createTree({ messages, branches: [] }).path("first").messages)).toEqual(["01", "02", "03", "04", "05"]);
  });

  it("starts with a message that says nothing comes before it", () => {
    const messages = [said("01", { parentId: null }), said("02", { parentId: "01" })];
    const tree = createTree({ messages, branches: [] });
    expect(ids(tree.path("first").messages)).toEqual(["01", "02"]);
    expect(tree.before("01")).toBeUndefined();
    expect(tree.before("02")).toBe("01");
  });

  it("keeps a message a tab of an older version saved late, between those it was written between", () => {
    const messages = [...legacy("01"), said("03", { parentId: "01" }), ...legacy("02")];
    expect(ids(createTree({ messages, branches: [] }).path("first").messages)).toEqual(["01", "02", "03"]);
  });

  it("keeps a late message a tab of an older version saved after every other", () => {
    const messages = [...legacy("01"), said("02", { parentId: "01" }), ...legacy("03"), said("04", { parentId: "02" })];
    expect(ids(createTree({ messages, branches: [] }).path("first").messages)).toEqual(["01", "02", "03", "04"]);
  });

  it("keeps every message around one that cannot be read, or that is gone", () => {
    const messages = [said("01", { parentId: null }), said("03", { parentId: "02" }), said("04", { parentId: "03" })];
    expect(ids(createTree({ messages, branches: [] }).path("first").messages)).toEqual(["01", "03", "04"]);
    expect(ids(createTree({ messages, branches: [], unreadable: ["05"] }).path("first").messages)).toEqual([
      "01",
      "03",
      "04",
    ]);
  });

  it("does not go round for ever on a message that names a later one", () => {
    const messages = [said("01", { parentId: "02" }), said("02", { parentId: "01" })];
    expect(ids(createTree({ messages, branches: [] }).path("first").messages)).toEqual(["01", "02"]);
  });
});

/*
 * 01 - 02 - 03 - 04        first
 *       \- B - 06 - 07     B, split off at 02
 *                \- C - 09 C, split off at 06
 */
const messages = [...legacy("01", "02", "03", "04"), on("05", "06", "02"), on("05", "07", "06"), on("08", "09", "06")];
const FIRST = branch("first", { latestId: "04" });
const B = branch("05", { latestId: "07", splitId: "02" });
const C = branch("08", { latestId: "09", splitId: "06", through: ["05"] });
const branches = [FIRST, B, C];

describe("a story with branches", () => {
  it("gives each branch its own line, sharing what comes before the split", () => {
    const tree = createTree({ messages, branches });
    expect(ids(tree.path("first").messages)).toEqual(["01", "02", "03", "04"]);
    expect(ids(tree.path("05").messages)).toEqual(["01", "02", "06", "07"]);
    expect(ids(tree.path("08").messages)).toEqual(["01", "02", "06", "09"]);
  });

  it("finds a message whose branch was not told it is the latest", () => {
    const behind = [FIRST, { ...B, latestId: "02" }, C];
    expect(ids(createTree({ messages, branches: behind }).path("05").messages)).toEqual(["01", "02", "06", "07"]);
  });

  it("leaves a message another branch wrote out of one that stops where they split", () => {
    const empty = branch("10", { latestId: "04", splitId: "04" });
    const more = [...messages, said("11", { parentId: "04" })];
    const tree = createTree({ messages: more, branches: [{ ...FIRST, latestId: "11" }, empty] });
    expect(ids(tree.path("10").messages)).toEqual(["01", "02", "03", "04"]);
    expect(ids(tree.path("first").messages)).toEqual(["01", "02", "03", "04", "11"]);
  });

  it("shows the version of a reply its branch ends with", () => {
    const versions = [...legacy("01", "02"), said("03", { parentId: "01", versionOf: "02" })];
    const read = (latestId: string) =>
      ids(createTree({ messages: versions, branches: [branch("first", { latestId })] }).path("first").messages);
    expect(read("02")).toEqual(["01", "02"]);
    expect(read("03")).toEqual(["01", "03"]);
  });

  it.each([
    { where: "before the split", at: remembered("015", "01"), by: ["first", "05", "08"] },
    { where: "after the split", at: remembered("035", "03"), by: ["first"] },
    { where: "on the shared part, once they had split", at: remembered("055", "02"), by: ["first"] },
    { where: "on a branch's own place", at: remembered("055", "05"), by: ["05", "08"] },
    { where: "on a branch, before another split off it", at: remembered("065", "06"), by: ["05", "08"] },
    { where: "on a branch, once another had split off it", at: remembered("095", "06"), by: ["05"] },
    { where: "on the place of a branch made from a branch", at: remembered("085", "08"), by: ["08"] },
    { where: "before the story's first message", at: remembered("00", "00"), by: ["first", "05", "08"] },
  ])("remembers what was corrected $where in $by", ({ at, by }) => {
    const tree = createTree({ messages, branches, memory: [at] });
    expect(["first", "05", "08"].filter((id) => tree.path(id).holds(at))).toEqual(by);
  });

  it("shares a reply's late reflection with every branch that holds the reply", () => {
    const late = version({ id: "10", afterMessageId: "02", source: "reflect" });
    const tree = createTree({ messages, branches });
    expect(tree.path("05").holds(late)).toBe(true);
    // What somebody else worked out there, while only one branch was played, is that branch's.
    expect(tree.path("05").holds({ ...late, characterId: "D" })).toBe(false);
  });

  it("finds every place after a message, along every path through it and no other", () => {
    const tree = createTree({ messages, branches });
    expect([...tree.placesFrom("02")].sort()).toEqual(["02", "03", "04", "05", "06", "07", "08", "09"]);
    expect([...tree.placesFrom("03")].sort()).toEqual(["03", "04"]);
    expect([...tree.placesFrom("06")].sort()).toEqual(["06", "07", "08", "09"]);
    expect([...tree.placesFrom("07")].sort()).toEqual(["07"]);
  });

  it("counts as used what a branch shares, and every version of its replies", () => {
    const spare = said("065", { branchId: "05", parentId: "02", versionOf: "06" });
    const unused = (kept: Branch[]) =>
      createTree({ messages: [...messages, spare], branches: kept })
        .unused()
        .sort();
    expect(unused([C])).toEqual(["03", "04", "07"]);
    expect(unused([FIRST])).toEqual(["06", "065", "07", "09"]);
    expect(unused([B])).toEqual(["03", "04", "09"]);
  });
});

describe("a branch that shows another version of a reply it shares", () => {
  // Made at 03, right after the reply 02, which another branch wrote. Version 06 of that reply is its own.
  const shared = [said("01", { parentId: null }), said("02", { parentId: "01" })];
  const other = said("06", { branchId: "03", parentId: "01", versionOf: "02" });
  const known = version({ id: "011", afterMessageId: "01", source: "reflect", entryId: "known" });
  const corrected = version({ id: "04", afterMessageId: "03", source: "user", entryId: "known" });
  const added = version({ id: "05", afterMessageId: "03", source: "user", entryId: "added" });
  const madeOf = version({ id: "055", afterMessageId: "03", source: "reflect", entryId: "known" });
  const memory = [known, corrected, added, madeOf];
  const held = (latestId: string) => {
    const record = branch("03", { latestId, splitId: "02" });
    const path = createTree({ messages: [...shared, other], branches: [branch("first"), record], memory }).path("03");
    return memory.filter(path.holds).map(({ id }) => id);
  };

  it("keeps what was corrected at its split when it was known before the reply, and nothing else from there", () => {
    expect(held("02")).toEqual(["011", "04", "05", "055"]);
    expect(held("06")).toEqual(["011", "04"]);
  });

  it("keeps what was pinned at its split, and what was done to it since, unless it came from the reply", () => {
    const pinned = (id: string, entryId: string, messageIds?: string[]) =>
      version({
        ...remembered(id, "03"),
        entryId,
        entry: { kind: "fact", text: "Pinned.", isPinned: true, ...(messageIds ? { messageIds } : {}) },
      });
    const memory = [
      pinned("031", "written"),
      pinned("032", "heard", ["01"]),
      pinned("033", "said", ["01", "02"]),
      version({ ...remembered("034", "03"), entryId: "written" }),
      version({ ...remembered("035", "03"), entryId: "said" }),
    ];
    const messages = [
      said("01", { parentId: null }),
      said("02", { parentId: "01" }),
      said("06", { parentId: "01", branchId: "03", versionOf: "02" }),
    ];
    const { holds } = createTree({
      messages,
      memory,
      branches: [branch("03", { splitId: "02", latestId: "06" })],
    }).path("03");
    expect(memory.filter(holds).map(({ id }) => id)).toEqual(["031", "032", "034"]);
  });

  it("forgets what was corrected at its split when the reply it shared changes", () => {
    const record = branch("03", { latestId: "06", splitId: "02" });
    const tree = createTree({ messages: [...shared, other], branches: [branch("first"), record] });
    expect([...tree.placesFrom("02")].sort()).toEqual(["02", "03"]);
  });
});

describe("a branch read up to one of its messages", () => {
  const tree = createTree({ messages, branches });

  it("holds what came before, and nothing remembered after", () => {
    const path = tree.path("05", "02");
    expect(ids(path.messages)).toEqual(["01", "02"]);
    expect(path.holds(version({ afterMessageId: "02" }))).toBe(true);
    expect(path.holds(version({ afterMessageId: "06" }))).toBe(false);
  });

  it("holds no message when nothing came before", () => {
    expect(tree.path("05", null).messages).toEqual([]);
  });
});
