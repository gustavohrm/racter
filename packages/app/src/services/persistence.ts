/**
 * Asks the browser to keep this site's storage, which makes eviction less likely and is not a promise, as
 * docs/specs/stories.md#what-is-stored says.
 *
 * @remarks
 * Called once a key is saved or a story is created. It never throws and never waits for the user: the
 * browser's answer changes nothing the app does, and a browser without the API is the same as one that said no.
 */
export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistence is a request, and a refusal is an ordinary answer.
  }
}

/** Whether the browser agreed to keep this site's storage, or nothing when it has no way to say. */
export async function isStorageKept(): Promise<boolean | undefined> {
  try {
    return await navigator.storage?.persisted?.();
  } catch {
    return undefined;
  }
}
