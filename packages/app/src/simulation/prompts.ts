import type { PromptMessage } from "../ai/types";
import type { MemoryEntryOf } from "../memory/schema";
import { RELATIONSHIP_LEVELS, USER, type Message, type Relationship, type Story } from "../stories/schema";
import type { SimulationValues } from "./constants";
import { feelingsToward, nameRelationshipStep, type Emotions } from "./emotions";
import { joinNames, nameOf, type StoryCast } from "./people";
import { directionRef, grudgeRef } from "./refs";
import type { Appraisal, GrudgeMove } from "./schemas";

/*
 * Every word Racter sends a model, in English, in one place.
 *
 * Each request starts with the same text, in the order docs/specs/simulation.md#cost gives: the character and
 * personality, the persona, the scenario, and the summary in the system message, then the recent messages,
 * the last of them marked as the cache breakpoint. What changes goes last, in one closing message: the scene,
 * what was recalled, the open intentions and the grudges, the emotional state, the appraisal, the user's
 * directions, and the step's instruction.
 *
 * A story of one character and a story of several are told apart by `cast.others`: with nobody else in it, every
 * prompt reads as a conversation between two, and with somebody, each message carries the name of who wrote it.
 *
 * The system message sets up the roleplay and nothing else, as docs/specs/content.md requires: it neither asks
 * the model to refuse anything nor to allow anything.
 */

/** What a character is about to do, which every step before their reply, and the reply, is told. */
export type Moment =
  /** They answer somebody's message, or, cutting in, interrupt them. */
  | { kind: "answer"; to: string; isCuttingIn?: boolean }
  /** Nobody spoke since their own latest message, and they go on. */
  | { kind: "go-on" }
  /** Nothing was said yet, and they open the scene. */
  | { kind: "open" };

/** A memory recalled for this reply, with the messages it came from when they matter. */
export interface RecalledNote {
  text: string;
  sources: readonly string[];
  /** A fact's earlier values, oldest first, each as "until 3 messages ago: …". */
  earlier?: readonly string[];
}

/** A direction as a prompt writes it: what it says, unless it is over, and what it said before when that matters. */
export interface DirectionNote {
  text?: string | undefined;
  /** Oldest first, each as "until 3 messages ago: …". */
  earlier?: readonly string[];
}

