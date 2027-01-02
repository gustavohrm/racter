/*
 * The starting values docs/specs/simulation.md#starting-values lists, chosen by judgment and not yet measured.
 * Each is one named constant, so a run of the evaluation can vary it through `SimulationValues` and a settled
 * value replaces it here, in one place.
 */

/** The share of the model's context window the recent messages may fill. */
export const RECENT_MESSAGES_CONTEXT_SHARE = 0.25;

/** The share of the context window kept for what a reply brings in on its way, when what is pinned is measured. */
export const CONTEXT_RESERVE_SHARE = 0.25;

/** How many characters count as one token when the recent messages are measured. */
export const CHARACTERS_PER_TOKEN = 4;

/** The recent messages never number fewer than this, however long they are. */
export const MIN_RECENT_MESSAGES = 12;

/** How far a relationship level moves at most, in steps, per reply. */
export const MAX_RELATIONSHIP_CHANGE = 1;

/** After this many replies in a row with no change proposed for a level, it moves one step toward temperament. */
export const DRIFT_AFTER_QUIET_REPLIES = 6;

/** The same for a level at either end of its scale, so an extreme passes sooner than what leads to it. */
export const DRIFT_FROM_END_AFTER_QUIET_REPLIES = 2;

/** Beliefs are written and revised once every this many replies. */
export const BELIEF_REVISION_INTERVAL = 5;

/** Recall writes at most this many queries. */
export const MAX_RECALL_QUERIES = 4;

/** How many of the best matches reach Appraise. */
export const RECALLED_MEMORIES = 10;

/*
 * What one reflection may add at most, of each kind. A revision of a known fact or intention is not counted:
 * it adds no entry. Reflect keeps the first of each kind up to its limit and drops the rest.
 */

/** At most this many episodes per reflection. */
export const MAX_NEW_EPISODES = 3;

/** At most this many new facts per reflection. */
export const MAX_NEW_FACTS = 3;

/** At most this many new intentions per reflection. */
export const MAX_NEW_INTENTIONS = 2;

/** At most this many new grudges per reply, or per reflection on what a quiet character heard. */
export const MAX_NEW_GRUDGES = 1;

/** At most this many messages from characters in a row, in a story that says nothing about it. */
export const MAX_ROUND_MESSAGES = 3;

/** Turn reads this many of the latest messages. */
export const TURN_MESSAGES = 12;

/** A character who has heard more messages than this since their last reflection reflects before answering. */
export const MAX_QUIET_MESSAGES = 12;

/** How many times Check sends an appraisal back at most. */
export const MAX_APPRAISAL_REVISIONS = 1;

/**
 * The values above, as one object a run can override part of.
 *
 * @remarks
 * `createStoryEngine` takes a `Partial<SimulationValues>`; whatever a run leaves out keeps the value above.
 */
export interface SimulationValues {
  recentMessagesContextShare: number;
  charactersPerToken: number;
  minRecentMessages: number;
  maxRelationshipChange: number;
  driftAfterQuietReplies: number;
  driftFromEndAfterQuietReplies: number;
  beliefRevisionInterval: number;
  maxRecallQueries: number;
  recalledMemories: number;
  maxNewEpisodes: number;
  maxNewFacts: number;
  maxNewIntentions: number;
  maxNewGrudges: number;
  maxRoundMessages: number;
  turnMessages: number;
  maxQuietMessages: number;
  maxAppraisalRevisions: number;
}

/** The starting values, as the engine uses them unless a run overrides them. */
export const STARTING_VALUES: Readonly<SimulationValues> = Object.freeze({
  recentMessagesContextShare: RECENT_MESSAGES_CONTEXT_SHARE,
  charactersPerToken: CHARACTERS_PER_TOKEN,
  minRecentMessages: MIN_RECENT_MESSAGES,
  maxRelationshipChange: MAX_RELATIONSHIP_CHANGE,
  driftAfterQuietReplies: DRIFT_AFTER_QUIET_REPLIES,
  driftFromEndAfterQuietReplies: DRIFT_FROM_END_AFTER_QUIET_REPLIES,
  beliefRevisionInterval: BELIEF_REVISION_INTERVAL,
  maxRecallQueries: MAX_RECALL_QUERIES,
  recalledMemories: RECALLED_MEMORIES,
  maxNewEpisodes: MAX_NEW_EPISODES,
  maxNewFacts: MAX_NEW_FACTS,
  maxNewIntentions: MAX_NEW_INTENTIONS,
  maxNewGrudges: MAX_NEW_GRUDGES,
  maxRoundMessages: MAX_ROUND_MESSAGES,
  turnMessages: TURN_MESSAGES,
  maxQuietMessages: MAX_QUIET_MESSAGES,
  maxAppraisalRevisions: MAX_APPRAISAL_REVISIONS,
});

/*
 * Values the engine needs that the spec does not name. They are engineering bounds rather than questions for
 * the evaluation, so they stay out of `SimulationValues`.
 */

/** The summary is rewritten once the messages it does not cover fill this share of the recent-message budget. */
export const SUMMARY_TRIGGER_SHARE = 0.8;

/** A summary rewrite retires the oldest messages until those left fill at most this share of the budget. */
export const SUMMARY_KEEP_SHARE = 0.5;

/**
 * After a summary rewrite fails, the summary is asked for again only this many replies later, so a model that
 * cannot write one costs a failed request every few replies rather than on every one.
 */
export const SUMMARY_RETRY_REPLIES = 5;

/** How many of the best recalled episodes bring the messages they came from, when those left the recent ones. */
export const RECALLED_EPISODES_WITH_SOURCES = 2;

/** At most this many characters of each source message travel with a recalled episode. */
export const RECALLED_SOURCE_CHARACTERS = 600;

/** A recalled fact brings at most this many of its earlier values, the latest ones. */
export const RECALLED_EARLIER_VALUES = 3;

/** A direction brings at most this many of its earlier versions, the latest ones. */
export const DIRECTION_EARLIER_VERSIONS = 2;

/** At most this many tool calls during one appraisal. */
export const MAX_APPRAISAL_TOOL_CALLS = 3;

/** A tool's answer holds at most this many characters. */
export const MAX_TOOL_OUTPUT_CHARACTERS = 4000;

/** A tool returns at most this many messages or episodes. */
export const MAX_TOOL_RESULTS = 8;

/** At most this many characters of each message a tool returns. */
export const TOOL_MESSAGE_CHARACTERS = 500;

/** The messages from characters in a row in a story the user set to one answer each time, or to a lot. */
export const ONCE_ROUND_MESSAGES = 1;
export const LOT_ROUND_MESSAGES = 6;

/** Turn sees the end of each message, at most this many characters of it: who it turns to is usually there. */
export const TURN_MESSAGE_CHARACTERS = 2000;

/**
 * Check and Reflect see at most this many facts, Reflect this many open intentions, and every step this many
 * grudges that are not forgiven: the latest written.
 */
export const MAX_ENTRIES_SHOWN = 40;

/** The steps that can open a grudge again see this many forgiven ones, the latest written. */
export const FORGIVEN_GRUDGES_SHOWN = 5;
