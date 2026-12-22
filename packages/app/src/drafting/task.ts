import type { ModelInfo, TextProvider } from "../ai/types";

/** One text a draft consists of: a field's whole text, or a part of something larger, such as a character's name. */
export interface DraftPart<K extends string> {
  id: K;
  /** What the author knows it as. A draft of a single part goes without. */
  label?: string;
}

export type DraftTexts<K extends string> = Readonly<Partial<Record<K, string>>>;

/** What one draft is asked with. */
export interface DraftAsk<K extends string> {
  /** What the author wrote before the first draft: rough notes in a field, or an idea. */
  notes: string;
  /** The version to write again and what to change about it, or a different take when `change` is empty. */
  previous?: { texts: DraftTexts<K>; change: string };
}

export interface DraftTools {
  provider: TextProvider;
  model: ModelInfo;
  signal: AbortSignal;
}

/**
 * Something the model can write: which texts it consists of, and how to ask for them.
 *
 * @remarks It is all the draft dialog knows about what it shows, so a new thing to draft is a new task, not a new
 * dialog.
 */
export interface DraftTask<K extends string> {
  parts: readonly DraftPart<K>[];
  /**
   * Asks the model for every part.
   *
   * @param onTexts - Called with what has arrived so far, by a task that can show it early.
   * @returns The texts, and whether the provider's content filter ended them early.
   * @throws The provider's `ProviderError`, also when the signal is aborted.
   */
  write: (
    ask: DraftAsk<K>,
    tools: DraftTools,
    onTexts: (texts: DraftTexts<K>) => void,
  ) => Promise<{ texts: DraftTexts<K>; isFiltered: boolean }>;
}
