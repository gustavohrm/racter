import { useCallback, useEffect, useState } from "react";

import { toAppError } from "../errors";

/** Something a screen reads from the browser or the provider: on its way, here, or failed with a safe message. */
export type Resource<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "failed"; message: string };

interface Outcome<T> {
  /** The read this outcome answers, so an answer to an earlier read is never shown as the current one. */
  source: () => Promise<T>;
  resource: Resource<T>;
}

/**
 * Runs a read when a screen opens, and again when asked.
 *
 * @param load - The read. Keep its identity stable, such as with `useCallback`: a new one starts a new read
 * and shows the loading state again.
 * @returns The state of the read, and a function that reads again. A reload keeps showing the last value until
 * the new one arrives, so a list does not flash empty after each change.
 *
 * @remarks A failure shows the registered message for it, never the error's own text.
 */
export function useResource<T>(load: () => Promise<T>): [Resource<T>, () => void] {
  const [outcome, setOutcome] = useState<Outcome<T> | undefined>(undefined);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    async function read() {
      try {
        const value = await load();
        if (isCurrent) {
          setOutcome({ source: load, resource: { status: "ready", value } });
        }
      } catch (error) {
        if (isCurrent) {
          setOutcome({ source: load, resource: { status: "failed", message: toAppError(error).message } });
        }
      }
    }
    void read();
    return () => {
      isCurrent = false;
    };
  }, [load, round]);

  const reload = useCallback(() => {
    setRound((current) => current + 1);
  }, []);

  const resource: Resource<T> = outcome?.source === load ? outcome.resource : { status: "loading" };
  return [resource, reload];
}
