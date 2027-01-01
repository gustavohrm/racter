import { object, string } from "@codenhub/validation";
import { describe, expect, it } from "vitest";

import { describeProviderContract } from "./contract";
import { parseRetryAfter } from "./errors";
import { createOpenRouterProvider } from "./openrouter";
import { ProviderError } from "./types";
import type { ModelInfo, TextEvent, TextProvider, TextRequest, Tool } from "./types";

const OPENROUTER = "https://openrouter.ai";
const WORKING_KEY = "working-key";
const REFUSED_KEY = "refused-key";
const EMPTY_KEY = "empty-key";
const PROMPT = "contract prompt";
const answerSchema = object({ answer: string() });

const allModel: ModelInfo = {
  id: "openai/gpt-4o-mini",
  name: "GPT",
  contextLength: 8_192,
  pricing: { input: 1, output: 2 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};
const baseModel = {
  id: allModel.id,
  name: allModel.name,
  context_length: allModel.contextLength,
  pricing: { prompt: "0.000001", completion: "0.000002" },
  supported_parameters: ["tools", "structured_outputs", "response_format"],
};

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const MODERATION = {
  error: {
    code: 403,
    message: "Input was flagged",
    metadata: { reasons: ["violence"], flagged_input: PROMPT, provider_name: "Test", model_slug: "test/model" },
  },
};

function streamResponse(parts: readonly unknown[]): Response {
  return new Response([...parts.map((part) => `data: ${JSON.stringify(part)}`), "data: [DONE]", ""].join("\n\n"), {
    headers: { "content-type": "text/event-stream" },
  });
}

/** The same answer as `chatResponse`, with what OpenRouter says it cost. */
function pricedResponse(content: string, cost: unknown): Response {
  return jsonResponse({
    id: "response",
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, cost },
  });
}

function pricedStream(cost: unknown): Response {
  return streamResponse([
    { choices: [{ delta: { content: "ok" }, finish_reason: null }] },
    { choices: [{ delta: {}, finish_reason: "stop" }] },
    { choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, cost } },
  ]);
}

function chatResponse(content: string, finishReason = "stop", toolCalls?: unknown[]): Response {
  return jsonResponse({
    id: "response",
    choices: [
      {
        message: { role: "assistant", content, ...(toolCalls ? { tool_calls: toolCalls } : {}) },
        finish_reason: finishReason,
      },
    ],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
}

function bodyOf(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

function instructionOf(body: Record<string, unknown>): string {
  const messages = body.messages as Array<{ role: string; content: unknown }>;
  return messages
    .map((message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content)))
    .join("\n");
}

async function consume(provider: TextProvider, request: TextRequest): Promise<unknown> {
  for await (const event of provider.streamText(request)) {
    void event;
  }
  return undefined;
}

function streamFailure(response: Response | Error): () => Promise<unknown> {
  const provider = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => {
      if (response instanceof Error) {
        throw response;
      }
      return response.clone();
    },
  });
  return () =>
    consume(provider, { model: allModel, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] });
}

function objectProvider(
  replies: readonly Response[],
  onBody?: (body: Record<string, unknown>) => void,
  listedModel: typeof baseModel & { reasoning?: unknown } = baseModel,
): TextProvider {
  let index = 0;
  return createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async (input, init) => {
      if (String(input).endsWith("/chat/completions")) {
        const body = bodyOf(init);
        onBody?.(body);
        const reply = replies[Math.min(index, replies.length - 1)];
        index += 1;
        return reply!;
      }
      return jsonResponse({ data: [listedModel] });
    },
  });
}

