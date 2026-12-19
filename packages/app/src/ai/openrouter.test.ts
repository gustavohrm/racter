import { expect, it } from "vitest";

import { describeProviderContract } from "./contract";
import { parseRetryAfter } from "./errors";
import { createOpenRouterProvider } from "./openrouter";

const model = {
  id: "openai/gpt-4o-mini",
  name: "GPT",
  context_length: 8_192,
  pricing: { prompt: "0.000001", completion: "0.000002" },
  supported_parameters: ["tools", "structured_outputs", "response_format"],
};

function response(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function createFetch() {
  return async (input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/models")) {
      return response({ data: [model, model] });
    }
    if (url.endsWith("/key")) {
      return response({ data: { limit_remaining: 10 } });
    }
    if (url.endsWith("/chat/completions")) {
      const body = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: "hello" }, finish_reason: null }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}`,
        "data: [DONE]",
        "",
      ].join("\n");
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    }
    throw new Error(`Unexpected URL ${url}`);
  };
}

describeProviderContract("openrouter", () =>
  createOpenRouterProvider({ getKey: async () => "test-key", fetch: createFetch() }),
);

it("lists models without sending an authorization header", async () => {
  const seen: RequestInit[] = [];
  const provider = createOpenRouterProvider({
    getKey: async () => "test-key",
    fetch: async (_input, init) => {
      seen.push(init ?? {});
      return response({ data: [model] });
    },
  });
  await provider.listModels();
  expect(seen[0]?.headers).toBeUndefined();
});

it("parses Retry-After seconds and HTTP dates", () => {
  expect(parseRetryAfter("2", 1_000)).toBe(2_000);
  expect(parseRetryAfter(new Date(4_000).toUTCString(), 1_000)).toBe(3_000);
});

it("places cache control on the marked prompt message", async () => {
  let body: Record<string, unknown> | undefined;
  const provider = createOpenRouterProvider({
    getKey: async () => "test-key",
    fetch: async (input, init) => {
      if (String(input).endsWith("/chat/completions")) {
        body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          [
            `data: ${JSON.stringify({ choices: [{ delta: { content: "ok" }, finish_reason: null }] })}`,
            `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}`,
            "data: [DONE]\n",
          ].join("\n"),
          { headers: { "content-type": "text/event-stream" } },
        );
      }
      return response({ data: [model] });
    },
  });
  for await (const event of provider.streamText({
    model: {
      id: model.id as string,
      name: "GPT",
      contextLength: 8_192,
      pricing: { input: 1, output: 2 },
      supports: { tools: false, structuredOutputs: false, jsonMode: false },
    },
    instructions: "Reply",
    messages: [
      { role: "user", content: "Stable" },
      { role: "user", content: "Breakpoint", isCacheBreakpoint: true },
    ],
  })) {
    void event;
  }
  const messages = body?.messages as Array<Record<string, unknown>>;
  expect(messages[2]?.content).toEqual([{ type: "text", text: "Breakpoint", cache_control: { type: "ephemeral" } }]);
});

it("converts model pricing to dollars per million tokens", async () => {
  const provider = createOpenRouterProvider({ getKey: async () => "test-key", fetch: createFetch() });
  await expect(provider.listModels()).resolves.toMatchObject([{ pricing: { input: 1, output: 2 } }]);
});

it("sanitizes provider failures so keys and prompts never appear", async () => {
  const key = "known-fake-key";
  const prompt = "known prompt that must not leak";
  for (const failure of [
    new Response(JSON.stringify({ error: { code: 429, message: prompt } }), {
      status: 429,
      headers: { "retry-after": "2" },
    }),
    new TypeError(`network failure for ${key} and ${prompt}`),
  ] as const) {
    const provider = createOpenRouterProvider({
      getKey: async () => key,
      fetch: async () => {
        if (failure instanceof Response) {
          return failure;
        }
        throw failure;
      },
    });
    // Each failure is intentionally handled in sequence to keep this assertion readable.
    // oxlint-disable-next-line no-await-in-loop
    const error = await Promise.resolve(
      (async () => {
        for await (const event of provider.streamText({
          model: {
            id: "openai/test",
            name: "Test",
            contextLength: 100,
            pricing: { input: null, output: null },
            supports: { tools: false, structuredOutputs: false, jsonMode: false },
          },
          instructions: prompt,
          messages: [{ role: "user", content: prompt }],
        })) {
          void event;
        }
      })(),
    ).then(
      () => undefined,
      (value: unknown) => value,
    );
    const serialized = `${JSON.stringify(error)} ${String(error)} ${error instanceof Error ? error.stack : ""} ${JSON.stringify((error as { cause?: unknown }).cause)}`;
    expect(serialized).not.toContain(key);
    expect(serialized).not.toContain(prompt);
  }
});
