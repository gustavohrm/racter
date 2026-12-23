import {
  INTENTION_STATUSES,
  PRESENT_ITEM_MAX,
  PRESENT_MAX,
  SHORT_TEXT_MAX,
  SUMMARY_TEXT_MAX,
  type MemoryEntry,
  type MemoryEntryOf,
  type MemoryKind,
} from "../memory/schema";
import { RELATIONSHIP_LEVELS, USER, type Relationship } from "../stories/schema";

/** How the details panel edits one value of a memory entry. */
export type FieldType = "text" | "area" | "lines" | "select";

export type FieldName =
  | "place"
  | "present"
  | "time"
  | "situation"
  | "text"
  | "mood"
  | "importance"
  | "intensity"
  | "holder"
  | "status"
  | "trust"
  | "affection"
  | "tension";

export interface Field {
  name: FieldName;
  type: FieldType;
  /** The most characters the field takes, which is where storage would refuse more; absent for a select. */
  max?: number;
}

/** What the form holds while an entry is edited: every value as the text the user sees and changes. */
export type Draft = Record<string, string>;

const WEIGHTS = ["1", "2", "3", "4", "5"];

const NEUTRAL: Relationship = { trust: 0, affection: 0, tension: 0 };

/** What the character feels toward the user's character, which is what the panel shows and edits. */
export function levelsTowardUser(entry: MemoryEntryOf<"emotions">): Relationship {
  return entry.relationships.find(({ person }) => person === USER)?.levels ?? NEUTRAL;
}

/** The values a select field offers, as raw values; the panel names them. `characterId` is whose memory it is. */
export function optionsOf(name: FieldName, characterId: string): readonly string[] {
  switch (name) {
    case "importance":
    case "intensity":
      return WEIGHTS;
    case "holder":
      return [characterId, USER];
    case "status":
      return INTENTION_STATUSES;
    case "trust":
    case "affection":
    case "tension":
      return ["-3", "-2", "-1", "0", "1", "2", "3"];
    default:
      return [];
  }
}

/** The fields the panel offers for a kind of entry, in the order they show. */
export function fieldsOf(kind: MemoryKind): Field[] {
  switch (kind) {
    case "scene":
      return [
        { name: "place", type: "text", max: SHORT_TEXT_MAX },
        // One name to a line, so the room for the lines' breaks comes on top of the names.
        { name: "present", type: "lines", max: PRESENT_MAX * (PRESENT_ITEM_MAX + 1) },
        { name: "time", type: "text", max: SHORT_TEXT_MAX },
        { name: "situation", type: "area", max: SHORT_TEXT_MAX },
      ];
    case "emotions":
      return [
        { name: "mood", type: "area", max: SHORT_TEXT_MAX },
        ...RELATIONSHIP_LEVELS.map((name): Field => ({ name, type: "select" })),
      ];
    case "episode":
      return [
        { name: "text", type: "area", max: SHORT_TEXT_MAX },
        { name: "importance", type: "select" },
        { name: "intensity", type: "select" },
      ];
    case "intention":
      return [
        { name: "text", type: "area", max: SHORT_TEXT_MAX },
        { name: "holder", type: "select" },
        { name: "status", type: "select" },
      ];
    case "summary":
      return [{ name: "text", type: "area", max: SUMMARY_TEXT_MAX }];
    case "fact":
    case "belief":
      return [{ name: "text", type: "area", max: SHORT_TEXT_MAX }];
  }
}

/** Turns an entry into the text its form starts with. */
export function toDraft(entry: MemoryEntry): Draft {
  switch (entry.kind) {
    case "scene":
      return { place: entry.place, present: entry.present.join("\n"), time: entry.time, situation: entry.situation };
    case "emotions":
      return {
        mood: entry.mood,
        trust: String(levelsTowardUser(entry).trust),
        affection: String(levelsTowardUser(entry).affection),
        tension: String(levelsTowardUser(entry).tension),
      };
    case "episode":
      return { text: entry.text, importance: String(entry.importance), intensity: String(entry.intensity) };
    case "intention":
      return { text: entry.text, holder: entry.holder, status: entry.status };
    case "summary":
    case "fact":
    case "belief":
      return { text: entry.text };
  }
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

function whole(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Puts a form's text back into the entry it came from.
 *
 * @remarks
 * What the form does not show is kept as it was: an episode's messages, a summary's last message, how many
 * quiet replies an emotion has had. Anything the form holds that storage would refuse comes back as an entry the
 * engine refuses, with a safe message, rather than being fixed up here.
 */
export function fromDraft(draft: Draft, entry: MemoryEntry): MemoryEntry {
  switch (entry.kind) {
    case "scene":
      return {
        ...entry,
        place: draft.place ?? entry.place,
        present: (draft.present ?? "")
          .split("\n")
          .map((name) => name.trim())
          .filter(Boolean),
        time: draft.time ?? entry.time,
        situation: draft.situation ?? entry.situation,
      };
    case "emotions":
      return {
        ...entry,
        mood: draft.mood ?? entry.mood,
        relationships: [
          {
            person: USER,
            quietReplies: { trust: 0, affection: 0, tension: 0 },
            ...entry.relationships.find(({ person }) => person === USER),
            levels: {
              trust: whole(draft.trust, levelsTowardUser(entry).trust),
              affection: whole(draft.affection, levelsTowardUser(entry).affection),
              tension: whole(draft.tension, levelsTowardUser(entry).tension),
            },
          },
          ...entry.relationships.filter(({ person }) => person !== USER),
        ],
      };
    case "episode":
      return {
        ...entry,
        text: draft.text ?? entry.text,
        importance: whole(draft.importance, entry.importance),
        intensity: whole(draft.intensity, entry.intensity),
      };
    case "intention":
      return {
        ...entry,
        text: draft.text ?? entry.text,
        holder: draft.holder || entry.holder,
        status: pick(draft.status, INTENTION_STATUSES, entry.status),
      };
    case "summary":
    case "fact":
    case "belief":
      return { ...entry, text: draft.text ?? entry.text };
  }
}
