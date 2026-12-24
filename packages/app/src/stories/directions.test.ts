import { describe, expect, it } from "vitest";

import {
  addDirection,
  changeDirection,
  deleteEarlier,
  isInForce,
  listDirectionsFor,
  removeDirection,
  type DirectionInForce,
} from "./directions";
import { DIRECTION_EARLIER_MAX, DIRECTIONS_ENDED_MAX, type Direction } from "./schema";

const sad: DirectionInForce = { id: "1", text: "When her brother comes up, she gets sad.", characterId: "M" };
const slow: DirectionInForce = { id: "2", text: "Slow down." };
const leave: DirectionInForce = { id: "3", text: "Have her leave now.", isOnce: true };

describe("adding a direction", () => {
  it("puts it last, without the space around it", () => {
    expect(addDirection([sad], { id: "2", text: "  Slow down.\n" })).toStrictEqual([sad, slow]);
    expect(addDirection(undefined, leave)).toStrictEqual([leave]);
  });
});

describe("changing a direction", () => {
  it("leaves nothing of the old text", () => {
    expect(changeDirection([sad, slow], { id: "1", text: " She has moved on. ", characterId: "M" })).toStrictEqual([
      { ...sad, text: "She has moved on." },
      slow,
    ]);
  });

  it("keeps the old text as no longer true when asked to", () => {
    const once = changeDirection([sad], { id: "1", text: "She has moved on.", characterId: "M", keptAt: 5 });
    const twice = changeDirection(once, { id: "1", text: "She jokes about him.", characterId: "M", keptAt: 9 });

    expect(twice).toStrictEqual([
      {
        ...sad,
        text: "She jokes about him.",
        earlier: [
          { text: "When her brother comes up, she gets sad.", until: 5 },
          { text: "She has moved on.", until: 9 },
        ],
      },
    ]);
  });

  it("keeps nothing when the text is the same", () => {
    expect(changeDirection([sad], { id: "1", text: sad.text, characterId: undefined, keptAt: 5 })).toStrictEqual([
      { id: "1", text: sad.text },
    ]);
  });

  it("keeps the latest versions, up to what a story holds", () => {
    let directions: Direction[] = [slow];
    for (let index = 1; index <= DIRECTION_EARLIER_MAX + 1; index++) {
      directions = changeDirection(directions, { id: "2", text: `${index}`, characterId: undefined, keptAt: index });
    }

    expect(directions[0]!.earlier).toHaveLength(DIRECTION_EARLIER_MAX);
    expect(directions[0]!.earlier![0]).toStrictEqual({ text: "1", until: 2 });
  });
});

describe("removing a direction", () => {
  it("leaves nothing of it, its earlier versions included", () => {
    expect(removeDirection([{ ...sad, earlier: [{ text: "She cries.", until: 1 }] }, slow], { id: "1" })).toStrictEqual(
      [slow],
    );
  });

  it("keeps how it was when asked to, and is then no longer in force", () => {
    const [ended] = removeDirection([sad], { id: "1", keptAt: 5 });

    expect(ended).toStrictEqual({ id: "1", characterId: "M", earlier: [{ text: sad.text, until: 5 }] });
    expect(isInForce(ended!)).toBe(false);
  });

  it("lets go of the ones that ended first, past what a story holds", () => {
    const ended = (id: number): Direction => ({ id: `${id}`, earlier: [{ text: "Was.", until: id }] });
    const full = Array.from({ length: DIRECTIONS_ENDED_MAX }, (_, index) => ended(DIRECTIONS_ENDED_MAX - index + 10));

    const directions = removeDirection([...full, sad], { id: "1", keptAt: 99 });

    expect(directions).toHaveLength(DIRECTIONS_ENDED_MAX);
    expect(directions.map(({ id }) => id)).not.toContain("11");
    expect(directions.at(-1)!.id).toBe("1");
  });
});

describe("deleting an earlier version", () => {
  const earlier = [
    { text: "She cries.", until: 1 },
    { text: "She sulks.", until: 2 },
  ];

  it("leaves the direction and the rest of its versions", () => {
    expect(deleteEarlier([{ ...sad, earlier }], { id: "1", version: { ...earlier[0]! } })).toStrictEqual([
      { ...sad, earlier: [earlier[1]] },
    ]);
    expect(deleteEarlier([{ ...sad, earlier: [earlier[0]!] }], { id: "1", version: earlier[0]! })).toStrictEqual([sad]);
  });

  it("takes a direction that is over with its last version", () => {
    expect(deleteEarlier([{ id: "1", earlier: [earlier[0]!] }, slow], { id: "1", version: earlier[0]! })).toStrictEqual(
      [slow],
    );
  });
});

it("a character plays by what is for everyone and what is for them", () => {
  expect(listDirectionsFor([sad, slow, leave], "M")).toStrictEqual([sad, slow, leave]);
  expect(listDirectionsFor([sad, slow, leave], "C")).toStrictEqual([slow, leave]);
  expect(listDirectionsFor(undefined, "C")).toStrictEqual([]);
});
