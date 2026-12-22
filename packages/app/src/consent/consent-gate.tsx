import type { StoreDriver } from "@codenhub/store";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { toAppError } from "../errors";
import { ConsentScreen } from "./consent-screen";
import { createConsentStore } from "./consent-store";
import { DeclinedScreen } from "./declined-screen";

type Status = "loading" | "required" | "declined" | "accepted";

interface ConsentGateProps {
  /** Where the confirmation is kept: the browser's `localStorage` in the app, a memory driver in a test. */
  driver: StoreDriver;
  /** The clock the acceptance is stamped with. */
  now?: () => number;
  children: ReactNode;
}

/**
 * Shows the age gate and the disclaimer before anything else, and the children once they are accepted.
 *
 * @remarks The store answers asynchronously, so until it has, nothing is rendered: the gate never flashes
 * for someone who accepted before.
 */
export function ConsentGate({ driver, now = Date.now, children }: ConsentGateProps) {
  const store = useMemo(() => createConsentStore({ driver }), [driver]);
  const [status, setStatus] = useState<Status>("loading");
  const [failure, setFailure] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;

    async function load() {
      try {
        const hasAccepted = await store.hasAccepted();
        if (isCurrent) {
          setStatus(hasAccepted ? "accepted" : "required");
        }
      } catch (caught) {
        if (isCurrent) {
          setFailure(toAppError(caught).message);
          setStatus("required");
        }
      }
    }

    void load();
    return () => {
      isCurrent = false;
    };
  }, [store]);

  async function accept() {
    setIsSaving(true);
    setFailure(undefined);
    try {
      await store.accept(now());
      setStatus("accepted");
    } catch (caught) {
      setFailure(toAppError(caught).message);
    } finally {
      setIsSaving(false);
    }
  }

  if (status === "loading") {
    return null;
  }
  if (status === "accepted") {
    return children;
  }
  if (status === "declined") {
    return <DeclinedScreen onBack={() => setStatus("required")} />;
  }
  return (
    <ConsentScreen
      failure={failure}
      isSaving={isSaving}
      onAccept={() => void accept()}
      onDecline={() => setStatus("declined")}
    />
  );
}