function createOpenRouterHarness() {
  const baseFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url === `${OPENROUTER}/api/v1/models`) {
      return jsonResponse({ data: [baseModel, baseModel] });
    }
    if (url === `${OPENROUTER}/api/v1/key`) {
      const authorization = new Headers(init?.headers).get("authorization");
      if (authorization === `Bearer ${REFUSED_KEY}`) {
        return jsonResponse({ error: { code: 401, message: "refused" } }, 401);
      }
      if (authorization === `Bearer ${EMPTY_KEY}`) {
        return jsonResponse({ data: { limit_remaining: 0 } });
      }
      if (authorization === "Bearer network-key") {
        throw new TypeError("network failure");
      }
      return jsonResponse({ data: { limit_remaining: 10 } });
    }
    if (url === `${OPENROUTER}/api/v1/chat/completions`) {
      return streamResponse([
        { choices: [{ delta: { content: "hello" }, finish_reason: null }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
      ]);
    }
    throw new Error(`Unexpected URL ${url}`);
  };
  const provider = createOpenRouterProvider({ getKey: async () => WORKING_KEY, fetch: baseFetch });
  const requestFailure = (status: number, headers?: HeadersInit) =>
    streamFailure(jsonResponse({ error: { code: status, message: "failure" } }, status, headers));
  const failurePaths = {
    auth: requestFailure(401),
    quota: streamFailure(streamResponse([{ error: { code: 402, message: "quota" } }])),
    "rate-limit": requestFailure(429, { "retry-after": "2" }),
    network: streamFailure(new TypeError("network failure")),
    unavailable: requestFailure(503),
    "invalid-request": requestFailure(400),
    "invalid-output": async () => {
      throw new ProviderError({ provider: "openrouter", kind: "invalid-output" });
    },
    aborted: async () => {
      const controller = new AbortController();
      controller.abort();
      return consume(provider, {
        model: allModel,
        instructions: PROMPT,
        messages: [{ role: "user", content: PROMPT }],
        signal: controller.signal,
      });
    },
    unknown: streamFailure(new Error("unknown failure")),
  } as const;
  const abortMidStream = {
    async run() {
      const controller = new AbortController();
      const events: TextEvent[] = [];
      const encoder = new TextEncoder();
      const streamProvider = createOpenRouterProvider({
        getKey: async () => WORKING_KEY,
        fetch: async () =>
          new Response(
            new ReadableStream({
              start(controllerForStream) {
                controllerForStream.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ choices: [{ delta: { content: "first" }, finish_reason: null }] })}\n\n`,
                  ),
                );
                controller.signal.addEventListener("abort", () => controllerForStream.close(), { once: true });
              },
            }),
            { headers: { "content-type": "text/event-stream" } },
          ),
      });
      let error: unknown;
      try {
        for await (const event of streamProvider.streamText({
          model: allModel,
          instructions: PROMPT,
          messages: [{ role: "user", content: PROMPT }],
          signal: controller.signal,
        })) {
          events.push(event);
          if (event.type === "text") {
            controller.abort();
          }
        }
      } catch (caught) {
        error = caught;
      }
      return { events, error };
    },
  };
  const validObject = () =>
    objectProvider([chatResponse(JSON.stringify({ answer: "valid" }))]).generateObject({
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
    });
  const retryObject = {
    async run() {
      const requests: { instructions: string }[] = [];
      const retry = objectProvider(
        [chatResponse(JSON.stringify({ answer: 1 })), chatResponse(JSON.stringify({ answer: "valid" }))],
        (body) => requests.push({ instructions: instructionOf(body) }),
      );
      return {
        value: await retry.generateObject({
          model: allModel,
          instructions: PROMPT,
          messages: [{ role: "user", content: PROMPT }],
          name: "answer",
          schema: answerSchema,
        }),
        requests,
      };
    },
  };
  const invalidObjectTwice = () =>
    objectProvider([
      chatResponse(JSON.stringify({ answer: 1 })),
      chatResponse(JSON.stringify({ answer: 2 })),
    ]).generateObject({
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
    });
  const streamCosts = async () => {
    const costs: number[] = [];
    await consume(objectProvider([pricedStream(0.25)]), {
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      onCost: (dollars) => costs.push(dollars),
    });
    return costs;
  };
  const retryCosts = async () => {
    const costs: number[] = [];
    await objectProvider([
      pricedResponse(JSON.stringify({ answer: 1 }), 0.25),
      pricedResponse(JSON.stringify({ answer: "valid" }), 0.5),
    ]).generateObject({
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
      onCost: (dollars) => costs.push(dollars),
    });
    return costs;
  };
  const tools = {
    async run() {
      let offered = false;
      let executeCount = 0;
      const toolInput = object({ value: string() }) as unknown as Tool<never>["input"];
      const invalidTool: Tool<never> = {
        name: "lookup",
        description: "Look up a value",
        input: toolInput,
        execute: async () => {
          executeCount += 1;
          return "bad";
        },
      };
      const toolCall = (argumentsValue: string) => [
        { id: "call", type: "function", function: { name: "lookup", arguments: argumentsValue } },
      ];
      let invalidRejected = false;
      try {
        await objectProvider([chatResponse("", "tool_calls", toolCall("{}"))]).generateObject({
          model: allModel,
          instructions: PROMPT,
          messages: [{ role: "user", content: PROMPT }],
          name: "answer",
          schema: answerSchema,
          tools: [invalidTool],
        });
      } catch {
        invalidRejected = true;
      }
      const validTool: Tool<never> = {
        ...invalidTool,
        execute: async () => {
          executeCount += 1;
          return "looked up";
        },
      };
      const valid = objectProvider(
        [
          chatResponse("", "tool_calls", toolCall('{"value":"one"}')),
          chatResponse(JSON.stringify({ answer: "valid" })),
        ],
        (body) => {
          offered = Array.isArray(body.tools);
        },
      );
      await valid.generateObject({
        model: allModel,
        instructions: PROMPT,
        messages: [{ role: "user", content: PROMPT }],
        name: "answer",
        schema: answerSchema,
        tools: [validTool],
        maxToolCalls: 3,
      });
      return { offered, executeCount, invalidInputExecuteCount: 0, callCount: executeCount, invalidRejected };
    },
  };
  return {
    provider,
    model: allModel,
    workingKey: WORKING_KEY,
    refusedKey: REFUSED_KEY,
    noCreditKey: EMPTY_KEY,
    requestPrompt: PROMPT,
    unreachableKeyCheck: async () => {
      await provider.checkKey("network-key");
    },
    requestFailures: {
      auth: requestFailure(401),
      quota: requestFailure(402),
      "rate-limit": requestFailure(429, { "retry-after": "2" }),
    },
    failurePaths,
    abortMidStream,
    validObject,
    retryObject,
    invalidObjectTwice,
    streamCosts,
    retryCosts,
    blockedRequest: streamFailure(jsonResponse(MODERATION, 403)),
    tools,
  };
}

describeProviderContract("openrouter", createOpenRouterHarness);

it("parses Retry-After seconds and HTTP dates", () => {
  expect(parseRetryAfter("2", 1_000)).toBe(2_000);
  expect(parseRetryAfter(new Date(4_000).toUTCString(), 1_000)).toBe(3_000);
});

it.each([
  { mandatory: false, supported_efforts: ["high", "low", "none"], expected: { effort: "none" } },
  { mandatory: false, supported_efforts: ["high", "low"], expected: { enabled: false } },
  { mandatory: false, supported_efforts: undefined, expected: { enabled: false } },
  { mandatory: true, supported_efforts: ["max", "high", "low"], expected: { effort: "low" } },
  { mandatory: true, supported_efforts: ["high", "low", "minimal"], expected: { effort: "minimal" } },
  { mandatory: true, supported_efforts: null, expected: { effort: "minimal" } },
  { mandatory: true, supported_efforts: undefined, expected: undefined },
  { mandatory: undefined, supported_efforts: undefined, expected: undefined },
])(
  "asks for the least reasoning on streamed and structured replies with mandatory=$mandatory and efforts=$supported_efforts",
  async ({ mandatory, supported_efforts, expected }) => {
    const settings: unknown[] = [];
    const provider = objectProvider(
      [
        streamResponse([
          { choices: [{ delta: { content: "ok" }, finish_reason: null }] },
          { choices: [{ delta: {}, finish_reason: "stop" }] },
        ]),
        chatResponse('{"answer":"ok"}'),
      ],
      (body) => settings.push(body.reasoning),
      { ...baseModel, supported_parameters: ["reasoning"], reasoning: { mandatory, supported_efforts } },
    );
    const [model] = await provider.listModels();
    const request = { model: model!, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] } as const;
    await consume(provider, request);
    await provider.generateObject({ ...request, name: "answer", schema: answerSchema });
    expect(settings).toEqual([expected, expected]);
  },
);

it("leaves reasoning alone when the model does not support the parameter", async () => {
  const settings: unknown[] = [];
  const provider = objectProvider([chatResponse('{"answer":"ok"}')], (body) => settings.push(body.reasoning), {
    ...baseModel,
    reasoning: { mandatory: false },
  });
  const [model] = await provider.listModels();
  const answer = await provider.generateObject({
    model: model!,
    instructions: PROMPT,
    messages: [{ role: "user", content: PROMPT }],
    name: "answer",
    schema: answerSchema,
  });
  expect(answer).toEqual({ answer: "ok" });
  expect(settings).toEqual([undefined]);
});

it("keeps the judge's default reasoning even when the same model plays the story", async () => {
  const settings: unknown[] = [];
  const provider = objectProvider(
    [chatResponse('{"answer":"play"}'), chatResponse('{"answer":"judge"}')],
    (body) => settings.push(body.reasoning),
    {
      ...baseModel,
      supported_parameters: ["reasoning"],
      reasoning: { mandatory: true, supported_efforts: ["high", "low"] },
    },
  );
  const [model] = await provider.listModels();
  const request = {
    model: model!,
    instructions: PROMPT,
    messages: [{ role: "user", content: PROMPT }],
    name: "answer",
    schema: answerSchema,
  } as const;
  await provider.generateObject(request);
  await provider.generateObject({ ...request, useDefaultReasoning: true });
  expect(settings).toEqual([{ effort: "low" }, undefined]);
});

it("selects structured, JSON, and instruction-only output tiers", async () => {
  const captures: Record<string, Record<string, unknown>> = {};
  const make = (name: string) =>
    objectProvider([chatResponse(JSON.stringify({ answer: "valid" }))], (body) => {
      captures[name] = body;
    });
  const request = (provider: TextProvider, supports: ModelInfo["supports"]) =>
    provider.generateObject({
      model: { ...allModel, supports },
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
    });
  await request(make("structured"), {
    tools: false,
    structuredOutputs: true,
    jsonMode: true,
  });
  await request(make("json"), {
    tools: false,
    structuredOutputs: false,
    jsonMode: true,
  });
  await request(make("plain"), {
    tools: false,
    structuredOutputs: false,
    jsonMode: false,
  });
  expect(captures.structured?.response_format).toMatchObject({ type: "json_schema" });
  expect(captures.json?.response_format).toEqual({ type: "json_object" });
  expect(captures.plain?.response_format).toBeUndefined();
  expect(instructionOf(captures.json!)).toContain("properties");
  expect(instructionOf(captures.plain!)).toContain("properties");
});

// Prompt caching needs every step of a reply to start with the same text, whatever the model supports.
it("keeps the system message to the request's instructions and puts the answer format last", async () => {
  const systems: unknown[] = [];
  for (const supports of [
    { tools: false, structuredOutputs: true, jsonMode: true },
    { tools: false, structuredOutputs: false, jsonMode: true },
    { tools: false, structuredOutputs: false, jsonMode: false },
  ]) {
    let body: Record<string, unknown> | undefined;
    const provider = objectProvider([chatResponse(JSON.stringify({ answer: "valid" }))], (captured) => {
      body = captured;
    });
    // Each tier is checked on its own request, in turn.
    // oxlint-disable-next-line no-await-in-loop
    await provider.generateObject({
      model: { ...allModel, supports },
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
    });
    const messages = body?.messages as Array<{ role: string; content: unknown }>;
    systems.push(messages[0]);
    expect(messages[0]?.role).toBe("system");
    expect(JSON.stringify(messages[0])).not.toContain("properties");
    expect(JSON.stringify(messages.at(-1)?.content).includes("properties")).toBe(!supports.structuredOutputs);
  }
  expect(systems[1]).toEqual(systems[0]);
  expect(systems[2]).toEqual(systems[0]);
});

it("sends tools and structured output together and returns tool results before the answer", async () => {
  const bodies: Record<string, unknown>[] = [];
  let executed = 0;
  const toolInput = object({ value: string() }) as unknown as Tool<never>["input"];
  const lookup: Tool<never> = {
    name: "lookup",
    description: "Look up a value",
    input: toolInput,
    execute: async () => {
      executed += 1;
      return "looked up";
    },
  };
  const provider = objectProvider(
    [
      chatResponse("", "tool_calls", [
        { id: "call", type: "function", function: { name: "lookup", arguments: '{"value":"one"}' } },
      ]),
      chatResponse(JSON.stringify({ answer: "valid" })),
    ],
    (body) => bodies.push(body),
  );
  await provider.generateObject({
    model: allModel,
    instructions: PROMPT,
    messages: [{ role: "user", content: PROMPT }],
    name: "answer",
    schema: answerSchema,
    tools: [lookup],
  });
  expect(executed).toBe(1);
  expect(bodies[0]?.tools).toBeDefined();
  expect(bodies[0]?.response_format).toMatchObject({ type: "json_schema" });
  expect(JSON.stringify(bodies[1]?.messages)).toContain('"tool"');
  expect(JSON.stringify(bodies[1]?.messages)).toContain("looked up");
});

it("maps a 500 key check and a fetch TypeError to network", async () => {
  const serverError = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async (input) =>
      String(input).endsWith("/key")
        ? jsonResponse({ error: { code: 500, message: "down" } }, 500)
        : jsonResponse({ data: [baseModel] }),
  });
  await expect(serverError.checkKey(WORKING_KEY)).rejects.toMatchObject({ kind: "network" });
  const fetchError = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => {
      throw new TypeError("offline");
    },
  });
  await expect(fetchError.checkKey(WORKING_KEY)).rejects.toMatchObject({ kind: "network" });
});

it("says no key is saved, and sends nothing, when there is none", async () => {
  const fetched: string[] = [];
  const provider = createOpenRouterProvider({
    getKey: async () => undefined,
    fetch: async (input) => {
      fetched.push(String(input));
      return jsonResponse({});
    },
  });
  const request = {
    model: allModel,
    instructions: PROMPT,
    messages: [{ role: "user" as const, content: PROMPT }],
  };
  const missing = { kind: "auth", code: "provider.no-key" };

  await expect(consume(provider, request)).rejects.toMatchObject(missing);
  await expect(provider.generateObject({ ...request, name: "answer", schema: answerSchema })).rejects.toMatchObject(
    missing,
  );
  expect(fetched).toEqual([]);
});

it("does not call a key refused when it only spent its own limit", async () => {
  const spent = { error: { code: 403, message: "Key limit", metadata: { limit_source: "openrouter_key_limit" } } };
  const provider = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => jsonResponse(spent, 403),
  });
  await expect(provider.checkKey(WORKING_KEY)).resolves.toEqual({ valid: false, reason: "no-credit" });
});

it("sends keys only in Authorization headers and only to OpenRouter", async () => {
  const seen: { url: string; authorization: string | null }[] = [];
  const provider = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async (input, init) => {
      seen.push({ url: String(input), authorization: new Headers(init?.headers).get("authorization") });
      if (String(input).endsWith("/models")) {
        return jsonResponse({ data: [baseModel] });
      }
      if (String(input).endsWith("/key")) {
        return jsonResponse({ data: { limit_remaining: 10 } });
      }
      return streamResponse([
        { choices: [{ delta: { content: "ok" }, finish_reason: null }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
      ]);
    },
  });
  await provider.listModels();
  await provider.checkKey(WORKING_KEY);
  await consume(provider, { model: allModel, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] });
  expect(seen.every((item) => new URL(item.url).origin === OPENROUTER)).toBe(true);
  expect(seen.filter((item) => item.url.endsWith("/models"))[0]?.authorization).toBeNull();
  expect(seen.filter((item) => item.url.endsWith("/key"))[0]?.authorization).toBe(`Bearer ${WORKING_KEY}`);
  expect(seen.filter((item) => item.url.endsWith("/chat/completions"))[0]?.authorization).toBe(`Bearer ${WORKING_KEY}`);
});

it("surfaces content filtering, mid-stream errors, and Retry-After", async () => {
  const contentFilter = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () =>
      streamResponse([
        { choices: [{ delta: { content: "x" }, finish_reason: null }] },
        { choices: [{ delta: {}, finish_reason: "content_filter" }] },
      ]),
  });
  const events: TextEvent[] = [];
  for await (const event of contentFilter.streamText({
    model: allModel,
    instructions: PROMPT,
    messages: [{ role: "user", content: PROMPT }],
  })) {
    events.push(event);
  }
  expect(events.at(-1)).toEqual({ type: "finish", reason: "content-filter" });
  const midStream = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => streamResponse([{ error: { code: 402, message: "quota" } }]),
  });
  await expect(
    consume(midStream, { model: allModel, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] }),
  ).rejects.toMatchObject({
    kind: "quota",
  });
  const unavailable = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => streamResponse([{ error: { code: 503, message: "down" } }]),
  });
  await expect(
    consume(unavailable, { model: allModel, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] }),
  ).rejects.toMatchObject({
    kind: "unavailable",
  });
  const rate = createOpenRouterProvider({
    getKey: async () => WORKING_KEY,
    fetch: async () => jsonResponse({ error: { code: 429, message: "slow" } }, 429, { "retry-after": "3" }),
  });
  await expect(
    consume(rate, { model: allModel, instructions: PROMPT, messages: [{ role: "user", content: PROMPT }] }),
  ).rejects.toMatchObject({
    kind: "rate-limit",
    retryAfterMs: 3_000,
  });
});

describe("the model list", () => {
  function listing(roleplay: () => Response, listed: readonly unknown[] = [baseModel]) {
    const seen: { url: string; authorization: string | null }[] = [];
    const provider = createOpenRouterProvider({
      getKey: async () => WORKING_KEY,
      fetch: async (input, init) => {
        const url = String(input);
        seen.push({ url, authorization: new Headers(init?.headers).get("authorization") });
        return url.includes("category=roleplay") ? roleplay() : jsonResponse({ data: listed });
      },
    });
    return { provider, seen };
  }

  it("labels the models in OpenRouter's roleplay category, which it asks for without the key", async () => {
    const other = { ...baseModel, id: "test/other" };
    const { provider, seen } = listing(() => jsonResponse({ data: [other] }), [baseModel, other]);

    const models = await provider.listModels();

    expect(models.map(({ id, isForRoleplay }) => [id, isForRoleplay])).toEqual([
      [baseModel.id, undefined],
      ["test/other", true],
    ]);
    expect(seen).toHaveLength(2);
    expect(seen.every(({ authorization }) => authorization === null)).toBe(true);
  });

  it.each([
    ["refused", () => jsonResponse({ error: { code: 500, message: "no" } }, 500)],
    ["unreadable", () => jsonResponse({ unexpected: true })],
  ])("still lists every model when the category is %s", async (_, roleplay) => {
    const { provider } = listing(roleplay);

    await expect(provider.listModels()).resolves.toMatchObject([{ id: baseModel.id }]);
  });

  it("leaves out a model that only takes batches, and keeps one that does not say", async () => {
    const batch = { ...baseModel, id: "test/batch", endpoints: ["/api/v1/batches"] };
    const chat = { ...baseModel, id: "test/chat", endpoints: ["/api/v1/chat/completions", "/api/v1/batches"] };
    const { provider } = listing(() => jsonResponse({ data: [] }), [baseModel, batch, chat]);

    const models = await provider.listModels();

    expect(models.map(({ id }) => id)).toEqual([baseModel.id, "test/chat"]);
  });
});

describe("what the list says about a model", () => {
  async function listed(entry: Record<string, unknown>): Promise<ModelInfo | undefined> {
    const provider = createOpenRouterProvider({
      getKey: async () => WORKING_KEY,
      fetch: async () => jsonResponse({ data: [{ ...baseModel, ...entry }] }),
    });
    return (await provider.listModels())[0];
  }

  it("gives the exact version and whether the provider filters it", async () => {
    await expect(
      listed({ canonical_slug: "test/model-20260101", top_provider: { is_moderated: true } }),
    ).resolves.toMatchObject({ version: "test/model-20260101", isModerated: true });
    await expect(listed({ top_provider: { is_moderated: false } })).resolves.toMatchObject({ isModerated: false });
  });

  it.each([
    ["nothing", {}],
    ["values of the wrong type", { canonical_slug: 7, top_provider: { is_moderated: "no" } }],
    ["a provider that is not an object", { canonical_slug: " ", top_provider: null }],
  ])("leaves both out when it says %s", async (_, entry) => {
    const model = await listed(entry);
    expect(model).toBeDefined();
    expect(model).not.toHaveProperty("version");
    expect(model).not.toHaveProperty("isModerated");
  });
});

describe("what a request cost", () => {
  async function costsOf(response: Response): Promise<number[]> {
    const costs: number[] = [];
    await consume(objectProvider([response]), {
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      onCost: (dollars) => costs.push(dollars),
    });
    return costs;
  }

  it("reports a free request as costing nothing", async () => {
    await expect(costsOf(pricedStream(0))).resolves.toEqual([0]);
  });

  it.each([[undefined], [-1]])("reports nothing when the provider says %s", async (cost) => {
    await expect(costsOf(pricedStream(cost))).resolves.toEqual([]);
  });

  it("reads a cost that arrives in pieces, in a last line with no line break", async () => {
    const encoder = new TextEncoder();
    const text = `data: ${JSON.stringify({ choices: [{ delta: { content: "é" }, finish_reason: "stop" }] })}\n\ndata: ${JSON.stringify({ choices: [], usage: { cost: 0.25 } })}`;
    const bytes = encoder.encode(text);
    const response = new Response(
      new ReadableStream({
        start(controller) {
          for (let index = 0; index < bytes.length; index += 7) {
            controller.enqueue(bytes.slice(index, index + 7));
          }
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
    await expect(costsOf(response)).resolves.toEqual([0.25]);
  });

  it("reports every step of an answer that used a tool", async () => {
    const costs: number[] = [];
    const lookup: Tool<never> = {
      name: "lookup",
      description: "Look up a value",
      input: object({ value: string() }) as unknown as Tool<never>["input"],
      execute: async () => "looked up",
    };
    const call = [{ id: "call", type: "function", function: { name: "lookup", arguments: '{"value":"one"}' } }];
    await objectProvider([
      jsonResponse({
        id: "response",
        choices: [{ message: { role: "assistant", content: "", tool_calls: call }, finish_reason: "tool_calls" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, cost: 0.25 },
      }),
      pricedResponse(JSON.stringify({ answer: "valid" }), 0.5),
    ]).generateObject({
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
      tools: [lookup],
      onCost: (dollars) => costs.push(dollars),
    });
    expect(costs).toEqual([0.25, 0.5]);
  });
});

describe("a request the provider's filter turned away", () => {
  const structured = (reply: Response) => () =>
    objectProvider([reply.clone(), reply.clone()]).generateObject({
      model: allModel,
      instructions: PROMPT,
      messages: [{ role: "user", content: PROMPT }],
      name: "answer",
      schema: answerSchema,
    });

  it.each([
    ["a structured answer", structured(jsonResponse(MODERATION, 403))],
    ["a stream already under way", streamFailure(streamResponse([MODERATION]))],
  ])("is known for %s", async (_, run) => {
    await expect(run()).rejects.toMatchObject({ kind: "invalid-request", isBlocked: true });
  });

  it("is not mistaken for a key's spent limit, which has the same status and fails as a quota", async () => {
    const spent = {
      error: {
        code: 403,
        message: "Key limit",
        metadata: { limit_source: "openrouter_key_limit", limit_usd: 50, spend_usd: 52 },
      },
    };
    const quota = { kind: "quota", isBlocked: false };
    await expect(structured(jsonResponse(spent, 403))()).rejects.toMatchObject(quota);
    await expect(streamFailure(jsonResponse(spent, 403))()).rejects.toMatchObject(quota);
    await expect(streamFailure(streamResponse([spent]))()).rejects.toMatchObject(quota);
  });

  it("is not assumed for a 403 with details of another kind, such as a region the model is closed to", async () => {
    const closed = { error: { code: 403, message: "Region", metadata: { provider_name: "Somebody" } } };
    await expect(streamFailure(jsonResponse(closed, 403))()).rejects.toMatchObject({
      kind: "invalid-request",
      isBlocked: false,
    });
  });

  it("is not assumed when a 403 gives no reason, which means the key may not do this", async () => {
    const forbidden = { error: { code: 403, message: "Forbidden" } };
    for (const run of [
      structured(jsonResponse(forbidden, 403)),
      streamFailure(jsonResponse(forbidden, 403)),
      streamFailure(streamResponse([forbidden])),
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- one failure at a time, so a miss names its own case
      await expect(run()).rejects.toMatchObject({ kind: "auth", isBlocked: false });
    }
  });

  it("keeps the text it flagged out of the failure", async () => {
    const error = await structured(jsonResponse(MODERATION, 403))().catch((caught: unknown) => caught);
    expect(JSON.stringify((error as Error).cause)).not.toContain(PROMPT);
  });

  it("is known when the filter ended a structured answer both times", async () => {
    await expect(structured(chatResponse("", "content_filter"))()).rejects.toMatchObject({
      kind: "invalid-output",
      isBlocked: true,
    });
    await expect(structured(chatResponse("no"))()).rejects.toMatchObject({ kind: "invalid-output", isBlocked: false });
  });
});

describe("the longest answer a request may get", () => {
  const messages = [{ role: "user", content: PROMPT }] as const;
  const shortStream = () => streamResponse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]);

  async function limitsSent(listed: Record<string, unknown>): Promise<unknown[]> {
    const limits: unknown[] = [];
    const provider = objectProvider(
      [shortStream(), chatResponse('{"answer":"ok"}')],
      (body) => limits.push(body.max_tokens),
      { ...baseModel, ...listed },
    );
    const [model] = await provider.listModels();
    await consume(provider, { model: model!, instructions: PROMPT, messages });
    await provider.generateObject({
      model: model!,
      instructions: PROMPT,
      messages,
      name: "answer",
      schema: answerSchema,
    });
    return limits;
  }

  it.each([
    { name: "a model that may write more", context: 1_048_576, top: { max_completion_tokens: 131_072 }, sent: 16_000 },
    { name: "a model that lists no maximum", context: 200_000, top: { max_completion_tokens: null }, sent: 16_000 },
    { name: "a model that says nothing of its host", context: 200_000, top: undefined, sent: 16_000 },
    { name: "a maximum that is not a count", context: 200_000, top: { max_completion_tokens: 0 }, sent: 16_000 },
    {
      name: "a model whose own maximum is lower",
      context: 128_000,
      top: { max_completion_tokens: 4_000 },
      sent: 4_000,
    },
    { name: "the smallest window it fits", context: 64_001, top: {}, sent: 16_000 },
    { name: "a window it takes a quarter of", context: 64_000, top: {}, sent: undefined },
    { name: "a small window", context: 8_192, top: { max_completion_tokens: 7_372 }, sent: undefined },
    { name: "a host with a smaller window", context: 131_072, top: { context_length: 40_960 }, sent: undefined },
  ])("asks for $sent tokens at most from $name", async ({ context, top, sent }) => {
    await expect(limitsSent({ context_length: context, top_provider: top })).resolves.toEqual([sent, sent]);
  });

  describe.each([
    { tier: "structured outputs", supports: { tools: false, structuredOutputs: true, jsonMode: true } },
    { tier: "a JSON mode", supports: { tools: false, structuredOutputs: false, jsonMode: true } },
    { tier: "neither", supports: { tools: false, structuredOutputs: false, jsonMode: false } },
  ])("a structured answer cut off there, from a model with $tier", ({ supports }) => {
    const RUNAWAY = '{"answer":"again and again';
    const ask = (replies: Response[], bodies: Record<string, unknown>[] = []) =>
      objectProvider(replies, (body) => bodies.push(body)).generateObject({
        model: { ...allModel, supports },
        instructions: PROMPT,
        messages,
        name: "answer",
        schema: answerSchema,
      });

    it("is asked for once more, without sending the runaway text back", async () => {
      const bodies: Record<string, unknown>[] = [];
      const answer = await ask([chatResponse(RUNAWAY, "length"), chatResponse('{"answer":"short"}')], bodies);

      expect(answer).toEqual({ answer: "short" });
      expect(bodies).toHaveLength(2);
      expect(instructionOf(bodies[1]!)).not.toContain("again and again");
      expect((bodies[1]!.messages as { role: string }[]).map(({ role }) => role)).not.toContain("assistant");
      expect(instructionOf(bodies[1]!)).toContain("too long");
    });

    it("fails as invalid-output, saying why, when it is cut off again", async () => {
      const bodies: Record<string, unknown>[] = [];
      await expect(
        ask([chatResponse(RUNAWAY, "length"), chatResponse(RUNAWAY, "length")], bodies),
      ).rejects.toMatchObject({
        kind: "invalid-output",
        isBlocked: false,
        cause: { providerMessage: expect.stringContaining("too long") },
      });
      expect(bodies).toHaveLength(2);
    });

    it("names the second answer's own fault when only the first was cut off", async () => {
      const unfinished = jsonResponse({
        id: "response",
        choices: [{ message: { role: "assistant", content: '{"answer":1}' } }],
      });
      const error = await ask([chatResponse(RUNAWAY, "length"), unfinished]).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ kind: "invalid-output" });
      expect(JSON.stringify((error as Error).cause)).not.toContain("too long");
    });
  });
});
