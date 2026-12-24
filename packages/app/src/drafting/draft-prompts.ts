import type { PromptMessage } from "../ai/types";

/** Something already known when a draft is asked for, such as the character's description. */
export interface DraftFact {
  label: string;
  text: string | undefined;
}

/** What each text a draft can be written for is, and how long it runs. */
const KINDS = {
  character: [
    "The text is the description of a character in the story.",
    "Say who they are, their gender and age, how they look, how they got here, how they treat people, and what they want now.",
    "Write in the third person, in one to three short paragraphs, 150 words at most.",
  ],
  persona: [
    "The text is the description of the person the player plays, which the characters read.",
    "Say who they are, their gender, how they look, and what somebody meeting them would notice or have heard.",
    "Write in the third person, 80 words at most.",
  ],
  scenario: [
    "The text is the scene a story starts in: where, when, and what is going on.",
    'Write two to four sentences, in the present tense, calling the player\'s character by name, or "you" when no name is known.',
    "Leave open what the player's character thinks, says, and does next. Write no dialogue.",
  ],
  opening: [
    "The text is the first message of a story, which the character sends: what they do and say as the scene opens.",
    "Put actions between single asterisks, such as *closes the door*, and leave speech as plain text without quotation marks.",
    "Write one or two short paragraphs, 90 words at most, in the character's own voice, and end on something the player can answer.",
    "Never write what the player's character says, does, or feels.",
  ],
  relations: [
    "The text is how the characters of a story know each other as it starts. Every one of them is told all of it.",
    "Say in a sentence about each what anyone who looks at them can see, then what they are to one another, and to the player's character when that is known.",
    "Call each by name. Leave out everything a description keeps from the others: a secret, a plan, a past nobody was told of, what somebody feels and does not show.",
    "Where nothing says that two of them have met, let them be strangers.",
    "Write in the third person, one to three sentences for each character.",
  ],
  side: [
    "The text lists the side characters of a story: people the scene calls for who are neither the player's character nor one of the characters named below.",
    "Give each a line: their name or what they are, how they look or talk, and what they want of anybody who comes by.",
    "Every character of the story reads it, so leave out everything a description keeps from the others.",
    "Write in the third person, two to four people, one line of 25 words at most for each.",
  ],
  example: [
    "The text is an example of how the character talks.",
    "Write three or four short exchanges. Start each line with who speaks and a colon: You for the player, and the character's name.",
    "Pick moments that show the character's voice from different sides. Put actions between single asterisks.",
  ],
  personality: [
    "The text is one part of a character's personality profile, named below.",
    "Write one to four plain sentences about that part only, 70 words at most, grounded in what is known about the character.",
  ],
  message: [
    "The text is the player's next message in a story that is being played, written as the player's character.",
    "Write only what the player's character says and does, without their name in front. Never write for anybody else.",
    "Answer the latest message, and give the other character something to react to.",
    "Write it the way the player's earlier messages are written: the same person, the same marks around speech and actions, about the same length.",
    "When there are none, write one to four sentences in the first person, with speech as plain text and only what the character does between single asterisks: *closes the door* Is anyone there?",
  ],
} as const;

export type DraftKind = keyof typeof KINDS;

const RULES = [
  "You help an author write for a roleplay.",
  "Answer with the text itself and nothing else: no title, no label, no comment, no quotation marks around it.",
  "When the author's notes are given, they are what the text must say. Keep every fact and intention in them, write them out well, and add only what makes them clearer and more vivid. Polished notes need a light hand.",
  "Without notes, write from what is known, and choose something particular over something safe.",
  "Prefer plain words and concrete details to grand ones.",
];

/** Said last, where a model heeds it: with an English description above them, notes in another language get lost. */
const FROM_NOTES =
  "Write the text from these notes, in the language the notes are written in, whatever language the rest is in.";

/** What the dialog's own buttons ask the model for. */
export const SHORTER = "Make it clearly shorter, about half as long.";
export const LONGER = "Make it clearly longer, about half as long again, with more that is particular and no filler.";

/** Asks for the last answer again with a change, or for a different one when no change is named. */
export function describeChange(change: string, whole = "the whole text"): string {
  return change.trim()
    ? `Write it again with this change: ${change.trim()}\nThe change has to show. Carry it through everything it affects, such as a name, a pronoun, or how somebody looks, and keep what it does not affect. Answer with ${whole}.`
    : `Write a different take on it from the same notes, with other choices and another first sentence, and answer with ${whole}.`;
}

/** What a draft is asked with. */
export interface DraftRequest {
  kind: DraftKind;
  facts: readonly DraftFact[];
  /** What the author had typed before the first draft, however rough. */
  notes: string;
  /** The version to write again, and what to change about it, or a different take when that is empty. */
  previous?: { text: string; change: string };
}

/**
 * The instructions and messages that ask a model for a draft.
 *
 * @remarks They set up the writing and nothing else. As docs/specs/content.md#your-provider-your-rules says of every
 * prompt, they ask for no kind of content and against none.
 */
export function buildDraftPrompt({ kind, facts, notes, previous }: DraftRequest): {
  instructions: string;
  messages: PromptMessage[];
} {
  const known = facts.flatMap(({ label, text }) => (text?.trim() ? [`${label}:\n${text.trim()}`] : []));
  const request = [
    ...known,
    notes.trim()
      ? `The author's notes:\n${notes.trim()}\n\n${FROM_NOTES}`
      : "Write the text, in the language of what is above.",
  ].join("\n\n");
  const messages: PromptMessage[] = [{ role: "user", content: request }];
  if (previous) {
    messages.push(
      { role: "assistant", content: previous.text },
      { role: "user", content: describeChange(previous.change) },
    );
  }
  return { instructions: [...RULES, ...KINDS[kind]].join("\n"), messages };
}
