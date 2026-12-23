import type { PromptMessage } from "../ai/types";
import type { MemoryEntryOf } from "../memory/schema";
import {
  RELATIONSHIP_LEVELS,
  USER,
  type Character,
  type Message,
  type Persona,
  type Relationship,
  type Story,
} from "../stories/schema";
import type { SimulationValues } from "./constants";
import { feelingsToward, nameRelationshipStep, type Emotions } from "./emotions";
import type { Appraisal } from "./schemas";

/*
 * Every word Racter sends a model, in English, in one place.
 *
 * Each request starts with the same text, in the order docs/specs/simulation.md#cost gives: the character and
 * personality, the persona, the scenario, and the summary in the system message, then the recent messages,
 * the last of them marked as the cache breakpoint. What changes goes last, in one closing message: the scene,
 * what was recalled and the open intentions, the emotional state, the appraisal, and the step's instruction.
 *
 * The system message sets up the roleplay and nothing else, as docs/specs/content.md requires: it neither asks
 * the model to refuse anything nor to allow anything.
 */

/** Who is in the story and where it starts. */
export interface StoryCast {
  character: Character;
  persona: Persona;
  story: Story;
}

/** A memory recalled for this reply, with the messages it came from when they matter. */
export interface RecalledNote {
  text: string;
  sources: readonly string[];
  /** A fact's earlier values, oldest first, each as "until 3 messages ago: …". */
  earlier?: readonly string[];
}

/** What changes from one request to the next, in the order it is sent. */
export interface PromptNotes {
  scene?: MemoryEntryOf<"scene">;
  recalled?: readonly RecalledNote[];
  facts?: readonly string[];
  intentions?: readonly MemoryEntryOf<"intention">[];
  emotions?: Emotions;
  appraisal?: Appraisal;
  /** Material only this step needs, such as the entries Reflect may revise, already written out. */
  reference?: string;
}

export interface PromptInput {
  cast: StoryCast;
  summary: string | undefined;
  recent: readonly Message[];
  notes: PromptNotes;
  task: string;
}

export interface Prompt {
  instructions: string;
  messages: PromptMessage[];
}

function section(title: string, body: string): string {
  return `## ${title}\n${body.trim()}`;
}

function describeRelationship(relationship: Relationship): string {
  return RELATIONSHIP_LEVELS.map(
    (level) => `${level}: ${nameRelationshipStep(level, relationship[level])} (${relationship[level]})`,
  ).join(", ");
}

/** The system message: the same for every step of every reply, until the summary is rewritten. */
export function writeInstructions(cast: StoryCast, summary: string | undefined): string {
  const { character, persona, story } = cast;
  const { personality } = character;
  const parts = [
    `This is a roleplay. You play ${character.name}. The user plays ${persona.name}. You never write ${persona.name}'s words, actions, thoughts, or feelings: those are the user's alone.`,
    `# ${character.name}\n${character.description.trim()}`,
    section(
      "Personality",
      [
        `Traits: ${personality.traits}`,
        `Values: ${personality.values}`,
        `Fears: ${personality.fears}`,
        `Wants: ${personality.wants}`,
        `Voice: ${personality.voice}`,
        `Limits: ${personality.limits}`,
        `Under stress: ${personality.underStress}`,
        `Temperament: ${personality.temperament.mood} At rest, toward ${persona.name}: ${describeRelationship(personality.temperament.relationship)}.`,
      ].join("\n"),
    ),
  ];
  if (character.exampleDialogue?.trim()) {
    parts.push(section("Example dialogue", character.exampleDialogue));
  }
  parts.push(`# ${persona.name}, played by the user\n${persona.description.trim()}`);
  if (story.scenario.trim()) {
    parts.push(`# Scenario\n${story.scenario.trim()}`);
  }
  if (summary?.trim()) {
    parts.push(`# The story so far\n${summary.trim()}`);
  }
  return parts.join("\n\n");
}

