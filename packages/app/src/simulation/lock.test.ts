import { describe, expect, it } from "vitest";

import { createLock } from "./lock";

/** Lets every promise already settled run what waits on it. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function track() {
  const lock = createLock();
  const held: string[] = [];
  const releases = new Map<string, () => void>();
  const ask = async (name: string, mode?: "shared" | "exclusive", signal?: AbortSignal) => {
    try {
      releases.set(name, await lock.acquire(signal, mode));
      held.push(name);
    } catch {
      // Given up on: it never holds the lock, which is what the tests look at.
    }
  };
  return { ask, held, release: (name: string) => releases.get(name)!() };
}

describe("createLock", () => {
  it("lets shared holders in together, and an exclusive one only after them all", async () => {
    const { ask, held, release } = track();
    void ask("a", "shared");
    void ask("b", "shared");
    void ask("edit");
    await settle();
    expect(held).toEqual(["a", "b"]);

    release("a");
    await settle();
    expect(held).toEqual(["a", "b"]);

    release("b");
    await settle();
    expect(held).toEqual(["a", "b", "edit"]);
  });

  it("keeps a shared holder behind the exclusive one that asked first", async () => {
    const { ask, held, release } = track();
    void ask("a", "shared");
    void ask("edit");
    void ask("b", "shared");
    await settle();
    expect(held).toEqual(["a"]);

    release("a");
    await settle();
    expect(held).toEqual(["a", "edit"]);

    release("edit");
    await settle();
    expect(held).toEqual(["a", "edit", "b"]);
  });

  it("lets those behind it in when an exclusive one gives up", async () => {
    const { ask, held, release } = track();
    const controller = new AbortController();
    void ask("a", "shared");
    void ask("edit", "exclusive", controller.signal);
    void ask("b", "shared");
    await settle();
    controller.abort();
    release("a");
    await settle();

    expect(held).toEqual(["a", "b"]);
  });
});
