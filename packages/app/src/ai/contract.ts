import { describe, expect, it } from "vitest";

import type { FinishReason, ModelInfo, ProviderErrorKind, TextEvent, TextProvider, TextRequest } from "./types";
import { ProviderError } from "./types";

export interface AbortScenario {
  run(): Promise<{ events: TextEvent[]; error: unknown }>;
}

export interface ObjectRetryScenario {
  run(): Promise<{ value: unknown; requests: readonly { instructions: string }[] }>;
}

export interface ToolScenario {
  run(): Promise<{
    offered: boolean;
    executeCount: number;
    invalidInputExecuteCount: number;
    callCount: number;
    invalidRejected: boolean;
  }>;
}

export interface ProviderContractHarness {
  provider: TextProvider;
  model: ModelInfo;
  workingKey: string;
  refusedKey: string;
  noCreditKey: string;
  requestPrompt: string;
  unreachableKeyCheck: () => Promise<unknown>;
  requestFailures: Readonly<Record<"auth" | "quota" | "rate-limit", () => Promise<unknown>>>;
  failurePaths: Readonly<Record<ProviderErrorKind, () => Promise<unknown>>>;
  abortMidStream: AbortScenario;
  validObject: () => Promise<unknown>;
  retryObject: ObjectRetryScenario;
  invalidObjectTwice: () => Promise<unknown>;
  /** A streamed reply the provider says cost $0.25; resolves to what `onCost` was told. */
  streamCosts: () => Promise<readonly number[]>;
  /** A structured answer retried once, at $0.25 and then $0.5; resolves to what `onCost` was told. */
  retryCosts: () => Promise<readonly number[]>;
  /** A request the provider's own filter turns away. */
  blockedRequest: () => Promise<unknown>;
  tools: ToolScenario;
}

type HarnessFactory = () => ProviderContractHarness | Promise<ProviderContractHarness>;

const finishReasons: readonly FinishReason[] = ["stop", "length", "content-filter", "other"];

function serialized(error: unknown): string {
  let json = "";
  try {
    json = JSON.stringify(error);
  } catch {
    json = "";
  }
  const cause = error instanceof Error ? error.cause : undefined;
  let causeJson = "";
  try {
    causeJson = JSON.stringify(cause);
  } catch {
    causeJson = "";
  }
  return `${json}\n${String(error)}\n${error instanceof Error ? (error.stack ?? "") : ""}\n${causeJson}\n${String(cause)}`;
}

async function rejected(callback: () => Promise<unknown>): Promise<unknown> {
  return callback().then(
    () => undefined,
    (error: unknown) => error,
  );
}