/** What changes from one request to the next, in the order it is sent. */
export interface PromptNotes {
  scene?: MemoryEntryOf<"scene">;
  /** How many messages the character heard since their scene was last brought up to date. */
  messagesSinceScene?: number;
  /** What the user pinned, whatever Recall finds. */
  pinned?: readonly string[];
  recalled?: readonly RecalledNote[];
  facts?: readonly string[];
  intentions?: readonly MemoryEntryOf<"intention">[];
  /** In the order their references are given, the forgiven ones last. */
  grudges?: readonly MemoryEntryOf<"grudge">[];
  emotions?: Emotions;
  appraisal?: Appraisal;
  /** Material only this step needs, such as the entries Reflect may revise, already written out. */
  reference?: string;
  directions?: readonly DirectionNote[];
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

/** A scene more than the latest message old says so, since a character who was quiet may have moved on from it. */
function writeScene({ place, present, time, situation }: MemoryEntryOf<"scene">, messagesSince = 0): string {
  return section(
    messagesSince > 1 ? `Scene, as it stood ${messagesSince} messages ago` : "Scene",
    [`Place: ${place}`, `Present: ${present.join(", ")}`, `Time: ${time}`, `Situation: ${situation}`].join("\n"),
  );
}

/** The system message: the same for every step of every reply, until the summary is rewritten. */
export function writeInstructions(cast: StoryCast, summary: string | undefined): string {
  const { character, persona, story } = cast;
  const { personality } = character;
  const others = cast.others.map(({ name }) => name);
  const parts = [
    others.length
      ? `This is a roleplay between several people. You play ${character.name}, and nobody else among them. The user plays ${persona.name}, and others play ${joinNames(others)}. You never write the words, actions, thoughts, or feelings of ${joinNames([persona.name, ...others], "or")}: those belong to whoever plays them. Somebody with no player, such as a waiter with one line, is yours to voice when the scene needs them. A message from anyone else starts with the name of who wrote it; ${character.name}'s own never do.`
      : `This is a roleplay. You play ${character.name}. The user plays ${persona.name}. You never write ${persona.name}'s words, actions, thoughts, or feelings: those are the user's alone.`,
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
        ...(personality.forgiveness?.trim() ? [`How they forgive: ${personality.forgiveness}`] : []),
        `Temperament: ${personality.temperament.mood} At rest, toward ${others.length ? "anyone" : persona.name}: ${describeRelationship(personality.temperament.relationship)}.`,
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
  if (others.length && story.relations?.trim()) {
    parts.push(`# How they know each other\n${story.relations.trim()}`);
  }
  if (story.sideCharacters?.trim()) {
    parts.push(
      `# Side characters\nNobody else plays these people. When the scene needs one of them, you voice them in ${character.name}'s message, beside what ${character.name} says and does. Everyone knows what is said of them here.\n${story.sideCharacters.trim()}`,
    );
  }
  if (summary?.trim()) {
    parts.push(`# The story so far\n${summary.trim()}`);
  }
  return parts.join("\n\n");
}

/** The directions of one character, whose text goes to the model as the user wrote it. */
function writeDirections({ character: { name } }: StoryCast, directions: readonly DirectionNote[]): string {
  const inForce = directions.filter(({ text }) => text !== undefined);
  const ended = directions.filter(({ text }) => text === undefined).flatMap(({ earlier = [] }) => earlier);
  const lines = [`From the user, on how to play this story. ${name} does not know of these, and never mentions them.`];
  if (inForce.length) {
    lines.push("Follow each one that applies now. Where one disagrees with anything else here, it holds.");
  }
  if (ended.length || inForce.some(({ earlier }) => earlier?.length)) {
    lines.push(
      `What is marked "before" or "ended" is no longer true: ${name} plays as somebody who has moved on from it, not as somebody it was never true of.`,
    );
  }
  return section(
    "Directions",
    [
      lines.join(" "),
      ...inForce.flatMap(({ text, earlier = [] }, index) => [
        `[${directionRef(index)}] ${text}`,
        ...earlier.map((version) => `  before, ${version}`),
      ]),
      ...ended.map((version) => `- ended, ${version}`),
    ].join("\n"),
  );
}

const DEPTH_WORDS = { slight: "a slight", hurt: "a hurt", betrayal: "a betrayal" } as const;

function writeGrudge(
  cast: StoryCast,
  { person, text, depth, mends, status }: MemoryEntryOf<"grudge">,
  index: number,
): string {
  return `[${grudgeRef(index)}] against ${nameOf(cast, person)}, ${DEPTH_WORDS[depth]}, ${status}: ${text}${mends.trim() ? ` What would mend it: ${mends}` : ""}`;
}

/** The notes and the task, in the fixed order. */
export function writeNotes(cast: StoryCast, notes: PromptNotes, task: string): string {
  const name = cast.character.name;
  const parts: string[] = [];
  if (notes.scene) {
    parts.push(writeScene(notes.scene, notes.messagesSinceScene));
  }
  if (notes.pinned?.length) {
    const rule = "Each of these is certain. Where anything recalled or noted below disagrees with one, this is right.";
    parts.push(section(`What ${name} never forgets`, [rule, ...notes.pinned.map((text) => `- ${text}`)].join("\n")));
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
        notes.intentions.map(({ text, holder }) => `- ${text} (${nameOf(cast, holder)}'s)`).join("\n"),
      ),
    );
  }
  if (notes.grudges?.length) {
    parts.push(section("Grudges", notes.grudges.map((grudge, index) => writeGrudge(cast, grudge, index)).join("\n")));
  }
  if (notes.emotions) {
    const { emotions } = notes;
    const toward = [USER, ...cast.others.map(({ id }) => id)].map((person) => {
      const { levels } = feelingsToward(emotions, person, cast.character.personality.temperament.relationship);
      return `Toward ${nameOf(cast, person)}: ${describeRelationship(levels)}`;
    });
    parts.push(section(`How ${name} feels`, [`Mood: ${emotions.mood}`, ...toward].join("\n")));
  }
  if (notes.appraisal) {
    parts.push(section(`${name}'s appraisal, private`, writeAppraisal(cast, notes.appraisal)));
  }
  if (notes.reference?.trim()) {
    parts.push(notes.reference.trim());
  }
  if (notes.directions?.length) {
    parts.push(writeDirections(cast, notes.directions));
  }
  parts.push(section("Task", task));
  return parts.join("\n\n");
}

