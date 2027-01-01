import { useEffect, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useServices } from "../services";
import { SimulationError } from "../simulation";
import type { BranchRef } from "../stories/schema";

export interface ModelSwitch {
  /** The model chosen, while the change waits for a reply being written, and `undefined` otherwise. */
  pendingId: string | undefined;
  /** The model the story was last moved to on this screen. */
  doneId: string | undefined;
  /** Moves the story to a model. Choosing the one it plays on gives up a change that is still waiting. */
  switchTo: (modelId: string) => Promise<void>;
}

/**
 * Moves a branch of a story to another model.
 *
 * @param options - The branch, the model it plays on, and what to do with the model it is on after a change and
 * with the message of one that failed.
 *
 * @remarks The change waits for the reply being written, which finishes on the model it began with. A newer choice
 * replaces one that is waiting, and leaving the screen gives it up.
 */
export function useModelSwitch({
  branch,
  modelId,
  onSwitched,
  onProblem,
}: {
  branch: BranchRef;
  modelId: string;
  onSwitched: (modelId: string) => void;
  onProblem: (message: string | undefined) => void;
}): ModelSwitch {
  const { engine, preferences, storage } = useServices();
  const [pendingId, setPendingId] = useState<string | undefined>(undefined);
  const [doneId, setDoneId] = useState<string | undefined>(undefined);
  const own = useRef<AbortController | undefined>(undefined);

  useEffect(
    () => () => {
      own.current?.abort();
    },
    [],
  );

  async function switchTo(chosen: string) {
    own.current?.abort();
    setPendingId(undefined);
    onProblem(undefined);
    if (chosen === modelId) {
      return;
    }
    const controller = new AbortController();
    own.current = controller;
    setPendingId(chosen);
    try {
      await engine.switchModel(branch, chosen, controller.signal);
      const stored = await storage.branches.getStory(branch);
      if (!stored) {
        throw new SimulationError("simulation.story-missing");
      }
      if (own.current === controller) {
        onSwitched(stored.modelId);
        setDoneId(stored.modelId);
      }
      // The story is on the new model now; failing to remember it for the next story does not undo that.
      await preferences.setNextModelId(stored.modelId);
    } catch (error) {
      if (!controller.signal.aborted) {
        onProblem(toAppError(error).message);
      }
    } finally {
      if (own.current === controller) {
        setPendingId(undefined);
      }
    }
  }

  return { pendingId, doneId, switchTo };
}
