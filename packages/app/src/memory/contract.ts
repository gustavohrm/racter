import { is } from "@codenhub/validation";
import { beforeAll, describe, expect, it } from "vitest";

import { EmbeddingSchema } from "./schema";
import { EmbedderError, type Embedder } from "./types";

export interface EmbedderHarness {
  /** An embedder whose model loads, shared by the tests, so a real model loads once. */
  embedder: Embedder;
  /** Builds a fresh embedder whose model cannot be loaded, such as one pointed at a folder without the files. */
  createBroken: () => Embedder;
}

export interface EmbedderContractOptions {
  /** How long a test, or loading the harness, may take, in milliseconds. A real model needs a while to load. */
  timeout?: number;
}

/** Differences smaller than this are rounding: the same text can come out a few ulps apart between batches. */
const ROUNDING = 1e-4;

const TEXTS = [
  "Mara hid the stolen ledger under the floorboards of the inn.",
  "The rain kept falling on the harbour all night.",
  "He promised to come back before the festival.",
];

// By its tag rather than `instanceof`, which fails for an array cloned in another realm, as a test under jsdom
// gets from Node's structuredClone.
function expectFloat32Array(value: unknown) {
  expect(Object.prototype.toString.call(value)).toBe("[object Float32Array]");
}

function norm(vector: Float32Array): number {
  return Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
}

/** The largest difference between two vectors' numbers, or Infinity when their lengths differ. */
function largestDifference(actual: Float32Array | undefined, expected: Float32Array | undefined): number {
  if (!actual || !expected || actual.length !== expected.length) {
    return Infinity;
  }
  return Math.max(...actual.map((value, index) => Math.abs(value - expected[index]!)));
}

/**
 * Registers the tests every embedder must pass: the rules docs/architecture.md#embeddings lists.
 *
 * @param name - The implementation shown in the test report.
 * @param createHarness - Builds the embedders under test, once for the whole suite.
 * @param options - Limits for an implementation that is slow to load.
 */
export function describeEmbedderContract(
  name: string,
  createHarness: () => EmbedderHarness | Promise<EmbedderHarness>,
  options: EmbedderContractOptions = {},
): void {
  describe(`${name} embedder`, { timeout: options.timeout }, () => {
    let harness: EmbedderHarness;
    beforeAll(async () => {
      harness = await createHarness();
    }, options.timeout);

    it("returns one unit vector of the model's dimension per text", async () => {
      const vectors = await harness.embedder.embed(TEXTS);
      expect(vectors).toHaveLength(TEXTS.length);
      for (const vector of vectors) {
        expectFloat32Array(vector);
        expect(vector).toHaveLength(harness.embedder.dimensions);
        expect(Math.abs(norm(vector) - 1)).toBeLessThan(ROUNDING);
      }
    });

    it("keeps the order of the texts", async () => {
      const [first, second, third] = await harness.embedder.embed(TEXTS);
      const [thirdAgain, firstAgain, secondAgain] = await harness.embedder.embed([TEXTS[2]!, TEXTS[0]!, TEXTS[1]!]);
      expect(largestDifference(firstAgain, first)).toBeLessThan(ROUNDING);
      expect(largestDifference(secondAgain, second)).toBeLessThan(ROUNDING);
      expect(largestDifference(thirdAgain, third)).toBeLessThan(ROUNDING);
    });

    it("gives the same text the same vector, alone, in a list, and twice in one list", async () => {
      const [alone] = await harness.embedder.embed([TEXTS[0]!]);
      const [inList] = await harness.embedder.embed(TEXTS);
      const twice = await harness.embedder.embed([TEXTS[0]!, TEXTS[0]!]);
      expect(largestDifference(inList, alone)).toBeLessThan(ROUNDING);
      expect(largestDifference(twice[0], alone)).toBeLessThan(ROUNDING);
      expect(largestDifference(twice[1], alone)).toBeLessThan(ROUNDING);
    });

    it("gives different texts different vectors", async () => {
      const [first, second] = await harness.embedder.embed(TEXTS);
      const dot = first!.reduce((sum, value, index) => sum + value * second![index]!, 0);
      expect(dot).toBeLessThan(1 - ROUNDING);
    });

    it("returns an empty list for an empty list without loading the model", async () => {
      expect(await harness.embedder.embed([])).toEqual([]);
      // The broken model would fail if anything tried to load it.
      expect(await harness.createBroken().embed([])).toEqual([]);
    });

    it("names its model and dimension so a stored vector records them", async () => {
      const [vector] = await harness.embedder.embed([TEXTS[0]!]);
      expect(harness.embedder.model).toMatch(/\S/);
      expect(harness.embedder.dimensions).toBeGreaterThan(0);
      expect(is(EmbeddingSchema, { model: harness.embedder.model, vector: Array.from(vector!) })).toBe(true);
    });

    it("rejects with the signal's reason when the signal is already aborted", async () => {
      const reason = new Error("superseded");
      await expect(harness.embedder.embed(TEXTS, AbortSignal.abort(reason))).rejects.toBe(reason);
    });

    it("rejects with the signal's reason when aborted while running, and keeps working", async () => {
      const controller = new AbortController();
      const request = harness.embedder.embed(TEXTS, controller.signal);
      controller.abort();
      await expect(request).rejects.toBe(controller.signal.reason);
      expect(await harness.embedder.embed([TEXTS[0]!])).toHaveLength(1);
    });

    it("rejects every request with an EmbedderError when the model cannot be loaded", async () => {
      const broken = harness.createBroken();
      await expect(broken.embed(TEXTS)).rejects.toBeInstanceOf(EmbedderError);
      await expect(broken.embed([TEXTS[0]!])).rejects.toBeInstanceOf(EmbedderError);
    });
  });
}