/** A whole request: the stable start, the recent messages with the breakpoint on the last, and the notes. */
export function composePrompt({ cast, summary, recent, notes, task }: PromptInput): Prompt {
  const messages: PromptMessage[] = recent.map((message) => ({
    role: message.author === cast.character.id ? "assistant" : "user",
    content:
      cast.others.length && message.author !== cast.character.id
        ? `${nameOf(cast, message.author)}: ${message.text}`
        : message.text,
  }));
  const last = messages.at(-1);
  if (last) {
    last.isCacheBreakpoint = true;
  }
  messages.push({ role: "user", content: writeNotes(cast, notes, task) });
  return { instructions: writeInstructions(cast, summary), messages };
}

function writeChange(change: Readonly<Relationship>): string {
  return RELATIONSHIP_LEVELS.filter((level) => change[level] !== 0)
    .map((level) => `${level} ${change[level] > 0 ? "+" : ""}${change[level]}`)
    .join(", ");
}

/** What became of a grudge, as in `forgives Ana "Read the letter aloud."`. */
function writeGrudgeMove(cast: StoryCast, { isNew, person, text, depth, status }: GrudgeMove): string {
  const about = `against ${nameOf(cast, person)}, ${DEPTH_WORDS[depth]}: "${text}"`;
  if (isNew) {
    return `starts one ${about}`;
  }
  switch (status) {
    case "open":
      return `holds again the one ${about}`;
    case "softened":
      return `softens on the one, but has not forgiven it, ${about}`;
    case "forgiven":
      return `lets go of the one ${about}`;
  }
}

/** The appraisal as Speak and Check read it. */
export function writeAppraisal(cast: StoryCast, appraisal: Appraisal): string {
  const changes = [{ person: USER, relationshipChange: appraisal.relationshipChange }, ...(appraisal.others ?? [])]
    .map(({ person, relationshipChange }) => ({ person, change: writeChange(relationshipChange) }))
    .filter(({ change }) => change)
    .map(({ person, change }) => (cast.others.length ? `toward ${nameOf(cast, person)}, ${change}` : change));
  return [
    `Notices: ${appraisal.notices}`,
    `Feels: ${appraisal.feeling}`,
    `Wants: ${appraisal.wants}`,
    `Does: ${appraisal.action}`,
    `Relationship: ${changes.join("; ") || "no change"}${appraisal.changeCause.trim() ? `, because ${appraisal.changeCause.trim()}` : ""}`,
    ...(appraisal.grudges?.length
      ? [`Grudges: ${appraisal.grudges.map((move) => writeGrudgeMove(cast, move)).join("; ")}`]
      : []),
    `Mood: ${appraisal.mood}`,
  ].join("\n");
}

const OUTSIDE = "Step outside the story for a moment; nothing you write here is shown to the user.";

const CHANGE_STEPS = "because of this moment: -1, 0, or 1, and 0 unless something in the story causes it.";

/** How the change toward the user's character is asked for, beside the ones toward others in {@link writeOthersRule}. */
function writeChangeRule({ others, persona }: StoryCast): string {
  // Naming the person as a part of the key, as in `"relationshipChange", toward Ana`, has models nest the answer.
  return others.length
    ? `"relationshipChange", an object with exactly "trust", "affection", and "tension", each a number: how many steps each should move for ${persona.name} ${CHANGE_STEPS}`
    : `"relationshipChange": For trust, affection, and tension, give how many steps each should move ${CHANGE_STEPS}`;
}

