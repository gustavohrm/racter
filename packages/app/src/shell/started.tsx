import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { startApp } from "./start-app";

/**
 * Renders its children once `startApp` has finished, so nothing translates before the dictionary is loaded.
 *
 * @remarks It waits in an effect, not with `use`, because React cannot resume a first `use` of a promise that
 * a test renders inside a synchronous `act`: the screen would stay empty.
 */
export function Started({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let current = true;
    async function wait() {
      await startApp();
      if (current) {
        setReady(true);
      }
    }
    void wait();
    return () => {
      current = false;
    };
  }, []);

  return ready ? children : null;
}
