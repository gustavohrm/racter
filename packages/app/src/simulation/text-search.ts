/*
 * Search by words, for names and other exact terms that a search by meaning can miss: BM25, the ranking
 * function most full-text search engines start from, over plain tokens. It is small enough to test by hand.
 */

/** BM25's term-frequency saturation: how quickly repeating a word stops adding to a score. */
const BM25_K1 = 1.2;
/** BM25's length normalisation: how much a long text is penalised for holding more words. */
const BM25_B = 0.75;

const WORD = /[\p{L}\p{N}]+/gu;
const MARKS = /\p{M}+/gu;

// Words so common that matching one says nothing about what a text is about. English only, like the model.
const STOP_WORDS = new Set([
  "a",
  "about",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "him",
  "his",
  "i",
  "in",
  "is",
  "it",
  "its",
  "me",
  "my",
  "of",
  "on",
  "or",
  "she",
  "so",
  "that",
  "the",
  "their",
  "them",
  "they",
  "this",
  "to",
  "was",
  "we",
  "were",
  "what",
  "when",
  "who",
  "with",
  "you",
  "your",
]);

/**
 * Splits text into the words search compares: lowercase, without accents, so `José` finds `jose`, and
 * without the most common English words.
 */
export function tokenize(text: string): string[] {
  const folded = text.normalize("NFKD").replace(MARKS, "").toLowerCase();
  return (folded.match(WORD) ?? []).filter((word) => !STOP_WORDS.has(word));
}

/** Scores texts against a query by the words they share. */
export interface TermIndex {
  /**
   * One score per text, in the order the texts were given: 0 for a text that shares no word with the query,
   * and more for one that shares more of its rarer words.
   */
  score(query: string): number[];
}

/** Builds a BM25 index over the texts, which are tokenised once. */
export function createTermIndex(texts: readonly string[]): TermIndex {
  const documents = texts.map((text) => {
    const frequencies = new Map<string, number>();
    const words = tokenize(text);
    for (const word of words) {
      frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
    }
    return { frequencies, length: words.length };
  });
  const documentFrequency = new Map<string, number>();
  for (const { frequencies } of documents) {
    for (const word of frequencies.keys()) {
      documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
    }
  }
  const count = documents.length;
  const averageLength = count === 0 ? 0 : documents.reduce((sum, { length }) => sum + length, 0) / count;

  return {
    score(query) {
      const words = [...new Set(tokenize(query))];
      return documents.map(({ frequencies, length }) => {
        let total = 0;
        for (const word of words) {
          const frequency = frequencies.get(word);
          if (!frequency) {
            continue;
          }
          const containing = documentFrequency.get(word)!;
          const idf = Math.log(1 + (count - containing + 0.5) / (containing + 0.5));
          const lengthRatio = averageLength === 0 ? 1 : length / averageLength;
          total += (idf * frequency * (BM25_K1 + 1)) / (frequency + BM25_K1 * (1 - BM25_B + BM25_B * lengthRatio));
        }
        return total;
      });
    },
  };
}
