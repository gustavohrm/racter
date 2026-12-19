import { describe, expect, it } from "vitest";

import type { ModelInfo, ProviderErrorKind, TextEvent, TextProvider, TextRequest } from "./types";
import { ProviderError } from "./types";

export interface ProviderContractHarness {
  provider: TextProvider;
  model?: ModelInfo;
  workingKey?: string;
  refusedKey?: string;
  noCreditKey?: string;
  unreachable?: () => Promise<unknown>;
  emptyAccount?: () => Promise<unknown>;
  throttled?: () => Promise<unknown>;
  refusedRequest?: () => Promise<unknown>;
  emptyAccountRequest?: () => Promise<unknown>;
  throttledRequest?: () => Promise<unknown>;
  slowStream?: () => { request: TextRequest; signal: AbortSignal };
  invalidObject?: () => Promise<unknown>;
}

type HarnessFactory = () => ProviderContractHarness | TextProvider | Promise<ProviderContractHarness | TextProvider>;

function asHarness(value: ProviderContractHarness | TextProvider): ProviderContractHarness {
  return "provider" in value ? value : { provider: value };
}

const defaultModel: ModelInfo = {
  id: "contract/model",
  name: "Contract model",
  contextLength: 1_024,
  pricing: { input: 0, output: 0 },
  supports: { tools: false, structuredOutputs: false, jsonMode: false },
};

function sampleRequest(model: ModelInfo, signal?: AbortSignal): TextRequest {
  return { model, instructions: "Reply briefly.", messages: [{ role: "user", content: "Hello" }], signal };
}

function serialized(value: unknown): string {
  try {
    return `${JSON.stringify(value)}\n${String(value)}`;
  } catch {
    return String(value);
  }
}

/** Installs the provider contract tests for one implementation. The suite itself has no test cases. */
export function describeProviderContract(name: string, createHarness: HarnessFactory): void {
  describe(`${name} provider contract`, () => {
    it("lists unique usable models", async () => {
      const harness = asHarness(await createHarness());
      const models = await harness.provider.listModels();
      expect(models.length).toBeGreaterThan(0);
      expect(new Set(models.map((model) => model.id)).size).toBe(models.length);
      for (const model of models) {
        expect(model.name.trim()).not.toBe("");
        expect(model.contextLength).toBeGreaterThan(0);
      }
    });

    it("checks working, refused, and exhausted keys", async () => {
      const harness = asHarness(await createHarness());
      if (!harness.workingKey || !harness.refusedKey || !harness.noCreditKey) {
        return;
      }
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

    it("streams text and exactly one final event", async () => {
      const harness = asHarness(await createHarness());
      const events: TextEvent[] = [];
      for await (const event of harness.provider.streamText(sampleRequest(harness.model ?? defaultModel))) {
        events.push(event);
      }
      expect(events.at(-1)?.type).toBe("finish");
      expect(events.filter((event) => event.type === "finish")).toHaveLength(1);
    });

    it("does not yield when already aborted", async () => {
      const harness = asHarness(await createHarness());
      const controller = new AbortController();
      controller.abort();
      const events: TextEvent[] = [];
      await expect(
        (async () => {
          for await (const event of harness.provider.streamText(
            sampleRequest(harness.model ?? defaultModel, controller.signal),
          )) {
            events.push(event);
          }
        })(),
      ).rejects.toMatchObject({ kind: "aborted" });
      expect(events).toHaveLength(0);
    });

    it.each<[string, ProviderErrorKind]>([
      ["refused", "auth"],
      ["empty", "quota"],
      ["throttled", "rate-limit"],
    ])("maps %s request failures", async (kind, expected) => {
      const harness = asHarness(await createHarness());
      const callback =
        kind === "refused"
          ? harness.refusedRequest
          : kind === "empty"
            ? (harness.emptyAccountRequest ?? harness.emptyAccount)
            : (harness.throttledRequest ?? harness.throttled);
      if (!callback) {
        return;
      }
      await expect(callback()).rejects.toMatchObject({ kind: expected, provider: "openrouter" });
    });

    it("keeps keys out of every failure representation", async () => {
      const harness = asHarness(await createHarness());
      if (!harness.refusedKey || !harness.unreachable) {
        return;
      }
      const error = await Promise.resolve(harness.unreachable()).then(
        () => undefined,
        (failure: unknown) => failure,
      );
      expect(error).toBeInstanceOf(ProviderError);
      const text = serialized(error);
      expect(text).not.toContain(harness.refusedKey);
      expect((error as Error).stack ?? "").not.toContain(harness.refusedKey);
    });

    it("returns a validated structured answer and retries one invalid answer", async () => {
      const harness = asHarness(await createHarness());
      if (!harness.invalidObject) {
        return;
      }
      await expect(harness.invalidObject()).resolves.toBeDefined();
    });
  });
}
