import type { MemoryVersion } from "../memory/schema";
import {
  settingsOf,
  type Branch,
  type Character,
  type Message,
  type ModelUse,
  type Persona,
  type Story,
} from "../stories/schema";
import type { SavedKey } from "./types";

export function character(overrides: Partial<Character> = {}): Character {
  return {
    id: "C",
    name: "Keeper",
    description: "Keeps the lighthouse.",
    personality: {
      traits: "Watchful",
      values: "Honesty",
      fears: "Fog",
      wants: "A clear sky",
      voice: "Quiet",
      limits: "Stays near the light",
      underStress: "Counts the waves",
      temperament: { mood: "Calm", relationship: { trust: 1, affection: 0, tension: -1 } },
    },
    openingMessage: "See that sail?",
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

export function persona(overrides: Partial<Persona> = {}): Persona {
  return {
    id: "P",
    name: "Sailor",
    description: "Sails the coast.",
    isDefault: false,
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

export function story(overrides: Partial<Story> = {}): Story {
  return {
    id: "A",
    cast: [{ characterId: "C" }],
    personaId: "P",
    title: "Landfall",
    scenario: "The tide is rising.",
    modelId: "test/model",
    createdAt: 2,
    updatedAt: 3,
    ...overrides,
  };
}

export function branch(overrides: Partial<Branch> = {}): Branch {
  return {
    id: "03",
    storyId: "A",
    name: "",
    through: [],
    ...settingsOf(story()),
    createdAt: 2,
    playedAt: 3,
    ...overrides,
  };
}

export function message(overrides: Partial<Message> = {}): Message {
  return {
    id: "02",
    storyId: "A",
    author: "C",
    heardBy: [],
    text: "The light is out.",
    thoughts: { appraisal: "Surprise", recalled: ["A storm passed."] },
    createdAt: 4,
    ...overrides,
  };
}

export function version(overrides: Partial<MemoryVersion> = {}): MemoryVersion {
  return {
    id: "V2",
    storyId: "A",
    characterId: "C",
    entryId: "lamp",
    afterMessageId: "02",
    source: "reflect",
    createdAt: 5,
    entry: { kind: "fact", text: "The lamp is broken." },
    embedding: { model: "test/embedding", vector: [0.5, -0.5] },
    ...overrides,
  };
}

/** Where a character last knew the story to stand. */
export function scene(overrides: Partial<MemoryVersion> = {}): MemoryVersion {
  const stored = version({
    entryId: "scene",
    entry: { kind: "scene", place: "The gallery", present: ["Keeper"], time: "Dusk", situation: "Rain" },
    ...overrides,
  });
  delete stored.embedding;
  return stored;
}

export function modelUse(overrides: Partial<ModelUse> = {}): ModelUse {
  return {
    id: "U2",
    modelId: "test/model",
    kind: "reply",
    storyId: "A",
    at: 6,
    cost: 0.25,
    refusal: "provider",
    ...overrides,
  };
}

export function savedKey(addedAt = 1): SavedKey {
  return { provider: "openrouter", key: crypto.randomUUID(), addedAt };
}