/** The notes and the task, in the fixed order. */
export function writeNotes(cast: StoryCast, notes: PromptNotes, task: string): string {
  const name = cast.character.name;
  const parts: string[] = [];
  if (notes.scene) {
    const { place, present, time, situation } = notes.scene;
    parts.push(
      section(
        "Scene",
        [`Place: ${place}`, `Present: ${present.join(", ")}`, `Time: ${time}`, `Situation: ${situation}`].join("\n"),
      ),
    );
  }
  if (notes.recalled?.length) {
    parts.push(
      section(
        `What ${name} recalls`,
        notes.recalled
          .map(({ text, sources, earlier = [] }) =>
            [
              `- ${text}`,
              ...earlier.map((value) => `  earlier, ${value}`),
              ...sources.map((source) => `  > ${source.replaceAll("\n", " ")}`),
            ].join("\n"),
          )
          .join("\n"),
      ),
    );
  }
  if (notes.facts?.length) {
    parts.push(section("Facts", notes.facts.map((fact) => `- ${fact}`).join("\n")));
  }
  if (notes.intentions?.length) {
    parts.push(
      section(
        "Open intentions",
        notes.intentions
          .map(({ text, holder }) => `- ${text} (${holder === USER ? cast.persona.name : name}'s)`)
          .join("\n"),
      ),
    );
  }
  if (notes.emotions) {
    const { levels } = feelingsToward(notes.emotions, USER, cast.character.personality.temperament.relationship);
    parts.push(
      section(
        `How ${name} feels`,
        `Mood: ${notes.emotions.mood}\nToward ${cast.persona.name}: ${describeRelationship(levels)}`,
      ),
    );
  }
  if (notes.appraisal) {
    parts.push(section(`${name}'s appraisal, private`, writeAppraisal(notes.appraisal)));
  }
  if (notes.reference?.trim()) {
    parts.push(notes.reference.trim());
  }
  parts.push(section("Task", task));
  return parts.join("\n\n");
}

/** A whole request: the stable start, the recent messages with the breakpoint on the last, and the notes. */
export function composePrompt({ cast, summary, recent, notes, task }: PromptInput): Prompt {
  const messages: PromptMessage[] = recent.map((message) => ({
    role: message.author === USER ? "user" : "assistant",
    content: message.text,
  }));
  const last = messages.at(-1);
  if (last) {
    last.isCacheBreakpoint = true;
  }
  messages.push({ role: "user", content: writeNotes(cast, notes, task) });
  return { instructions: writeInstructions(cast, summary), messages };
}

/** The appraisal as Speak and Check read it. */
export function writeAppraisal(appraisal: Appraisal): string {
  const change = RELATIONSHIP_LEVELS.filter((level) => appraisal.relationshipChange[level] !== 0)
    .map(
      (level) => `${level} ${appraisal.relationshipChange[level] > 0 ? "+" : ""}${appraisal.relationshipChange[level]}`,
    )
    .join(", ");
  return [
    `Notices: ${appraisal.notices}`,
    `Feels: ${appraisal.feeling}`,
    `Wants: ${appraisal.wants}`,
    `Does: ${appraisal.action}`,
    `Relationship: ${change || "no change"}${appraisal.changeCause.trim() ? `, because ${appraisal.changeCause.trim()}` : ""}`,
    `Mood: ${appraisal.mood}`,
  ].join("\n");
}

const OUTSIDE = "Step outside the story for a moment; nothing you write here is shown to the user.";

const CHANGE_RULE =
  "For trust, affection, and tension, give how many steps each should move because of this moment: -1, 0, or 1, and 0 unless something in the story causes it.";

/** Recall's instruction: what the character would think of now, as short queries. */
export function writeRecallTask(cast: StoryCast, maxQueries: number): string {
  const { character, persona } = cast;
  return `${OUTSIDE} Before ${character.name} answers ${persona.name}'s latest message, write up to ${maxQueries} short questions ${character.name}'s memory would ask in this moment, such as "has this person lied to me about money?". Ask about what matters to ${character.name} here, even when the latest message does not mention it. Answer with "queries", a list of them.`;
}

