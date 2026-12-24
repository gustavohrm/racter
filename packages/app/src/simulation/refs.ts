/*
 * The short references a prompt gives what a model may answer about, by its place in the list it is shown.
 */

/** What a model answers with to name a direction, by its place among those in force. */
export function directionRef(index: number): string {
  return `d${index + 1}`;
}

/** What a model answers with to name a grudge, by its place among those it is shown. */
export function grudgeRef(index: number): string {
  return `g${index + 1}`;
}

/** A reference as it was given, however a model wrote it, such as `d1` for "[D1]". */
export function cleanRef(ref: string): string {
  return ref.replaceAll(/[[\]\s]/g, "").toLowerCase();
}
