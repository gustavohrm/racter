import type { Embedding } from "../memory/schema";
import type { SearchableEntry } from "./fold";
import { createTermIndex } from "./text-search";

/*
 * How recalled memories are ranked, as docs/specs/simulation.md#recall describes: each query is searched by
 * meaning and by words, the result lists are merged, and the matches are ranked by relevance, importance, and
 * how recent they are. The weights are judgment, like the starting values, and the evaluation can revise them.
 */

/** Reciprocal rank fusion's damping: how much the first place in one list outweighs the tenth. */
const FUSION_DAMPING = 60;
/**
 * How many of the model's queries the latest message counts as. The model's queries follow what matters to the
 * character and miss what the message plainly asks, which the message's own words find.
 */
export const LATEST_MESSAGE_WEIGHT = 3;
/** A match by meaning counts only from this similarity up; below it, any two sentences are this close. */
const MIN_SIMILARITY = 0.25;
const RELEVANCE_WEIGHT = 0.6;
const IMPORTANCE_WEIGHT = 0.25;
const RECENCY_WEIGHT = 0.15;
/** A memory this many messages old counts half as recent as one from the latest message. */
const RECENCY_HALF_LIFE_MESSAGES = 100;
/** Facts and beliefs carry no importance of their own, so they rank as a middling and a weighty episode. */
const FACT_IMPORTANCE = 3;
const BELIEF_IMPORTANCE = 4;
const MAX_IMPORTANCE = 5;
/**
 * How many of each list's first matches are kept for the places the score does not fill. Merging the lists makes a
 * first place barely outweigh a tenth, so without this, the one memory a query found first can lose every place to
 * recent, weightier memories another query found.
 */
const BEST_MATCHES_KEPT = 2;

/** A memory Recall found, with what ranked it. */
export interface RankedMemory {
  item: SearchableEntry;
  /** From 0 to 1: how well it matched the queries, relative to the best match. */
  relevance: number;
  /** The combined rank: relevance, importance, and recency. */
  score: number;
}

export interface RankMemoriesInput {
  items: readonly SearchableEntry[];
  queries: readonly string[];
  /** One weight per query, by which its lists count in the merge; each query counts once when absent. */
  weights?: readonly number[];
  /** One vector per query, from `embedderModel`, or none when the embedder could not run. */
  queryVectors: readonly Float32Array[] | undefined;
  embedderModel: string;
  /** The story's message ids, oldest first, to tell how recent each memory is. */
  messageIds: readonly string[];
  limit: number;
}

/** The vector stored with an entry, when the current embedding model computed it. */
export function usableEmbedding(embedding: Embedding | undefined, model: string): readonly number[] | undefined {
  return embedding && embedding.model === model ? embedding.vector : undefined;
}

function dot(a: readonly number[], b: Float32Array): number {
  if (a.length !== b.length) {
    return 0;
  }
  let total = 0;
  for (let index = 0; index < a.length; index++) {
    total += a[index]! * b[index]!;
  }
  return total;
}

function importanceOf(item: SearchableEntry): number {
  switch (item.entry.kind) {
    case "episode":
      return item.entry.importance;
    case "fact":
      return FACT_IMPORTANCE;
    case "belief":
      return BELIEF_IMPORTANCE;
  }
}

function anchorOf(item: SearchableEntry): string {
  return item.entry.kind === "episode"
    ? (item.entry.messageIds.at(-1) ?? item.firstAfterMessageId)
    : item.version.afterMessageId;
}

/**
 * How many messages came after each anchor. Message ids sort in the order they were written, so an anchor whose
 * message is gone, such as one deleted since, is placed by binary search where it stood.
 */
function createRecency(messageIds: readonly string[]): (item: SearchableEntry) => number {
  const ids = [...messageIds];
  const positions = new Map(ids.map((id, index) => [id, index]));
  const countAfter = (anchor: string): number => {
    const position = positions.get(anchor);
    if (position !== undefined) {
      return ids.length - position - 1;
    }
    let low = 0;
    let high = ids.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (ids[middle]! > anchor) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    return ids.length - low;
  };
  return (item) => 0.5 ** (countAfter(anchorOf(item)) / RECENCY_HALF_LIFE_MESSAGES);
}