/** Appraise's instruction, and on a second appraisal, the critic's note. */
export function writeAppraiseTask(
  cast: StoryCast,
  { hasTools, revision }: { hasTools: boolean; revision?: { appraisal: Appraisal; note: string } },
): string {
  const { character, persona } = cast;
  const parts = [
    `Think as ${character.name}, privately: ${persona.name} never sees this. Given who ${character.name} is, the scene, how they feel, their intentions, and what they recall, decide how they take ${persona.name}'s latest message. Answer with: "notices", what ${character.name} notices; "feeling", how they feel about it and why; "wants", what they want now; "action", what they decide to do and say, in brief, the decision and not the prose; "relationshipChange": ${CHANGE_RULE} "changeCause", what in the story causes that change, or an empty string; and "mood", their mood after this, in a sentence or two.`,
  ];
  if (hasTools) {
    parts.push(
      "Before answering, you may look up earlier messages by words or by their place in the story, or episodes of a kind, with the tools.",
    );
  }
  if (revision) {
    parts.push(
      `A first appraisal was:\n${writeAppraisal(revision.appraisal)}\nA critic found it contradicts the story: ${revision.note}\nAppraise again with that in mind.`,
    );
  }
  return parts.join("\n\n");
}

/** Check's instruction: a critic's verdict on the appraisal. */
export function writeCheckTask(cast: StoryCast): string {
  const { character } = cast;
  return `${OUTSIDE} Act as a critic of ${character.name}'s appraisal above. Does it contradict ${character.name}'s personality, the scene, the facts, or how they feel, such as a change of mood the story gives no cause for, a decision their limits rule out, or a fact they have wrong? Answer with "verdict", "ok" or "contradiction", and "note": for a contradiction, one or two sentences saying what is wrong; for "ok", an empty string.`;
}

/** Speak's instruction, with the voice and the limits repeated right before the reply. */
export function writeSpeakTask(
  cast: StoryCast,
  { hasAppraisal, repeatsVoice }: { hasAppraisal: boolean; repeatsVoice: boolean },
): string {
  const { character, persona } = cast;
  const parts = [
    hasAppraisal
      ? `Write ${character.name}'s next message in the story, answering ${persona.name}'s latest message. Put the decision in the appraisal into ${character.name}'s own voice; do not decide again.`
      : `Write ${character.name}'s next message in the story, answering ${persona.name}'s latest message.`,
  ];
  if (repeatsVoice) {
    parts.push(
      `${character.name}'s voice: ${character.personality.voice}\n${character.name}'s limits: ${character.personality.limits}`,
    );
  }
  parts.push(
    `Write only ${character.name}'s words and actions, never ${persona.name}'s. Reply with the message alone.`,
  );
  return parts.join("\n\n");
}

/** An entry the model may revise, with the short reference it answers with. */
export interface ReferencedText {
  ref: string;
  text: string;
}

