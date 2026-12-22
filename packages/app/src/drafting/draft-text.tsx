import type { ReactNode } from "react";

/** This much of what is being answered is enough to answer it. */
const ANSWERED_MAX = 320;

/**
 * The end of a long message, which is what gets answered, from the start of a sentence where there is one.
 *
 * @returns The whole text when it is short.
 */
export function endOf(text: string): string {
  const whole = text.trim();
  if (whole.length <= ANSWERED_MAX) {
    return whole;
  }
  const end = whole.slice(-ANSWERED_MAX);
  const sentence = /[.!?…]["”*]*\s+/.exec(end);
  const cut = sentence ? end.slice(sentence.index + sentence[0].length) : end.replace(/^\S*\s+/, "");
  // An action cut in the middle leaves its closing asterisk behind, the first one, which would turn the rest inside out.
  const isOdd = (cut.match(/\*/g) ?? []).length % 2 === 1;
  const first = cut.indexOf("*");
  return `… ${isOdd ? cut.slice(0, first) + cut.slice(first + 1) : cut}`;
}

/** A text with what is done between asterisks set in italics, as the story shows it, and its lines as they are. An action
 * whose end is still being written is one already. */
export function DraftText({ text, isWriting = false }: { text: string; isWriting?: boolean }): ReactNode {
  return text
    .split(isWriting ? /\*([^*]+)(?:\*|$)/ : /\*([^*]+)\*/)
    .map((piece, index) => (index % 2 === 1 ? <em key={`${index}-${piece}`}>{piece}</em> : piece));
}
