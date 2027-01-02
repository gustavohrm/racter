import { flatten } from "../ui/excerpt";

/*
 * Finding words in what was said, and quoting the part that has them. Case, accents, and the marks around an action
 * do not count, so `jose` finds `*José*`, and a word is found from its first letters on, as it is typed.
 */

const MARKS = /\p{M}+/gu;

/** Folds letters to what they are compared by. Going through upper case makes one of `ß` and `ss`, and of `ς` and `σ`. */
function fold(text: string): string {
  return text.normalize("NFKD").replace(MARKS, "").toUpperCase().toLowerCase().replaceAll("ς", "σ");
}

/** A text as {@link hasWords} reads it. */
export function foldWords(text: string): string {
  return fold(flatten(text));
}

/** The words of a search, folded; none when it holds nothing to look for. */
export function splitWords(query: string): string[] {
  return foldWords(query).split(/\s+/).filter(Boolean);
}

/** Whether a folded text holds every word, in any order. */
export function hasWords(folded: string, words: readonly string[]): boolean {
  return words.every((word) => folded.includes(word));
}

/** A part of a quote, which is one of the words looked for, or what stands between them. */
export interface QuotePiece {
  text: string;
  isFound: boolean;
}

/** How much of a quote cut at its start comes before the first word found. */
const LEAD_SHARE = 1 / 4;

/** Quotes up to `max` characters of a text around the first word found in it, or from its start when none is. */
export function quoteAround(text: string, words: readonly string[], max: number): QuotePiece[] {
  const letters = Array.from(flatten(text));
  const found = findLetters(letters, words);
  const first = found.indexOf(true);
  const start =
    first < max / 2 || letters.length <= max ? 0 : startOfWord(letters, first, Math.floor(max * LEAD_SHARE));
  const end = Math.min(letters.length, start + max);
  const pieces: QuotePiece[] = [];
  for (let at = start; at < end; at += 1) {
    const last = pieces.at(-1);
    if (last && last.isFound === found[at]) {
      last.text += letters[at]!;
    } else {
      pieces.push({ text: letters[at]!, isFound: found[at]! });
    }
  }
  const tail = pieces.at(-1);
  if (tail && end < letters.length) {
    tail.text = tail.text.trimEnd();
    pieces.push({ text: "…", isFound: false });
  }
  return start > 0 ? [{ text: "…", isFound: false }, ...pieces] : pieces;
}

/** Which letters belong to a word found. A letter can fold to several, and each of them leads back to it. */
function findLetters(letters: readonly string[], words: readonly string[]): boolean[] {
  const origins: number[] = [];
  let folded = "";
  letters.forEach((letter, index) => {
    const own = fold(letter);
    folded += own;
    for (let unit = 0; unit < own.length; unit += 1) {
      origins.push(index);
    }
  });
  const found = letters.map(() => false);
  for (const word of words) {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) {
      // Up to the next letter, so that an accent written apart stays with its own.
      const end = Math.max(origins[at + word.length - 1]! + 1, origins[at + word.length] ?? letters.length);
      found.fill(true, origins[at]!, end);
    }
  }
  return found;
}

/** The start of a word at most `lead` letters before `at`, or that many before when no word starts there. */
function startOfWord(letters: readonly string[], at: number, lead: number): number {
  const earliest = at - lead;
  const space = letters.indexOf(" ", earliest);
  return space >= 0 && space < at ? space + 1 : earliest;
}
