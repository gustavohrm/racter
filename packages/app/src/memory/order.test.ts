import { describe, expect, it } from "vitest";

import { version } from "../storage/fixtures";
import { orderVersions } from "./order";
import type { MemoryVersion } from "./schema";

const fact = (id: string, text: string, overrides: Partial<MemoryVersion> = {}) =>
  version({ id, entry: { kind: "fact", text }, afterMessageId: "02", ...overrides });

const ids = (versions: readonly MemoryVersion[]) => orderVersions(versions).map(({ id }) => id);

describe("orderVersions", () => {
  it("orders by the message a version was written after, whenever it was written", () => {
    const late = fact("V3", "Worked out late.", { afterMessageId: "01" });
    expect(ids([fact("V2", "b", { afterMessageId: "04" }), late, fact("V1", "a")])).toEqual(["V3", "V1", "V2"]);
  });

  it("puts the user's correction after what was worked out at the same message, whichever came first", () => {
    const corrected = fact("V1", "Corrected.", { source: "user" });
    expect(ids([corrected, fact("V2", "Worked out again.")])).toEqual(["V2", "V1"]);
  });

  it("orders versions written after the same message by id", () => {
    expect(ids([fact("V2", "b"), fact("V1", "a")])).toEqual(["V1", "V2"]);
  });

  it("does not change what it is given", () => {
    const versions = [fact("V2", "b"), fact("V1", "a")];
    orderVersions(versions);
    expect(versions.map(({ id }) => id)).toEqual(["V2", "V1"]);
  });

  it("leaves out what a reflection says of an entry the user pinned, until they unpin or delete it", () => {
    const first = fact("V1", "The lamp is lit.", { afterMessageId: "01" });
    const pin = (id: string, overrides: Partial<MemoryVersion> = {}) =>
      fact(id, "", { source: "user", entry: { kind: "fact", text: "The lamp is red.", isPinned: true }, ...overrides });
    const later = fact("V3", "The lamp is out.", { afterMessageId: "04" });
    const other = fact("V4", "The lamp is out.", { afterMessageId: "04", characterId: "M" });
    expect(ids([first, pin("V2"), later, other])).toEqual(["V1", "V2", "V4"]);
    expect(ids([first, pin("V2"), fact("V25", "Red.", { source: "user" }), later])).toEqual(["V1", "V2", "V25", "V3"]);
    expect(ids([first, pin("V2"), pin("V25", { isDeleted: true }), later])).toEqual(["V1", "V2", "V25", "V3"]);
    expect(ids([pin("V2", { afterMessageId: "05" }), later])).toEqual(["V3", "V2"]);
  });

  // Before branches, an entry was returned to an earlier value by writing that value again under its old message.
  it("keeps an entry an older Racter returned to an earlier value at that value", () => {
    const versions = [
      fact("V1", "The lamp is lit.", { afterMessageId: "01" }),
      fact("V2", "The lamp is out.", { afterMessageId: "04" }),
      fact("V3", "The lamp is lit.", { afterMessageId: "01" }),
    ];
    expect(ids(versions)).toEqual(["V1", "V2", "V3"]);
  });

  it("does not take another entry, or another value, for one returned to an earlier value", () => {
    const first = fact("V1", "The lamp is lit.", { afterMessageId: "01" });
    const second = fact("V2", "The lamp is out.", { afterMessageId: "04" });
    const other = fact("V3", "The lamp is lit.", { afterMessageId: "01", entryId: "harbour" });
    const changed = fact("V3", "The lamp is dim.", { afterMessageId: "01" });
    expect(ids([first, second, other])).toEqual(["V1", "V3", "V2"]);
    expect(ids([first, second, changed])).toEqual(["V1", "V3", "V2"]);
  });
});
