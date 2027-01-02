import { getErrorRegistry } from "@codenhub/error";
import type { ErrorFeedback } from "@codenhub/error";
import { storeErrors } from "@codenhub/store";

import { BLOCKED_CODE, NO_KEY_CODE, PROVIDER_ERROR_KINDS } from "../ai/types";
import type { ProviderErrorKind } from "../ai/types";
import { BACKUP_ERROR_CODES, BACKUP_MAX_BYTES } from "../backup";
import type { BackupErrorCode } from "../backup";
import { t } from "../i18n";
import { PINS_MAX } from "../memory/pins";
import { SIMULATION_ERROR_CODES } from "../simulation/errors";
import type { SimulationErrorCode } from "../simulation/errors";
import { STORAGE_ERROR_CODES } from "../storage/errors";
import type { StorageErrorCode } from "../storage/errors";

/*
 * Whether repeating the failed call is safe, which is what `isRetryable` means: it says nothing about whether
 * a retry will work. A reply that failed is only text and a bill, even one that may have run, so asking again
 * is safe for every provider failure but `aborted`, the user's own stop, which nobody retries. Every write to
 * the browser's storage replaces a whole record, so repeating one is safe; a full storage fails the same way
 * again, and an invalid value stays invalid.
 */
const PROVIDER_FAILURES: Record<ProviderErrorKind, { message: () => string; isRetryable: boolean }> = {
  auth: { message: () => t("errors.provider.auth"), isRetryable: true },
  quota: { message: () => t("errors.provider.quota"), isRetryable: true },
  "rate-limit": { message: () => t("errors.provider.rateLimit"), isRetryable: true },
  network: { message: () => t("errors.provider.network"), isRetryable: true },
  unavailable: { message: () => t("errors.provider.unavailable"), isRetryable: true },
  "invalid-request": { message: () => t("errors.provider.invalidRequest"), isRetryable: true },
  "invalid-output": { message: () => t("errors.provider.invalidOutput"), isRetryable: true },
  aborted: { message: () => t("errors.provider.aborted"), isRetryable: false },
  unknown: { message: () => t("errors.provider.providerUnknown"), isRetryable: true },
};

/** The store's codes, by what the browser did. A code the store adds later keeps the package's own message. */
const STORE_FAILURES: Record<string, { message: () => string; isRetryable: boolean }> = {
  "store.read_failed": { message: () => t("errors.store.readFailed"), isRetryable: true },
  "store.write_failed": { message: () => t("errors.store.writeFailed"), isRetryable: true },
  "store.quota_exceeded": { message: () => t("errors.store.quotaExceeded"), isRetryable: false },
  "store.invalid_value": { message: () => t("errors.store.invalidValue"), isRetryable: false },
};

/** What storage found wrong with all it holds. Only another version of the app can read it, never a retry. */
const STORAGE_FAILURES: Record<StorageErrorCode, () => string> = {
  "storage.newer-format": () => t("errors.storage.newerFormat"),
};

const BACKUP_LIMIT = { max: BACKUP_MAX_BYTES / 1024 / 1024 };

/** What is wrong with a file somebody exports or imports. The same file fails the same way again. */
const BACKUP_FAILURES: Record<BackupErrorCode, () => string> = {
  "backup.export-too-large": () => t("errors.backup.exportTooLarge", BACKUP_LIMIT),
  "backup.too-large": () => t("errors.backup.tooLarge", BACKUP_LIMIT),
  "backup.unreadable": () => t("errors.backup.unreadable"),
  "backup.newer-format": () => t("errors.backup.newerFormat"),
};

/**
 * What a story operation found wrong with the story itself. None of these is fixed by asking again: the story,
 * the message, or the text is what it is until the user changes something.
 */
const SIMULATION_FAILURES: Record<SimulationErrorCode, () => string> = {
  "simulation.story-missing": () => t("errors.simulation.storyMissing"),
  "simulation.not-found": () => t("errors.simulation.notFound"),
  "simulation.nothing-to-retry": () => t("errors.simulation.nothingToRetry"),
  "simulation.nothing-to-regenerate": () => t("errors.simulation.nothingToRegenerate"),
  "simulation.invalid-input": () => t("errors.simulation.invalidInput"),
  "simulation.too-many-pins": () => t("errors.simulation.tooManyPins", { limit: PINS_MAX }),
  "simulation.pins-too-long": () => t("errors.simulation.pinsTooLong"),
};

/**
 * Registers every failure code the interface can show, once, at startup, in `@codenhub/error`'s global
 * registry: the provider's, the store's, storage's, the backup's, the embedder's, and the story engine's. An error whose code is not registered
 * here reaches the screen as a generic message, never as its own text.
 *
 * @remarks The messages are read from the dictionary now, so `i18n.init()` must have finished. Calling it
 * again replaces each entry with the same one.
 */
export function registerErrors(): void {
  const { codes } = getErrorRegistry();

  for (const kind of PROVIDER_ERROR_KINDS) {
    const { message, isRetryable } = PROVIDER_FAILURES[kind];
    codes.add(`provider.${kind}`, { message: message(), source: "provider", isRetryable });
  }

  codes.add(BLOCKED_CODE, { message: t("errors.provider.blocked"), source: "provider", isRetryable: true });
  codes.add(NO_KEY_CODE, { message: t("errors.provider.noKey"), source: "provider", isRetryable: true });

  for (const [code, feedback] of Object.entries(storeErrors)) {
    codes.add(code, feedback as ErrorFeedback);
  }
  for (const [code, { message, isRetryable }] of Object.entries(STORE_FAILURES)) {
    codes.add(code, { message: message(), source: "store", isRetryable });
  }

  for (const code of STORAGE_ERROR_CODES) {
    codes.add(code, { message: STORAGE_FAILURES[code](), source: "storage", isRetryable: false });
  }

  for (const code of BACKUP_ERROR_CODES) {
    codes.add(code, { message: BACKUP_FAILURES[code](), source: "backup", isRetryable: false });
  }

  for (const code of SIMULATION_ERROR_CODES) {
    codes.add(code, { message: SIMULATION_FAILURES[code](), source: "simulation", isRetryable: false });
  }

  codes.add("embedder.failed", { message: t("errors.embedder.failed"), source: "embedder", isRetryable: true });
}
