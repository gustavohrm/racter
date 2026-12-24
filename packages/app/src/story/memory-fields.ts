import {
  GRUDGE_DEPTHS,
  GRUDGE_STATUSES,
  INTENTION_STATUSES,
  PRESENT_ITEM_MAX,
  PRESENT_MAX,
  SHORT_TEXT_MAX,
  SUMMARY_TEXT_MAX,
  type MemoryEntry,
  type MemoryEntryOf,
  type MemoryKind,
} from "../memory/schema";
import { feelingsToward } from "../simulation";
import type { Person } from "../stories/people";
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
  | "against"
  | "depth"
  | "mends"
  | "stage"
  | "trust"
  | "affection"
  | "tension";

export interface Field {
  name: FieldName;
  /** Whom a relationship level is toward, by id; absent for everything else. */
  person?: string;
  type: FieldType;
  /** The most characters the field takes, which is where storage would refuse more; absent for a select. */
  max?: number;
}

/** What the form holds while an entry is edited: every value as the text the user sees and changes. */
export type Draft = Record<string, string>;

const WEIGHTS = ["1", "2", "3", "4", "5"];

/** Whose memory an entry is part of, and who else is in the story with them. */
export interface MemoryCircle {
  self: Person;
  /** Everybody they can feel something about, the user's character first. */
  others: readonly Person[];
  /** Where they stand with somebody the story has not moved them on yet. */
  temperament: Relationship;
}

/** Where a field's value is kept in a draft. */
export function keyOf({ name, person }: Pick<Field, "name" | "person">): string {
  return person === undefined ? name : `${name} ${person}`;
}

/** What the character feels toward one person. */
export function levelsToward(entry: MemoryEntryOf<"emotions">, person: string, circle: MemoryCircle): Relationship {
  return feelingsToward(entry, person, circle.temperament).levels;
}

/** The values a select field offers, as raw values; the panel names them. */
export function optionsOf(name: FieldName, circle: MemoryCircle): readonly string[] {
  switch (name) {
    case "importance":
    case "intensity":
      return WEIGHTS;
    case "holder":
      return [circle.self.id, ...circle.others.map(({ id }) => id)];
    case "status":
      return INTENTION_STATUSES;
    case "against":
      return circle.others.map(({ id }) => id);
    case "depth":
      return GRUDGE_DEPTHS;
    case "stage":
      return GRUDGE_STATUSES;
    case "trust":
    case "affection":
    case "tension":
      return ["-3", "-2", "-1", "0", "1", "2", "3"];
    default:
      return [];
  }
}

/** The fields the panel offers for a kind of entry, in the order they show. */
export function fieldsOf(kind: MemoryKind, circle: MemoryCircle): Field[] {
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
        ...circle.others.flatMap(({ id }) =>
          RELATIONSHIP_LEVELS.map((name): Field => ({ name, person: id, type: "select" })),
        ),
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
    case "grudge":
      return [
        { name: "text", type: "area", max: SHORT_TEXT_MAX },
        { name: "against", type: "select" },
        { name: "depth", type: "select" },
        { name: "mends", type: "area", max: SHORT_TEXT_MAX },
        { name: "stage", type: "select" },
      ];
    case "summary":
      return [{ name: "text", type: "area", max: SUMMARY_TEXT_MAX }];
    case "fact":
    case "belief":
      return [{ name: "text", type: "area", max: SHORT_TEXT_MAX }];
  }
}

/** Turns an entry into the text its form starts with. */
export function toDraft(entry: MemoryEntry, circle: MemoryCircle): Draft {
  switch (entry.kind) {
    case "scene":
      return { place: entry.place, present: entry.present.join("\n"), time: entry.time, situation: entry.situation };
    case "emotions":
      return {
        mood: entry.mood,
        ...Object.fromEntries(
          circle.others.flatMap(({ id }) => {
            const levels = levelsToward(entry, id, circle);
            return RELATIONSHIP_LEVELS.map((name) => [keyOf({ name, person: id }), String(levels[name])]);
          }),
        ),
      };
    case "episode":
      return { text: entry.text, importance: String(entry.importance), intensity: String(entry.intensity) };
    case "intention":
      return { text: entry.text, holder: entry.holder, status: entry.status };
    case "grudge":
      return {
        text: entry.text,
        against: entry.person,
        depth: entry.depth,
        mends: entry.mends,
        stage: entry.status,
      };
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

/** What the character feels toward everyone, with the levels of a form in place of the ones it started from. */
function readFeelings(draft: Draft, entry: MemoryEntryOf<"emotions">, circle: MemoryCircle) {
  const ids = circle.others.map(({ id }) => id);
  return [
    ...ids.flatMap((person) => {
      const before = feelingsToward(entry, person, circle.temperament);
      const read = (name: keyof Relationship) => whole(draft[keyOf({ name, person })], before.levels[name]);
      const levels = { trust: read("trust"), affection: read("affection"), tension: read("tension") };
      // What pushed a level counts from where the level stood, so a corrected one starts over.
      const pushesOf = (name: keyof Relationship) => (levels[name] === before.levels[name] ? before.pushes[name] : 0);
      const pushes = { trust: pushesOf("trust"), affection: pushesOf("affection"), tension: pushesOf("tension") };
      // Somebody the story has not moved them on, and the user has not either, still rests at their temperament.
      const isKept = entry.relationships.includes(before) || person === USER;
      return isKept || RELATIONSHIP_LEVELS.some((name) => levels[name] !== before.levels[name])
        ? [{ ...before, levels, pushes }]
        : [];
    }),
    ...entry.relationships.filter(({ person }) => !ids.includes(person)),
  ];
}

/**
 * Puts a form's text back into the entry it came from.
 *
 * @remarks
 * What the form does not show is kept as it was: an episode's messages, a summary's last message, how many
 * quiet replies an emotion has had. Anything the form holds that storage would refuse comes back as an entry the
 * engine refuses, with a safe message, rather than being fixed up here.
 */
export function fromDraft(draft: Draft, entry: MemoryEntry, circle: MemoryCircle): MemoryEntry {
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
      return { ...entry, mood: draft.mood ?? entry.mood, relationships: readFeelings(draft, entry, circle) };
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
    case "grudge":
      return {
        ...entry,
        text: draft.text ?? entry.text,
        person: draft.against || entry.person,
        depth: pick(draft.depth, GRUDGE_DEPTHS, entry.depth),
        mends: draft.mends ?? entry.mends,
        status: pick(draft.stage, GRUDGE_STATUSES, entry.status),
      };
    case "summary":
    case "fact":
    case "belief":
      return { ...entry, text: draft.text ?? entry.text };
  }
}