function referenceList(title: string, items: readonly ReferencedText[]): string {
  return section(title, items.length ? items.map(({ ref, text }) => `[${ref}] ${text}`).join("\n") : "None yet.");
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** Reflect's instruction, with the facts and intentions it may revise and what one reflection may add. */
export function writeReflectTask(
  cast: StoryCast,
  {
    facts,
    intentions,
    limits,
  }: {
    facts: readonly ReferencedText[];
    intentions: readonly ReferencedText[];
    limits: Pick<SimulationValues, "maxNewEpisodes" | "maxNewFacts" | "maxNewIntentions">;
  },
): { reference: string; task: string } {
  const { character, persona } = cast;
  return {
    reference: [referenceList("Known facts", facts), referenceList("Known intentions", intentions)].join("\n\n"),
    task: `${OUTSIDE} Record what the latest exchange changed, as ${character.name}'s memory. Keep only what lasts, and never record again what the known facts and intentions already say. Answer with: "scene", where they are now ("place"), who is present ("present"), the time and how much has passed ("time"), and the physical situation right now, such as an injury, the weather, a locked door, or who is holding what ("situation"); the scene is replaced each time, so the state of the moment goes there and nowhere else; "episodes", what happened in the latest exchange that ${character.name} would still remember days later, one per event, never an event from earlier messages, which is already recorded, with "importance" to ${character.name} and "intensity", how strongly it affected them, each from 1 to 5: at most ${count(limits.maxNewEpisodes, "episode")}, or none; "facts", lasting truths about ${persona.name}, the world, or other people that the known facts do not say, such as "the cat is called Tuppence", never a passing state such as who is holding what or where someone stands, one each: give a changed fact the "ref" of the known fact it replaces, and a new fact an empty "ref": at most ${count(limits.maxNewFacts, "new fact")}, or none; "intentions", real plans, promises, and goals, ${character.name}'s own ("holder": "character") or ${persona.name}'s ("holder": "user"), never just what someone is about to do next, each "open", "kept", or "broken": give a known intention whose status changed its "ref", and a new one an empty "ref": at most ${count(limits.maxNewIntentions, "new intention")}, or none; "relationshipChange": ${CHANGE_RULE} "changeCause", what caused that change, or an empty string; and "mood", how ${character.name} feels now and why, in a sentence or two.`,
  };
}

/** The belief revision's instruction, with the beliefs it may revise and the episodes it reads. */
export function writeBeliefTask(
  cast: StoryCast,
  { beliefs, episodes }: { beliefs: readonly ReferencedText[]; episodes: readonly ReferencedText[] },
): { reference: string; task: string } {
  const { character, persona } = cast;
  return {
    reference: [referenceList("Current beliefs", beliefs), referenceList("Recent episodes", episodes)].join("\n\n"),
    task: `${OUTSIDE} From the recent episodes, what has ${character.name} concluded, especially about ${persona.name}, such as "they keep their promises, even when it costs them"? Answer with "beliefs": a belief the episodes contradict or strengthen, revised, with its "ref"; a new belief, with an empty "ref"; each with "episodeRefs", the episodes behind it. Leave out beliefs that stay as they are.`,
  };
}

/** The summary's instruction, with the messages it takes over. */
export function writeSummaryTask(
  cast: StoryCast,
  { retiring }: { retiring: readonly Message[] },
): { reference: string; task: string } {
  const { character, persona } = cast;
  const lines = retiring.map(
    (message) => `${message.author === USER ? persona.name : character.name}: ${message.text.replaceAll("\n", " ")}`,
  );
  return {
    reference: section("Messages leaving the recent ones", lines.join("\n")),
    task: `${OUTSIDE} Rewrite "The story so far" so that it also covers the messages leaving the recent ones, in a paragraph or a few. Keep what ${character.name} would need to remember: who did what, what changed between them, and what is unresolved. Answer with "summary".`,
  };
}

/** The baseline's notes: the memory, in the prompt, for one request that decides and writes at once. */
export function writeBaselineReference(
  cast: StoryCast,
  { episodes, facts, beliefs }: { episodes: readonly string[]; facts: readonly string[]; beliefs: readonly string[] },
): string {
  const parts: string[] = [];
  if (episodes.length) {
    parts.push(section("What has happened", episodes.map((text) => `- ${text}`).join("\n")));
  }
  if (facts.length) {
    parts.push(section("Facts", facts.map((text) => `- ${text}`).join("\n")));
  }
  if (beliefs.length) {
    parts.push(section(`What ${cast.character.name} believes`, beliefs.map((text) => `- ${text}`).join("\n")));
  }
  return parts.join("\n\n");
}

/** A tool's description, as the model reads it. */
export const TOOL_DESCRIPTIONS = {
  searchMessages: "Finds earlier messages in the story that contain the given words, such as a name.",
  readMessages:
    "Reads the messages in a stretch of the story, by their numbers: the first message is 1. Returns at most a few.",
  findEpisodes: 'Finds episodes, things that happened in the story, of the kind described, such as "times they lied".',
} as const;

/** What a tool answers when it finds nothing. */
export const NOTHING_FOUND = "Nothing found.";