/** How grudges are asked for, which how the character forgives decides. */
function writeGrudgeRule({ character: { name } }: StoryCast, maxNew: number): string {
  return `"grudges", what ${name} starts to hold against somebody or lets go of, or an empty list, which it is most of the time. A new one, with an empty "ref", is only for something that crosses what ${name} values or fears, such as a promise broken or a secret told, never for every rude line: "person", who it is against, by name; "text", what they did, in one plain sentence that makes sense on its own; "depth", "slight", "hurt", or "betrayal"; "mends", what they could do or say in the story that would mend it; and "status", "open": at most ${count(maxNew, "new grudge")}. A known one is there only when it moves, with its "ref" and its new "status", and the rest as it was: "softened", and later "forgiven", for an apology, an act that costs something, time together, or an explanation that changes what happened, as much of it as how ${name} forgives asks for, and never for nothing; or "open" again when the same thing is done again. ${name} may say they forgive when they have not: give what they feel; `;
}

/** What the character is about to do, as in "Before Mara answers Ana's latest message". */
function writeMoment({ character }: StoryCast, moment: Moment): string {
  switch (moment.kind) {
    case "answer":
      return `${character.name} ${moment.isCuttingIn ? "cuts in on" : "answers"} ${moment.to}'s latest message`;
    case "go-on":
      return `${character.name} goes on from their own latest message`;
    case "open":
      return `${character.name} opens the scene`;
  }
}

const CUTTING_IN = "They are interrupting: it is not their turn, and they speak up anyway.";

/** How several people's relationships are asked for, beside the one with the user's character. */
function writeOthersRule(cast: StoryCast): string {
  return `"others", the same change toward each of ${joinNames(cast.others.map(({ name }) => name))}, for those this moment changes something with: "name" and "relationshipChange" for each, or an empty list; `;
}

/** What Recall's first search is for: when there is a message, what it asks, which its own words may only point at. */
function writeFirstSearch(moment: Moment): string {
  return moment.kind === "open"
    ? "the place they are in and the people there"
    : `what the latest message asks or brings up, with everything it only points at, such as "it", "he", or "that night", named in full, as in "what the ferryman at Harrow charged Ana for the crossing" for "So how much did he want?"`;
}

/** Recall's instruction: what to search the character's memory for, as short queries. */
export function writeRecallTask(cast: StoryCast, moment: Moment, maxQueries: number): string {
  const { character } = cast;
  return `${OUTSIDE} Before ${writeMoment(cast, moment)}, write up to ${maxQueries} short searches of ${character.name}'s memory. The first is for ${writeFirstSearch(moment)}. The others are for what has happened to ${character.name}, or what ${character.name} knows, that bears on this moment even when nobody has mentioned it, as in "the night my brother locked me out in the snow". Memory holds what happened and what is true, so search for that, never for what somebody thinks now or will do next. Answer with "queries", a list of them.`;
}

/** What Appraise decides, as in "decide how they take Ana's latest message." */
function writeDecision({ persona }: StoryCast, moment: Moment): string {
  switch (moment.kind) {
    case "answer":
      return `how they take ${moment.to}'s latest message.${moment.isCuttingIn ? ` ${CUTTING_IN}` : ""}`;
    case "go-on":
      return "what they do next: nobody has answered their own latest message, and they go on.";
    case "open":
      return `how they open the scene, before ${persona.name} has said anything.`;
  }
}

