import { object, string } from "@codenhub/validation";

import { describeProviderContract } from "./contract";
import { createScriptedProvider } from "./scripted";
import { ProviderError } from "./types";
import type { ModelInfo, ObjectRequest, TextEvent, TextRequest, Tool } from "./types";

const model: ModelInfo = {
  id: "scripted/model",
  name: "Scripted",
  contextLength: 1_024,
  pricing: { input: 0, output: 0 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};
const answerSchema = object({ answer: string() });
const prompt = "contract prompt";
const keys = { working: "working-key", refused: "refused-key", empty: "empty-key" };

function textRequest(providerModel = model, signal?: AbortSignal): TextRequest {
  return { model: providerModel, instructions: prompt, messages: [{ role: "user", content: prompt }], signal };
}

function failureRequest(
  kind: "auth" | "quota" | "rate-limit" | "network" | "unavailable" | "invalid-request" | "unknown",
) {
  const provider = createScriptedProvider({ streamReplies: [{ chunks: [], failure: { kind, at: 0 } }] });
  return consume(provider.streamText(textRequest()));
}

async function consume(stream: AsyncIterable<TextEvent>): Promise<unknown> {
  for await (const event of stream) {
    void event;
  }
  return undefined;
}

function objectRequest(providerModel = model, tools?: readonly Tool<never>[]): ObjectRequest<{ answer: string }> {
  return {
    ...textRequest(providerModel),
    name: "answer",
    schema: answerSchema,
    tools,
    maxToolCalls: 3,
  };
}

function createHarness() {
  const provider = createScriptedProvider({
    models: [model],
    keyAnswers: {
      [keys.working]: { valid: true },
      [keys.refused]: { valid: false, reason: "rejected" },
      [keys.empty]: { valid: false, reason: "no-credit" },
      "network-key": "network",
    },
    streamReplies: [{ chunks: ["hello"], finishReason: "stop" }],
  });
  const requestFailure = (kind: "auth" | "quota" | "rate-limit") => failureRequest(kind);
  const failurePaths = {
    auth: () => failureRequest("auth"),
    quota: () => failureRequest("quota"),
    "rate-limit": () => failureRequest("rate-limit"),
    network: () => failureRequest("network"),
    unavailable: () => failureRequest("unavailable"),
    "invalid-request": () => failureRequest("invalid-request"),
    "invalid-output": async () => {
      throw new ProviderError({ provider: "openrouter", kind: "invalid-output" });
    },
    aborted: async () => {
      const controller = new AbortController();
      controller.abort();
      return consume(createScriptedProvider().streamText(textRequest(model, controller.signal)));
    },
    unknown: () => failureRequest("unknown"),
  } as const;
  const abortMidStream = {
    async run() {
      const controller = new AbortController();
      const events: TextEvent[] = [];
      let delays = 0;
      const delayed = createScriptedProvider({
        streamReplies: [{ chunks: ["first", "second"], delayMs: 1 }],
        scheduler: {
          delay: async (_ms, signal) => {
            if (delays++ === 0) {
              return;
            }
            await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
          },
        },
      });
      const run = (async () => {
        try {
          for await (const event of delayed.streamText(textRequest(model, controller.signal))) {
            events.push(event);
            if (events.length === 1) {
              controller.abort();
            }
          }
          return undefined;
        } catch (error) {
          return error;
        }
      })();
      return { events, error: await run };
    },
  };
  const validObject = () =>
    createScriptedProvider({ objectReplies: [{ value: { answer: "valid" } }] }).generateObject(objectRequest());
  const retryObject = {
    async run() {
      const requests: { instructions: string }[] = [];
      const retry = createScriptedProvider({
        objectReplies: [{ value: { answer: 1 } }, { value: { answer: "valid" } }],
        objectRequestObserver: (request) => requests.push({ instructions: request.instructions }),
      });
      return { value: await retry.generateObject(objectRequest()), requests };
    },
  };
  const invalidObjectTwice = () =>
    createScriptedProvider({ objectReplies: [{ value: {} }, { value: {} }] }).generateObject(objectRequest());
  const streamCosts = async () => {
    const costs: number[] = [];
    await consume(
      createScriptedProvider({ streamReplies: [{ chunks: ["hello"], cost: 0.25 }] }).streamText({
        ...textRequest(),
        onCost: (dollars) => costs.push(dollars),
      }),
    );
    return costs;
  };
  const retryCosts = async () => {
    const costs: number[] = [];
    await createScriptedProvider({
      objectReplies: [
        { value: { answer: 1 }, cost: 0.25 },
        { value: { answer: "valid" }, cost: 0.5 },
      ],
    }).generateObject({ ...objectRequest(), onCost: (dollars) => costs.push(dollars) });
    return costs;
  };
  const blockedRequest = () =>
    consume(
      createScriptedProvider({
        streamReplies: [{ chunks: [], failure: { kind: "invalid-request", at: 0, isBlocked: true } }],
      }).streamText(textRequest()),
    );
  const tool = (input: unknown, signal: AbortSignal | undefined) =>
    Promise.resolve(`tool:${String((input as { value: string }).value)}:${String(signal?.aborted)}`);
  const toolDefinition = {
    name: "lookup",
    description: "Look up a value",
    input: object({ value: string() }),
    execute: tool,
  } as Tool<never>;
  const tools = {
    async run() {
      let offered = false;
      let executeCount = 0;
      let invalidInputExecuteCount = 0;
      const invalidProvider = createScriptedProvider({
        objectReplies: [{ value: { answer: "valid" }, toolCalls: [{ name: "lookup", input: {} }] }],
      });
      let invalidRejected = false;
      try {
        await invalidProvider.generateObject(objectRequest(model, [toolDefinition]));
      } catch {
        invalidRejected = true;
      }
      const validProvider = createScriptedProvider({
        objectReplies: [
          {
            value: { answer: "valid" },
            toolCalls: [
              { name: "lookup", input: { value: "one" } },
              { name: "lookup", input: { value: "two" } },
              { name: "lookup", input: { value: "three" } },
              { name: "lookup", input: { value: "four" } },
            ],
          },
        ],
        objectRequestObserver: (request) => {
          offered = (request.tools?.length ?? 0) > 0;
        },
      });
      const executingTool = {
        ...toolDefinition,
        execute: async (input: never, signal: AbortSignal | undefined) => {
          executeCount += 1;
          return tool(input, signal);
        },
      } as Tool<never>;
      await validProvider.generateObject(objectRequest(model, [executingTool]));
      if (!model.supports.tools) {
        invalidInputExecuteCount = executeCount;
      }
      return { offered, executeCount, invalidInputExecuteCount, callCount: executeCount, invalidRejected };
    },
  };
  return {
    provider,
    model,
    workingKey: keys.working,
    refusedKey: keys.refused,
    noCreditKey: keys.empty,
    requestPrompt: prompt,
    unreachableKeyCheck: async () => {
      await provider.checkKey("network-key");
    },
    requestFailures: {
      auth: () => requestFailure("auth"),
      quota: () => requestFailure("quota"),
      "rate-limit": () => requestFailure("rate-limit"),
    },
    failurePaths,
    abortMidStream,
    validObject,
    retryObject,
    invalidObjectTwice,
    streamCosts,
    retryCosts,
    blockedRequest,
    tools,
  };
}

describeProviderContract("scripted", createHarness);
