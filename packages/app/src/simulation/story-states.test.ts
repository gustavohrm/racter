import { describe, expect, it } from "vitest";

import { createStoryStates } from "./story-states";

describe("story states", () => {
  it("gives everyone who holds a story the same state", () => {
    const states = createStoryStates(() => ({}), String);

    const first = states.enter("A");
    const second = states.enter("A");

    expect(second).toBe(first);
    expect(states.enter("B")).not.toBe(first);
  });

  it("keeps a story's state while anyone still holds it", () => {
    const states = createStoryStates(() => ({}), String);
    const first = states.enter("A");
    states.enter("A");

    states.leave("A");

    expect(states.peek("A")).toBe(first);
    expect(states.enter("A")).toBe(first);
  });

  it("releases a story's state once the last holder leaves, and starts afresh after", () => {
    const states = createStoryStates(() => ({}), String);
    const first = states.enter("A");

    states.leave("A");

    expect(states.peek("A")).toBeUndefined();
    expect(states.size).toBe(0);
    expect(states.enter("A")).not.toBe(first);
  });

  it("ignores a leave from a story nobody holds", () => {
    const states = createStoryStates(() => ({}), String);
    states.leave("A");
    const first = states.enter("A");

    states.leave("B");

    expect(states.peek("A")).toBe(first);
  });
});