/** Appraise's instruction, and on a second appraisal, the critic's note. */
export function writeAppraiseTask(
  cast: StoryCast,
  {
    moment,
    hasTools,
    hasDirections,
    maxNewGrudges,
    revision,
  }: {
    moment: Moment;
    hasTools: boolean;
    /** Whether any direction is in force, which the answer then says it followed or not. */
    hasDirections: boolean;
    maxNewGrudges: number;
    revision?: { appraisal: Appraisal; note: string } | undefined;
  },
): string {
  const { character, persona } = cast;
  const isOfSeveral = cast.others.length > 0;
  const parts = [
    `Think as ${character.name}, privately: ${isOfSeveral ? "nobody else ever" : `${persona.name} never`} sees this. Given who ${character.name} is, the scene, how they feel, their intentions and grudges, and what they recall, decide ${writeDecision(cast, moment)} Answer with: "notices", what ${character.name} notices; "feeling", how they feel about it and why; "wants", what they want now; "action", what they decide to do and say, in brief, the decision and not the prose; ${writeChangeRule(cast)} ${isOfSeveral ? writeOthersRule(cast) : ""}"changeCause", what in the story causes that change, or an empty string; ${writeGrudgeRule(cast, maxNewGrudges)}and "mood", their mood after this, in a sentence or two.`,
  ];
  if (hasDirections) {
    parts.push(
      'Answer also with "directions", the references of the directions above that you followed here, such as "d1", or an empty list. A direction that asks for a change in how they feel causes it.',
    );
  }
  if (hasTools) {
    parts.push(
      "Before answering, you may look up earlier messages by words or by their place in the story, or episodes of a kind, with the tools.",
    );
  }
  if (revision) {
    parts.push(
      `A first appraisal was:\n${writeAppraisal(cast, revision.appraisal)}\nA critic found it contradicts the story: ${revision.note}\nAppraise again with that in mind.`,
    );
  }
  return parts.join("\n\n");
}

/** Check's instruction: a critic's verdict on the appraisal. */
export function writeCheckTask(cast: StoryCast, { hasDirections }: { hasDirections: boolean }): string {
  const { character } = cast;
  return `${OUTSIDE} Act as a critic of ${character.name}'s appraisal above. Does it contradict ${character.name}'s personality, the scene, the facts, or how they feel, such as a change of mood the story gives no cause for, a grudge let go for nothing or sooner than how they forgive allows, a decision their limits rule out, or a fact they have wrong?${hasDirections ? " Following a direction is never a contradiction, whatever else it goes against." : ""} Answer with "verdict", "ok" or "contradiction", and "note": for a contradiction, one or two sentences saying what is wrong; for "ok", an empty string.`;
}

function writeRequest({ character, persona }: StoryCast, moment: Moment): string {
  switch (moment.kind) {
    case "answer":
      return `Write ${character.name}'s next message in the story, ${moment.isCuttingIn ? "cutting in on" : "answering"} ${moment.to}'s latest message.${moment.isCuttingIn ? ` ${CUTTING_IN}` : ""}`;
    case "go-on":
      return `Write ${character.name}'s next message in the story, going on from their own latest message.`;
    case "open":
      return `Write the message ${character.name} opens the story with: where they are, what is happening, and something ${persona.name} can answer.`;
  }
}

