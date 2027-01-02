/** What a story operation found wrong with the story itself, rather than with a provider, storage, or the embedder. */
export const SIMULATION_ERROR_CODES = [
  /** The story, its character, or its persona no longer exists, such as after a delete in another tab. */
  "simulation.story-missing",
  /** The message or memory entry named does not exist in the story. */
  "simulation.not-found",
  /** There is no failed reply to retry: the latest message is not the user's. */
  "simulation.nothing-to-retry",
  /** There is no reply to write again: no character has replied since the user's last message. */
  "simulation.nothing-to-regenerate",
  /** The message or correction does not fit what storage keeps, such as a message over its length. */
  "simulation.invalid-input",
  /** A character has as many pinned memories as they can, and would get one more. */
  "simulation.too-many-pins",
  /** What a character has pinned does not fit the model beside the rest of the story, and would without it. */
  "simulation.pins-too-long",
] as const;
export type SimulationErrorCode = (typeof SIMULATION_ERROR_CODES)[number];

/**
 * A story operation that cannot go ahead because of the state of the story.
 *
 * @remarks
 * Its message is fixed per code and never holds story text. `field` names where a correction failed, as a path
 * such as `present[2]`, never the value found there.
 */
export class SimulationError extends Error {
  override readonly name = "SimulationError";
  readonly code: SimulationErrorCode;
  readonly field: string | undefined;

  constructor(code: SimulationErrorCode, options: { field?: string } = {}) {
    super(`The story operation could not go ahead: ${code}`);
    this.code = code;
    this.field = options.field;
  }
}