/** Installs the complete provider contract suite for one implementation. */
export function describeProviderContract(name: string, createHarness: HarnessFactory): void {
  describe(`${name} provider contract`, () => {
    it("lists each model with its complete advertised details", async () => {
      const harness = await createHarness();
      const models = await harness.provider.listModels();
      expect(models.length).toBeGreaterThan(0);
      expect(new Set(models.map((model) => model.id)).size).toBe(models.length);
      for (const model of models) {
        expect(model.id.trim()).not.toBe("");
        expect(model.name.trim()).not.toBe("");
        expect(model.contextLength).toBeGreaterThan(0);
        expect(model.pricing.input === null || Number.isFinite(model.pricing.input)).toBe(true);
        expect(model.pricing.output === null || Number.isFinite(model.pricing.output)).toBe(true);
        expect(typeof model.supports.tools).toBe("boolean");
        expect(typeof model.supports.structuredOutputs).toBe("boolean");
        expect(typeof model.supports.jsonMode).toBe("boolean");
      }
    });

    it("checks accepted, refused, and exhausted keys", async () => {
      const harness = await createHarness();
      await expect(harness.provider.checkKey(harness.workingKey)).resolves.toEqual({ valid: true });
      await expect(harness.provider.checkKey(harness.refusedKey)).resolves.toEqual({
        valid: false,
        reason: "rejected",
      });
      await expect(harness.provider.checkKey(harness.noCreditKey)).resolves.toEqual({
        valid: false,
        reason: "no-credit",
      });
    });

    it("throws network when key checking cannot reach an answer", async () => {
      const harness = await createHarness();
      await expect(harness.unreachableKeyCheck()).rejects.toMatchObject({
        provider: harness.provider.id,
        kind: "network",
      });
    });

    it("streams text events with one finish event last", async () => {
      const harness = await createHarness();
      const events: TextEvent[] = [];
      const request: TextRequest = {
        model: harness.model,
        instructions: harness.requestPrompt,
        messages: [{ role: "user", content: harness.requestPrompt }],
      };
      for await (const event of harness.provider.streamText(request)) {
        events.push(event);
      }
      expect(events.filter((event) => event.type === "finish")).toHaveLength(1);
      expect(events.at(-1)?.type).toBe("finish");
      expect(finishReasons).toContain((events.at(-1) as { type: "finish"; reason: FinishReason }).reason);
    });

    it("yields nothing when the request is already aborted", async () => {
      const harness = await createHarness();
      const controller = new AbortController();
      controller.abort();
      const events: TextEvent[] = [];
      const request: TextRequest = {
        model: harness.model,
        instructions: harness.requestPrompt,
        messages: [{ role: "user", content: harness.requestPrompt }],
        signal: controller.signal,
      };
      const error = await rejected(async () => {
        for await (const event of harness.provider.streamText(request)) {
          events.push(event);
        }
      });
      expect(error).toMatchObject({ provider: harness.provider.id, kind: "aborted" });
      expect(events).toHaveLength(0);
    });

    it("stops an in-flight stream after an emitted text event", async () => {
      const harness = await createHarness();
      const result = await harness.abortMidStream.run();
      expect(result.events.length).toBeGreaterThanOrEqual(1);
      expect(result.events.at(-1)?.type).toBe("text");
      expect(result.error).toMatchObject({ provider: harness.provider.id, kind: "aborted" });
    });

    it.each<["auth" | "quota" | "rate-limit", ProviderErrorKind]>([
      ["auth", "auth"],
      ["quota", "quota"],
      ["rate-limit", "rate-limit"],
    ])("maps %s request failures", async (kind, expected) => {
      const harness = await createHarness();
      await expect(harness.requestFailures[kind]()).rejects.toMatchObject({
        provider: harness.provider.id,
        kind: expected,
      });
    });

    it("keeps keys and request text out of every failure representation", async () => {
      const harness = await createHarness();
      for (const kind of [
        "auth",
        "quota",
        "rate-limit",
        "network",
        "unavailable",
        "invalid-request",
        "aborted",
        "unknown",
      ] as const) {
        // Keep each failure path separate so its representation is checked independently.
        // oxlint-disable-next-line no-await-in-loop
        const error = await rejected(harness.failurePaths[kind]);
        expect(error, `failure path ${kind} must reject`).toBeInstanceOf(ProviderError);
        const text = serialized(error);
        expect(text).not.toContain(harness.workingKey);
        expect(text).not.toContain(harness.requestPrompt);
      }
    });

    it("returns the validated structured answer", async () => {
      const harness = await createHarness();
      await expect(harness.validObject()).resolves.toEqual({ answer: "valid" });
    });

    it("retries one invalid structured answer and names the failure", async () => {
      const harness = await createHarness();
      const result = await harness.retryObject.run();
      expect(result.value).toEqual({ answer: "valid" });
      expect(result.requests).toHaveLength(2);
      expect(result.requests[1]?.instructions).toMatch(/answer|expected|required|invalid|valid/i);
    });

    it("throws invalid-output after the second invalid answer", async () => {
      const harness = await createHarness();
      await expect(harness.invalidObjectTwice()).rejects.toMatchObject({
        provider: harness.provider.id,
        kind: "invalid-output",
      });
    });

    it("says in the invalid-output cause why the last answer did not fit", async () => {
      const harness = await createHarness();
      const error = await harness.invalidObjectTwice().catch((caught: unknown) => caught);
      expect((error as Error).cause).toEqual({
        providerMessage: expect.stringMatching(/^The model returned an invalid structured answer: answer: \S/),
      });
    });

    it("reports what each request cost, the retry's as well", async () => {
      const harness = await createHarness();
      await expect(harness.streamCosts()).resolves.toEqual([0.25]);
      await expect(harness.retryCosts()).resolves.toEqual([0.25, 0.5]);
    });

    it("says which failures are the provider's filter turning a request away", async () => {
      const harness = await createHarness();
      await expect(harness.blockedRequest()).rejects.toMatchObject({ kind: "invalid-request", isBlocked: true });
      await expect(harness.failurePaths["invalid-request"]()).rejects.toMatchObject({
        kind: "invalid-request",
        isBlocked: false,
      });
    });

    it("offers tools only when supported, validates input, and respects the call limit", async () => {
      const harness = await createHarness();
      const result = await harness.tools.run();
      expect(result.offered).toBe(harness.model.supports.tools);
      expect(result.invalidInputExecuteCount).toBe(0);
      expect(result.invalidRejected).toBe(true);
      expect(result.callCount).toBeLessThanOrEqual(3);
      expect(result.executeCount).toBe(result.callCount);
    });
  });
}