/** Speak's instruction, with the voice and the limits repeated right before the reply. */
export function writeSpeakTask(
  cast: StoryCast,
  { moment, hasAppraisal, repeatsVoice }: { moment: Moment; hasAppraisal: boolean; repeatsVoice: boolean },
): string {
  const { character, persona } = cast;
  const others = cast.others.map(({ name }) => name);
  const parts = [
    `${writeRequest(cast, moment)}${hasAppraisal ? ` Put the decision in the appraisal into ${character.name}'s own voice; do not decide again.` : ""}`,
  ];
  if (repeatsVoice) {
    parts.push(
      `${character.name}'s voice: ${character.personality.voice}\n${character.name}'s limits: ${character.personality.limits}`,
    );
  }
  parts.push(
    others.length
      ? `Write only ${character.name}'s words and actions, never those of ${joinNames([persona.name, ...others], "or")}. Reply with the message alone, without ${character.name}'s name in front of it.`
      : `Write only ${character.name}'s words and actions, never ${persona.name}'s. Reply with the message alone.`,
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

/**
 * Reflect's instruction, with the facts and intentions it may revise and what one reflection may add. With
 * several characters it says how many of the last messages are the exchange, since a character who was quiet
 * reads a longer one.
 */
export function writeReflectTask(
  cast: StoryCast,
  {
    pinned = [],
    facts,
    intentions,
    limits,
    exchangeLength,
  }: {
    /** What the user pinned, which Reflect neither changes nor repeats. */
    pinned?: readonly string[];
    facts: readonly ReferencedText[];
    intentions: readonly ReferencedText[];
    limits: Pick<SimulationValues, "maxNewEpisodes" | "maxNewFacts" | "maxNewIntentions" | "maxNewGrudges">;
    exchangeLength: number;
  },
): { reference: string; task: string } {
  const { character, persona } = cast;
  const isOfSeveral = cast.others.length > 0;
  const people = joinNames([persona.name, ...cast.others.map(({ name }) => name)]);
  const settled = pinned.length
    ? [
        section(
          "Settled for good",
          [
            "These are certain and already recorded: never record one of them again, nor anything that disagrees with one.",
            ...pinned.map((text) => `- ${text}`),
          ].join("\n"),
        ),
      ]
    : [];
  return {
    reference: [...settled, referenceList("Known facts", facts), referenceList("Known intentions", intentions)].join(
      "\n\n",
    ),
    task: `${OUTSIDE} Record what the latest exchange changed, as ${character.name}'s memory.${isOfSeveral ? ` The latest exchange is the last ${count(exchangeLength, "message")} above.` : ""} Keep only what lasts, and never record again what the known facts and intentions already say. Answer with: "scene", how things stand at the end of the latest exchange: where they are ("place"), who is present ("present"), the time and how much has passed ("time"), and the physical situation right now, such as an injury, the weather, a locked door, or who is holding what ("situation"). A scene given above is from before that exchange, so first check whether the story has since moved to another place, or to a later hour or day, which a few words between asterisks may be all that says; when it has, write the new place and time, and leave behind what no longer holds. The scene is replaced each time, so the state of the moment goes there and nowhere else; "episodes", what happened in the latest exchange that ${character.name} would still remember days later, one per event, never an event from earlier messages, which is already recorded, with "importance" to ${character.name} and "intensity", how strongly it affected them, each from 1 to 5: at most ${count(limits.maxNewEpisodes, "episode")}, or none; "facts", lasting truths about ${isOfSeveral ? people : persona.name}, the world, or other people that the known facts do not say, such as "the cat is called Tuppence", never a passing state such as who is holding what or where someone stands, one each: give a changed fact the "ref" of the known fact it replaces, and a new fact an empty "ref": at most ${count(limits.maxNewFacts, "new fact")}, or none; "intentions", real plans, promises, and goals, ${isOfSeveral ? `with the name of whose it is, such as ${character.name}, as its "holder"` : `${character.name}'s own ("holder": "character") or ${persona.name}'s ("holder": "user")`}, never just what someone is about to do next, each "open", "kept", or "broken": give a known intention whose status changed its "ref", and a new one an empty "ref": at most ${count(limits.maxNewIntentions, "new intention")}, or none; ${writeChangeRule(cast)} ${isOfSeveral ? writeOthersRule(cast) : ""}"changeCause", what caused that change, or an empty string; ${writeGrudgeRule(cast, limits.maxNewGrudges)}and "mood", how ${character.name} feels now and why, in a sentence or two.`,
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
    task: `${OUTSIDE} From the recent episodes, what has ${character.name} concluded, especially about ${joinNames([persona.name, ...cast.others.map(({ name }) => name)], "or")}, such as "they keep their promises, even when it costs them"? Answer with "beliefs": a belief the episodes contradict or strengthen, revised, with its "ref"; a new belief, with an empty "ref"; each with "episodeRefs", the episodes behind it. Leave out beliefs that stay as they are.`,
  };
}

/** The summary's instruction, with the messages it takes over. */
export function writeSummaryTask(
  cast: StoryCast,
  { retiring }: { retiring: readonly Message[] },
): { reference: string; task: string } {
  const { character } = cast;
  const lines = retiring.map((message) => `${nameOf(cast, message.author)}: ${message.text.replaceAll("\n", " ")}`);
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

/** What Turn is asked: who heard the latest message, and, unless that is settled, who speaks next. */
export interface TurnQuestion {
  /** The latest message's author, by name. */
  author: string;
  /** The characters who could have heard it, by name. */
  listeners: readonly string[];
  /** Who could speak next, by name; left out when somebody already is to, or the round is over. */
  speakers?: readonly string[];
  /** Whom the user last spoke to, by name, who answers the user unless the scene says otherwise. */
  lastSpokenTo?: string | undefined;
  /** True for the first answer of a round, which a character always gives. */
  isFirst: boolean;
}

/** One message as Turn reads it: who wrote it, who heard it when not everybody did, and the end of its text. */
export interface TurnLine {
  author: string;
  heardBy?: readonly string[];
  text: string;
}

/** A direction as Turn reads it: whose it is, by name, when it is not for everyone. */
export interface TurnDirection {
  text: string;
  character?: string;
}

/** Turn's request: whoever directs the scene, who knows all of it, and none of anybody's thoughts. */
export function writeTurn({
  persona,
  names,
  story,
  scene,
  lines,
  directions,
  question,
}: {
  persona: string;
  /** The characters who take part now. */
  names: readonly string[];
  story: Pick<Story, "scenario" | "relations" | "sideCharacters">;
  scene: MemoryEntryOf<"scene"> | undefined;
  lines: readonly TurnLine[];
  directions: readonly TurnDirection[];
  question: TurnQuestion;
}): Prompt {
  const instructions = [
    `You direct a roleplay between several people: ${joinNames(names)}, and ${persona}, whom the user plays. You decide who hears what and whose turn it is to speak, as it would go in a real room. You write none of the story.`,
  ];
  if (story.scenario.trim()) {
    instructions.push(`# Scenario\n${story.scenario.trim()}`);
  }
  if (story.relations?.trim()) {
    instructions.push(`# How they know each other\n${story.relations.trim()}`);
  }
  if (story.sideCharacters?.trim()) {
    instructions.push(
      `# Side characters\nWhoever speaks voices them, so none of them can be picked. When the latest message turns to one of them, whoever is there with them answers.\n${story.sideCharacters.trim()}`,
    );
  }
  const parts: string[] = [];
  if (scene) {
    parts.push(writeScene(scene));
  }
  parts.push(
    section(
      "The latest messages",
      lines
        .map(({ author, heardBy, text }) => {
          const heard = heardBy ? ` (heard by ${heardBy.length ? joinNames(heardBy) : "nobody else"})` : "";
          return `${author}${heard}: ${text}`;
        })
        .join("\n\n"),
    ),
  );
  if (directions.length) {
    parts.push(
      section(
        "Directions",
        [
          "From the user, on how to play this story. Follow each one that bears on who hears or who speaks.",
          ...directions.map(({ text, character }) => `- ${character ? `(for ${character} alone) ` : ""}${text}`),
        ].join("\n"),
      ),
    );
  }
  parts.push(section("Task", writeTurnTask(persona, question)));
  return { instructions: instructions.join("\n\n"), messages: [{ role: "user", content: parts.join("\n\n") }] };
}

function writeTurnTask(persona: string, { author, listeners, speakers, lastSpokenTo, isFirst }: TurnQuestion): string {
  const heard = `"heard", the names of those who heard or saw ${author}'s latest message, out of ${joinNames(listeners)}: everyone who is there, unless it was whispered, said out of earshot, or kept from them in some other way, and nobody who is somewhere else`;
  if (!speakers) {
    return `Answer with ${heard}.`;
  }
  const next = isFirst
    ? `who answers now, one of ${joinNames(speakers, "or")}. ${lastSpokenTo ? `${persona} was last speaking to ${lastSpokenTo}, who answers unless the latest message turns to somebody else, or somebody else would plainly cut in` : "Whoever the latest message turns to answers, or whoever would speak up first"}`
    : `whose turn it is now, one of ${joinNames([...speakers, persona], "or")}. Another character speaks when they have a reason to: they were asked, they would answer back, or they would not let this pass. It is ${persona}'s turn when the latest message asks or waits for ${persona}, or once the others have said what they had to say`;
  return `Answer with: ${heard}; "next", ${next}; and "isCuttingIn", true only when that person interrupts, speaking up when it was somebody else's turn.`;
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
