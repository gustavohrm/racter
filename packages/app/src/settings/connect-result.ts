/** How coming back from OpenRouter ended, handed to Settings through the router so it can say so. */
export type ConnectResult =
  | { status: "saved" }
  | { status: "incomplete" }
  /** `message` is a registered, safe message, never the error's own text. */
  | { status: "failed"; message: string };

/**
 * Reads a connect result out of the router's navigation state.
 *
 * @param state - `location.state`, which is whatever the previous screen put there.
 * @returns The result, or `undefined` when the state holds none.
 */
export function readConnectResult(state: unknown): ConnectResult | undefined {
  if (typeof state !== "object" || state === null || !("connect" in state)) {
    return undefined;
  }
  const connect = state.connect;
  if (typeof connect !== "object" || connect === null || !("status" in connect)) {
    return undefined;
  }
  if (connect.status === "saved" || connect.status === "incomplete") {
    return { status: connect.status };
  }
  if (connect.status === "failed" && "message" in connect && typeof connect.message === "string") {
    return { status: "failed", message: connect.message };
  }
  return undefined;
}