/** The positions of the matching items, best first; only items with a positive score match. */
function rankedPositions(scores: readonly number[]): number[] {
  return scores
    .map((score, index) => ({ score, index }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ index }) => index);
}

/**
 * Ranks memories for a set of queries, and returns the best few.
 *
 * @remarks
 * Every query makes two lists: the items whose vectors are close to the query's, and the items that share its
 * rarer words. The lists are merged by reciprocal rank fusion, so an item first in any list ranks well, and one
 * found by several queries or both searches ranks better. The best scores take half the places, and each
 * list's first matches that the score left out take the rest first. An item no list found is never recalled, however
 * important. A fact is found by any of its values, current or earlier, and ranks by the best of them. Ties keep the
 * order the items were given in.
 */
export function rankMemories(input: RankMemoriesInput): RankedMemory[] {
  const { items, queries, weights, queryVectors, embedderModel, messageIds, limit } = input;
  if (items.length === 0 || queries.length === 0 || limit <= 0) {
    return [];
  }
  // Each value an item can be found by, with the item it belongs to: its current one, and a fact's earlier ones.
  const values = items.flatMap((item, owner) => [
    { owner, text: item.entry.text, embedding: item.version.embedding },
    ...("earlier" in item ? item.earlier.map(({ text, embedding }) => ({ owner, text, embedding })) : []),
  ]);
  const termIndex = createTermIndex(values.map(({ text }) => text));
  const vectors = values.map(({ embedding }) => usableEmbedding(embedding, embedderModel));
  /** An item's score in one list is its best value's. */
  const byItem = (scores: readonly number[]) => {
    const best = Array.from({ length: items.length }, () => 0);
    scores.forEach((score, index) => {
      const { owner } = values[index]!;
      best[owner] = Math.max(best[owner]!, score);
    });
    return best;
  };
  const fused = Array.from({ length: items.length }, () => 0);
  const bestMatches = new Set<number>();
  const addList = (positions: readonly number[], weight: number) => {
    positions.forEach((position, rank) => {
      fused[position]! += weight / (FUSION_DAMPING + rank + 1);
    });
    positions.slice(0, BEST_MATCHES_KEPT).forEach((position) => bestMatches.add(position));
  };
  queries.forEach((query, queryIndex) => {
    const weight = weights?.[queryIndex] ?? 1;
    addList(rankedPositions(byItem(termIndex.score(query))), weight);
    const queryVector = queryVectors?.[queryIndex];
    if (queryVector) {
      addList(
        rankedPositions(
          byItem(
            vectors.map((vector) => {
              const similarity = vector ? dot(vector, queryVector) : 0;
              return similarity >= MIN_SIMILARITY ? similarity : 0;
            }),
          ),
        ),
        weight,
      );
    }
  });
  const best = Math.max(...fused);
  if (best === 0) {
    return [];
  }
  const recencyOf = createRecency(messageIds);
  const ranked = items
    .flatMap((item, index) => {
      const relevance = fused[index]! / best;
      if (relevance === 0) {
        return [];
      }
      const importance = (importanceOf(item) - 1) / (MAX_IMPORTANCE - 1);
      const score = RELEVANCE_WEIGHT * relevance + IMPORTANCE_WEIGHT * importance + RECENCY_WEIGHT * recencyOf(item);
      return [{ item, relevance, score, index }];
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  // The best scores take the first half of the places; the lists' best matches the score left out take the rest
  // first, best score first, and the score fills what they leave.
  const chosen = new Set(ranked.slice(0, limit - Math.floor(limit / 2)));
  for (const candidate of [...ranked.filter(({ index }) => bestMatches.has(index)), ...ranked]) {
    if (chosen.size >= limit) {
      break;
    }
    chosen.add(candidate);
  }
  return ranked
    .filter((candidate) => chosen.has(candidate))
    .map(({ item, relevance, score }) => ({ item, relevance, score }));
}
