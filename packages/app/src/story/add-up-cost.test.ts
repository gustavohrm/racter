import { describe, expect, it } from "vitest";

import { message, modelUse } from "../storage/fixtures";
import { USER, type Message, type ModelUse } from "../stories/schema";
import { addUpCost, LATELY_REPLIES } from "./add-up-cost";

const charge = (id: string, at: number, overrides: Partial<ModelUse> = {}): ModelUse =>
  modelUse({ id, at, refusal: undefined, ...overrides });
const unpriced = (id: string, at: number, overrides: Partial<ModelUse> = {}): ModelUse =>
  charge(id, at, { cost: undefined, ...overrides });
const reply = (id: string, overrides: Partial<Message> = {}): Message =>
  message({ id, author: "C", useId: id, isStopped: undefined, ...overrides });
const costOf = (uses: ModelUse[], messages: Message[] = []) => addUpCost({ storyId: "A", uses, messages });

describe("what a story has cost", () => {
  it("is everything charged for it, whatever for, and nothing of another story or of a draft", () => {
    const uses = [
      charge("1", 1),
      charge("2", 2, { kind: "memory" }),
      charge("3", 3, { kind: "unanswered" }),
      charge("4", 4, { refusal: "provider" }),
      charge("5", 5, { storyId: "B" }),
      charge("6", 6, { kind: "draft", storyId: undefined }),
    ];

    expect(costOf(uses).total).toBe(1);
  });

  it("is unknown, and not zero, while nothing was reported", () => {
    expect(costOf([])).toEqual({ total: undefined, lately: undefined, incomplete: 0 });
    expect(costOf([unpriced("1", 1)], [reply("1")])).toEqual({ total: undefined, lately: undefined, incomplete: 1 });
  });

  it("is zero when a free model wrote it", () => {
    expect(costOf([charge("1", 1, { cost: 0 })], [reply("1")])).toEqual({ total: 0, lately: 0, incomplete: 0 });
  });
});

describe("what a reply costs lately", () => {
  it("takes the last replies with the memory written since the first of them", () => {
    const before = [charge("old", 1, { cost: 64 }), charge("old-memory", 2, { kind: "memory", cost: 32 })];
    const last = Array.from({ length: LATELY_REPLIES }, (_, index) => [
      charge(`r${index}`, 10 + 2 * index, { cost: 0.5 }),
      charge(`m${index}`, 11 + 2 * index, { kind: "memory", cost: 0.25 }),
    ]).flat();

    expect(costOf([...before, ...last]).lately).toBe(0.75);
  });

  it("goes by when they were written, not by the order they are given in", () => {
    const uses = Array.from({ length: LATELY_REPLIES + 1 }, (_, index) =>
      charge(`r${index}`, index, { cost: index ? 1 : 99 }),
    );

    expect(costOf(uses.toReversed()).lately).toBe(1);
  });

  it("leaves out an attempt that led to no reply, and a reply with no price", () => {
    const uses = [charge("1", 1), charge("2", 2, { kind: "unanswered", cost: 8 }), unpriced("3", 3)];

    expect(costOf(uses).lately).toBe(0.25);
  });
});

describe("the replies whose price is missing or incomplete", () => {
  it("are those with no record here, with no price, or stopped, each counted once", () => {
    const messages = [
      reply("priced"),
      reply("unpriced"),
      reply("stopped", { isStopped: true }),
      reply("elsewhere"),
      reply("before-the-record", { useId: undefined }),
      message({ id: "mine", author: USER }),
    ];
    const uses = [
      charge("priced", 1),
      unpriced("unpriced", 2),
      charge("stopped", 3),
      // The story was copied from another, which its replies count in.
      charge("elsewhere", 4, { storyId: "B" }),
    ];

    expect(costOf(uses, messages).incomplete).toBe(4);
  });

  it("include one that was deleted since, and not a memory update", () => {
    expect(costOf([unpriced("gone", 1), unpriced("memory", 2, { kind: "memory" })]).incomplete).toBe(1);
  });
});
