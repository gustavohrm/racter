import { createStore, StoreError } from "@codenhub/store";
import type { StoreDriver } from "@codenhub/store";
import { number, object } from "@codenhub/validation";

const ACCEPTANCE_KEY = "acceptance";

/** The one record the store keeps: when the age was confirmed and the disclaimer accepted. */
const AcceptanceSchema = object({ acceptedAt: number({ int: true, min: 0 }) });

/** Reads and records the confirmation docs/specs/content.md asks for, in the browser and nowhere else. */
export interface ConsentStore {
  /**
   * Whether the browser holds a valid acceptance.
   *
   * @returns `false` when none is stored, when the stored record is not a valid one, and when the storage
   * cannot be read, so the gate is asked again and a damaged record is replaced by the next acceptance.
   */
  hasAccepted(): Promise<boolean>;
  /** Stores the acceptance at the given time, in milliseconds since the epoch. Rejects with a `StoreError` when the browser refuses it. */
  accept(acceptedAt: number): Promise<void>;
}

/** Keeps the consent record on `driver`, under `racter:consent:`. */
export function createConsentStore({ driver }: { driver: StoreDriver }): ConsentStore {
  const store = createStore({ driver, prefix: "racter:consent:", schema: AcceptanceSchema });

  return {
    async hasAccepted() {
      try {
        return (await store.get(ACCEPTANCE_KEY)) !== undefined;
      } catch (error) {
        if (error instanceof StoreError) {
          return false;
        }
        throw error;
      }
    },
    async accept(acceptedAt) {
      await store.set(ACCEPTANCE_KEY, { acceptedAt });
    },
  };
}
