/** Releases a held lock; calling it again does nothing. */
export type Release = () => void;

/** `shared` holders hold the lock together; an `exclusive` one holds it alone. */
export type LockMode = "exclusive" | "shared";

/** Lets work run in the order it asked: one piece at a time, or several together when all of them can share. */
export interface Lock {
  /**
   * Waits for every earlier holder to release, or, to share, for every earlier exclusive one, then holds the lock.
   *
   * @throws The signal's reason when it is aborted while waiting; the lock is then never held, and those who
   * asked after still wait for those who asked before.
   */
  acquire(signal?: AbortSignal, mode?: LockMode): Promise<Release>;
}

export function abortion(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let dispose = () => {};
  const promise = new Promise<never>((_resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    dispose = () => signal.removeEventListener("abort", onAbort);
  });
  return { promise, dispose };
}

/** Creates a first-come, first-served lock. */
export function createLock(): Lock {
  /** Settles once everyone who asked so far has released. */
  let tail: Promise<void> = Promise.resolve();
  /** The same up to the last exclusive holder, whom those who share wait for too. */
  let lastExclusive = tail;
  return {
    async acquire(signal, mode = "exclusive") {
      signal?.throwIfAborted();
      const earlier = tail;
      const previous = mode === "shared" ? lastExclusive : earlier;
      let release!: Release;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      // Whoever asks next waits for both: this holder's release, and everyone before, even if this one gives up.
      tail = (async () => {
        await earlier;
        await released;
      })();
      if (mode === "exclusive") {
        lastExclusive = tail;
      }
      if (!signal) {
        await previous;
        return release;
      }
      const aborted = abortion(signal);
      try {
        await Promise.race([previous, aborted.promise]);
      } catch (error) {
        release();
        throw error;
      } finally {
        aborted.dispose();
      }
      return release;
    },
  };
}
