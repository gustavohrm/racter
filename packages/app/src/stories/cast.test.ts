import { describe, expect, it } from "vitest";

import { character, persona, story } from "../storage/fixtures";
import { addMember, isActive, listActive, listJoinable, setMemberAside } from "./cast";
import { CAST_MAX, StorySchema, type CastMember } from "./schema";

const two: CastMember[] = [{ characterId: "C" }, { characterId: "D" }];

describe("a story's cast", () => {
  it("counts as active whoever is not set aside", () => {
    const played = story({ cast: [{ characterId: "C" }, { characterId: "D", isSetAside: true }] });

    expect(listActive(played.cast)).toEqual(["C"]);
    expect(isActive(played.cast, "D")).toBe(false);
    expect(isActive(played.cast, "C")).toBe(true);
    expect(isActive(played.cast, "nobody")).toBe(false);
  });

  it("takes somebody new at the end, and leaves the cast it was given alone", () => {
    expect(addMember(two, "E")).toEqual([...two, { characterId: "E" }]);
    expect(two).toHaveLength(2);
  });

  it("takes nobody twice, and nobody past its limit", () => {
    const full = Array.from({ length: CAST_MAX }, (_, index) => ({ characterId: `C${index}` }));

    expect(addMember(two, "D")).toBe(two);
    expect(addMember(full, "E")).toBe(full);
  });

  it("sets somebody aside and brings them back", () => {
    const without = setMemberAside(two, "D", true);

    expect(without).toEqual([{ characterId: "C" }, { characterId: "D", isSetAside: true }]);
    expect(setMemberAside(without, "D", false)).toEqual(two);
  });

  it("remembers when somebody joined through being set aside and brought back", () => {
    const joined: CastMember[] = [{ characterId: "C" }, { characterId: "D", joinedAfterId: "01" }];
    const without = setMemberAside(joined, "D", true);

    expect(without[1]).toEqual({ characterId: "D", joinedAfterId: "01", isSetAside: true });
    expect(setMemberAside(without, "D", false)).toEqual(joined);
  });

  it("never sets aside the last one who can speak", () => {
    const without = setMemberAside(two, "D", true);

    expect(setMemberAside(without, "C", true)).toBe(without);
    expect(StorySchema(story({ cast: [{ characterId: "C", isSetAside: true }] })).ok).toBe(false);
  });

  it("can be joined by whoever is not in it and shares no name with it or the persona", () => {
    const characters = [
      character({ id: "C", name: "Keeper" }),
      character({ id: "D", name: "Mara" }),
      character({ id: "E", name: " keeper" }),
      character({ id: "F", name: "SAILOR" }),
      character({ id: "G", name: "Ana" }),
    ];

    expect(listJoinable({ cast: ["C"], characters, persona: persona() }).map(({ id }) => id)).toEqual(["D", "G"]);
    expect(listJoinable({ cast: ["C"], characters, persona: undefined }).map(({ id }) => id)).toEqual(["D", "F", "G"]);
  });

  it("can be joined by nobody once it is full", () => {
    const characters = Array.from({ length: CAST_MAX + 1 }, (_, index) =>
      character({ id: `C${index}`, name: `Name ${index}` }),
    );
    const cast = characters.slice(0, CAST_MAX).map(({ id }) => id);

    expect(listJoinable({ cast, characters, persona: persona() })).toEqual([]);
  });
});

describe("a story of several", () => {
  it("keeps how they know each other and how much they talk", () => {
    const played = story({ cast: two, relations: "They are sisters.", talk: "lot" });

    expect(StorySchema(played)).toMatchObject({ ok: true, value: played });
    expect(StorySchema({ ...played, talk: "endlessly" }).ok).toBe(false);
  });
});
