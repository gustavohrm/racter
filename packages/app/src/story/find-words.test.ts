import { describe, expect, it } from "vitest";

import { foldWords, hasWords, quoteAround, splitWords } from "./find-words";

const finds = (query: string, text: string) => hasWords(foldWords(text), splitWords(query));
/** The quote as it reads, with what was found in brackets. */
const quote = (query: string, text: string, max = 40) =>
  quoteAround(text, splitWords(query), max)
    .map((piece) => (piece.isFound ? `[${piece.text}]` : piece.text))
    .join("");

describe("finding words", () => {
  it.each([
    ["ferry", "The FERRY sank."],
    ["FERRY", "the ferry sank"],
    ["jose", "José rowed back."],
    ["José", "Jose rowed back."],
    ["jose", "Jose\u0301 rowed back."],
    ["strasse", "Die Straße war leer."],
    ["ΟΔΟΣ", "η οδός ήταν άδεια"],
    ["fer", "the ferry sank"],
    ["sank ferry", "the ferry sank"],
    ["night ferry", "the *night* ferry"],
    ["*ferry*", "the ferry sank"],
    ["닭", "닭이 울었다"],
  ])("%s finds %j", (query, text) => {
    expect(finds(query, text)).toBe(true);
  });

  it.each([
    ["ferry lamp", "the ferry sank"],
    ["ferries", "the ferry sank"],
  ])("%s does not find %j", (query, text) => {
    expect(finds(query, text)).toBe(false);
  });

  it.each(["", "   ", " * ", "\u0301"])("%j holds no word to look for", (query) => {
    expect(splitWords(query)).toEqual([]);
  });
});

describe("quoting what was found", () => {
  it("marks every word in the text as it was written", () => {
    expect(quote("jose sank", "José saw it: the ferry sank.")).toBe("[José] saw it: the ferry [sank].");
  });

  it("keeps an accent written apart with its letter", () => {
    expect(quote("jose", "Jose\u0301 saw it.")).toBe("[Jose\u0301] saw it.");
  });

  it("marks a whole letter that was found in part", () => {
    expect(quote("stras", "Die Straße war leer.")).toBe("Die [Straß]e war leer.");
  });

  it("marks words that overlap as one", () => {
    expect(quote("fer erry", "the ferry sank")).toBe("the [ferry] sank");
  });

  it("starts near the first word found, at the start of a word, and says where it was cut", () => {
    const text = `${"We waited on the quay and nobody spoke. ".repeat(5)}Then the ferry sank, and the bell went on ringing until the morning.`;
    const shown = quote("ferry", text, 60);
    expect(shown).toMatch(/^…\S.*\[ferry\].*…$/);
    expect(shown.replaceAll(/[[\]…]/g, "").length).toBeLessThanOrEqual(60);
    expect(text).toContain(shown.replaceAll(/[[\]…]/g, ""));
  });

  it("keeps the word it was made for in a text with no spaces to cut at", () => {
    expect(quote("needle", `${"a".repeat(100)}needle${"b".repeat(100)}`, 40)).toMatch(/^…a+\[needle\]b+…$/);
  });

  it("starts at the beginning when nothing is looked for", () => {
    expect(quote("", "*She nods.*\n\nThe ferry sank in the night, with everybody on it.", 20)).toBe(
      "She nods. The ferry…",
    );
  });

  it("does not cut an emoji in half", () => {
    expect(quote("", "🚢🚢🚢", 2)).toBe("🚢🚢…");
  });
});
