import { object, string } from "@codenhub/validation";

import type { PromptMessage } from "../ai/types";
import { LONG_TEXT_MAX, NAME_MAX } from "../stories/schema";
import { describeChange } from "./draft-prompts";
import type { DraftPart, DraftTask, DraftTexts } from "./task";

/** The parts of a character its author writes, beside the personality, which is drafted from them. */
export type CharacterPart = "name" | "description" | "scenario" | "openingMessage" | "exampleDialogue";
export type PersonaPart = "name" | "description";

interface Sketch<K extends string> {
  intro: string;
  /** What each part is, as the model is told, and whether an answer may leave it empty. */
  parts: Readonly<Record<K, { label: string; about: string; max: number; isOptional?: boolean }>>;
}

const RULES = [
  "Keep every fact in the idea, and in whatever the author has already written, and build the rest around them. Choose something particular over something safe, and prefer plain words and concrete details to grand ones.",
  "Write every field in full. The fields are:",
];

/** Said last, where a model heeds it, as draft-prompts.ts says of an author's notes. */
const FROM_IDEA = "Write every field in the language the idea is written in, whatever language the rest is in.";

const NAME =
  "what people call them. Pick one that fits where they are from, and avoid the first name and the first surname that come to mind.";

const CHARACTER: Sketch<CharacterPart> = {
  intro: "You help an author make a character for a roleplay, from an idea they give you.",
  parts: {
    name: { label: "Name", about: NAME, max: NAME_MAX },
    description: {
      label: "Description",
      about:
        "who they are, their gender and age, how they look, how they got here, how they treat people, and what they want now. Third person, one to three short paragraphs, 150 words at most.",
      max: LONG_TEXT_MAX,
    },
    scenario: {
      label: "Scenario",
      about:
        'the scene a story with them starts in: where, when, and what is going on. Two to four sentences in the present tense, calling the player "you", and without saying what the player thinks, says, or does.',
      max: LONG_TEXT_MAX,
      isOptional: true,
    },
    openingMessage: {
      label: "Opening message",
      about:
        "the first message of that story, sent by the character. Actions between single asterisks, such as *closes the door*, and speech as plain text without quotation marks. 90 words at most, ending on something the player can answer, and never writing for the player.",
      max: LONG_TEXT_MAX,
      isOptional: true,
    },
    exampleDialogue: {
      label: "Example dialogue",
      about:
        "three or four short exchanges that show how they talk. Every speech is on a new line, after a line break, and starts with who speaks and a colon: You for the player, and the character's name.",
      max: LONG_TEXT_MAX,
      isOptional: true,
    },
  },
};

const PERSONA: Sketch<PersonaPart> = {
  intro:
    "You help the player of a roleplay make the person they play, from an idea they give you. The characters they meet read it.",
  parts: {
    name: { label: "Name", about: NAME, max: NAME_MAX },
    description: {
      label: "Description",
      about:
        "who they are, their gender, how they look, and what somebody meeting them would notice or have heard. Third person, 80 words at most.",
      max: LONG_TEXT_MAX,
    },
  },
};

/** What is asked for and what is given: the parts still empty are written, and the others are written around. */
export interface SketchBrief<K extends string> {
  written: Readonly<Record<K, string>>;
  /** What the author knows each part as. */
  labels: Readonly<Record<K, string>>;
}

/** A part as written, or nothing where a model marked the place of one it skipped, as with "...". */
function readPart(answer = ""): string {
  return /[\p{L}\p{N}]/u.test(answer) ? answer.trim() : "";
}

function createSketchTask<K extends string>(
  name: string,
  { intro, parts }: Sketch<K>,
  { written, labels }: SketchBrief<K>,
): DraftTask<K> {
  const all = Object.keys(parts) as K[];
  const asked = all.filter((id) => !written[id].trim());
  const known = all.flatMap((id) =>
    written[id].trim() ? [`${parts[id].label}, already written:\n${written[id].trim()}`] : [],
  );
  const schema = object(
    Object.fromEntries(asked.map((id) => [id, string({ min: parts[id].isOptional ? 0 : 1, max: parts[id].max })])),
  );

  return {
    parts: asked.map((id): DraftPart<K> => ({ id, label: labels[id] })),
    async write({ notes, previous }, { provider, model, signal }) {
      const messages: PromptMessage[] = [
        { role: "user", content: [...known, `The idea:\n${notes.trim()}`, FROM_IDEA].join("\n\n") },
      ];
      if (previous) {
        messages.push(
          { role: "assistant", content: JSON.stringify(previous.texts) },
          { role: "user", content: describeChange(previous.change, "every field") },
        );
      }
      const answer = await provider.generateObject({
        model,
        instructions: [intro, ...RULES, ...asked.map((id) => `${id}: ${parts[id].about}`)].join("\n"),
        messages,
        name,
        schema,
        signal,
      });
      const texts = Object.fromEntries(asked.map((id) => [id, readPart(answer[id])])) as DraftTexts<K>;
      return { texts, isFiltered: false };
    },
  };
}

/** The task of writing what is still empty of a character, from an idea of one. */
export function createCharacterTask(brief: SketchBrief<CharacterPart>): DraftTask<CharacterPart> {
  return createSketchTask("character", CHARACTER, brief);
}

/** The task of writing what is still empty of a persona, from an idea of one. */
export function createPersonaTask(brief: SketchBrief<PersonaPart>): DraftTask<PersonaPart> {
  return createSketchTask("persona", PERSONA, brief);
}
