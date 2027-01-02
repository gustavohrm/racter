import { describe, expect, it } from "vitest";

import { message } from "../storage/fixtures";
import type { Message } from "../stories/schema";
import { STARTING_VALUES } from "./constants";
import { fitsContext, planSummaryRetirement, recentMessageBudget, selectRecentMessages } from "./window";

/** A 16,000-token context: a quarter of it at 4 characters per token is 16,000 characters. */
const CONTEXT = 16_000;
const BUDGET = 16_000;

function story(count: number, length: number): Message[] {
  return Array.from({ length: count }, (_, index) =>
    message({ id: String(index).padStart(4, "0"), text: "x".repeat(length), thoughts: undefined }),
  );
}

it("leaves a quarter of the context for what a reply brings in on its way", () => {
  const fits = (length: number) =>
    fitsContext(
      { instructions: "x".repeat(1000), messages: [{ role: "user", content: "x".repeat(length - 1000) }] },
      CONTEXT,
      STARTING_VALUES,
    );
  expect(fits(48_000)).toBe(true);
  expect(fits(48_001)).toBe(false);
});

describe("recent messages", () => {
  it("budgets a quarter of the context at four characters per token", () => {
    expect(recentMessageBudget(CONTEXT, STARTING_VALUES)).toBe(BUDGET);
  });

  it("keeps as many of the latest messages as fit the budget", () => {
    const messages = story(100, 1000);
    const recent = selectRecentMessages({
      messages,
      summaryThroughMessageId: undefined,
      contextLength: CONTEXT,
      values: STARTING_VALUES,
    });
    expect(recent).toHaveLength(16);
    expect(recent.at(-1)).toBe(messages.at(-1));
  });

  it("never keeps fewer than twelve messages, however long they are", () => {
    const recent = selectRecentMessages({
      messages: story(40, 10_000),
      summaryThroughMessageId: undefined,
      contextLength: CONTEXT,
      values: STARTING_VALUES,
    });
    expect(recent).toHaveLength(12);
  });

  it("starts after the last message the summary covers, so the start stays put between rewrites", () => {
    const messages = story(30, 100);
    const select = (count: number) =>
      selectRecentMessages({
        messages: messages.slice(0, count),
        summaryThroughMessageId: messages[9]!.id,
        contextLength: CONTEXT,
        values: STARTING_VALUES,
      });
    expect(select(25)[0]).toBe(messages[10]);
    expect(select(30)[0]).toBe(messages[10]);
  });

  it("retires nothing while the uncovered messages fill less than most of the budget", () => {
    expect(
      planSummaryRetirement({
        messages: story(12, 1000),
        summaryThroughMessageId: undefined,
        contextLength: CONTEXT,
        values: STARTING_VALUES,
      }),
    ).toEqual([]);
  });

  it("retires a large block of the oldest messages once they are about to leave the window", () => {
    const messages = story(14, 1000);
    const retiring = planSummaryRetirement({
      messages,
      summaryThroughMessageId: undefined,
      contextLength: CONTEXT,
      values: STARTING_VALUES,
    });
    // 14,000 characters pass 80% of the budget; half the budget holds the latest eight, so six go to the
    // summary, though the window still shows twelve.
    expect(retiring).toEqual(messages.slice(0, 6));
  });

  it("rewrites the summary in blocks of several exchanges when twelve messages nearly fill the budget", () => {
    // An 8,192-token model budgets 8,192 characters, and twelve 550-character messages fill 80% of it.
    const messages = story(200, 550);
    let summaryThroughMessageId: string | undefined;
    const blocks: number[] = [];
    for (let count = 1; count <= messages.length; count++) {
      const retiring = planSummaryRetirement({
        messages: messages.slice(0, count),
        summaryThroughMessageId,
        contextLength: 8192,
        values: STARTING_VALUES,
      });
      if (retiring.length > 0) {
        blocks.push(retiring.length);
        summaryThroughMessageId = retiring.at(-1)!.id;
      }
    }
    expect(blocks.length).toBeGreaterThan(0);
    expect(Math.min(...blocks)).toBeGreaterThanOrEqual(6);
  });

  it("still shows twelve messages after a block leaves for the summary", () => {
    const messages = story(13, 550);
    const retiring = planSummaryRetirement({
      messages,
      summaryThroughMessageId: undefined,
      contextLength: 8192,
      values: STARTING_VALUES,
    });
    const recent = selectRecentMessages({
      messages,
      summaryThroughMessageId: retiring.at(-1)?.id,
      contextLength: 8192,
      values: STARTING_VALUES,
    });
    expect(retiring.length).toBeGreaterThan(1);
    expect(recent).toHaveLength(12);
  });

  it("retires down to half the budget when more than twelve messages fit in it", () => {
    const messages = story(40, 400);
    const retiring = planSummaryRetirement({
      messages,
      summaryThroughMessageId: undefined,
      contextLength: CONTEXT,
      values: STARTING_VALUES,
    });
    // 16,000 characters: half the budget holds the latest twenty, so the oldest twenty go to the summary.
    expect(retiring).toEqual(messages.slice(0, 20));
  });
});
