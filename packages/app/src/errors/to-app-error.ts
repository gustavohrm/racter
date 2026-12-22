import { createAppError } from "@codenhub/error";
import type { AppError, AppErrorOptions } from "@codenhub/error";

import { t } from "../i18n";

/**
 * The options every normalization of a caught value uses: whatever is not a registered code becomes this
 * message, because an error's own text, from a provider especially, can quote the request.
 */
export function appErrorOptions(): AppErrorOptions {
  return { fallbackMessage: t("errors.unknown") };
}

/**
 * Turns anything caught into an `AppError` whose message is safe to show.
 *
 * @param caught - What a `catch` clause received, of any type.
 * @returns The registered message for a known code, or the generic one for a foreign or unregistered error,
 * never the original error's own text. The original stays on `originalError`, for the console.
 */
export function toAppError(caught: unknown): AppError {
  return createAppError(caught, appErrorOptions());
}
