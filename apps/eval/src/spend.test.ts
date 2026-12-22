import { randomUUID } from "node:crypto";

import { expect, it } from "vitest";

import { trackSpend } from "./spend.ts";
import { withUsage } from "./usage.ts";

const CHAT = "https://openrouter.ai/api/v1/chat/completions";
const KEY = "https://openrouter.ai/api/v1/key";
it("delivers the original stream before the final usage chunk, even across byte boundaries", async () => {
  const encoder = new TextEncoder();
  let send!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        send = controller;
      },
    }),
    {
      headers: { "Content-Type": "text/event-stream; charset=utf-8" },
    },
  );
  const spend = trackSpend(randomUUID(), async () => response);
  const original = await withUsage("a/cheap", "baseline", () => spend.fetch(CHAT, { method: "POST" }));
  expect(original).toBe(response);
  const reader = original.body!.getReader();
  const first = encoder.encode(': heartbeat\r\n\r\ndata: {"usage":null}\r\n\r\n');
  send.enqueue(first);
  expect((await reader.read()).value).toEqual(first);
  send.enqueue(encoder.encode('data: {"usage":{"prompt_to'));
  send.enqueue(encoder.encode('kens":20,"completion_tokens":3,"cost":0,"extra":"ignored"}}\n\ndata: [DONE]\n\n'));
  send.close();
  expect(await spend.takeUsage()).toEqual([
    { model: "a/cheap", version: "baseline", step: "speak", toolRound: false, input: 20, output: 3, cost: 0 },
  ]);
});

it("counts failed attempts and keeps only numeric usage from malformed responses", async () => {
  let calls = 0;
  const spend = trackSpend(randomUUID(), async () => {
    if (++calls === 1) {
      throw new TypeError();
    }
    return Response.json({ usage: { cost: "ignored", prompt_tokens: -1, completion_tokens: 4 } });
  });
  const post = () => withUsage("a/cheap", "full", () => spend.fetch(CHAT, { method: "POST" }));
  await expect(post()).rejects.toMatchObject({ kind: "network" });
  await post();
  const label = { model: "a/cheap", version: "full", step: "speak", toolRound: false };
  expect(await spend.takeUsage()).toEqual([label, { ...label, output: 4 }]);
});
it("authenticates only in the key request header and rejects cross-origin requests and redirects", async () => {
  const key = randomUUID();
  let headerOnly = false;
  const spend = trackSpend(key, async (input, init) => {
    const headers = new Headers(init?.headers);
    headerOnly =
      String(input) === KEY &&
      init?.method === "GET" &&
      headers.get("authorization") === "Bearer " + key &&
      [...headers.keys()].length === 1 &&
      !init.body &&
      init.redirect === "error";
    return Response.json({ data: { usage: 0 } });
  });
  await spend.start();
  expect(headerOnly).toBe(true);
  await expect(spend.fetch("https://example.invalid/", { method: "POST" })).rejects.toThrow(/origin/);
});

it("samples before sending a 21st paid HTTP request, including SDK retries, and on completion", async () => {
  const calls: string[] = [];
  const usage = [100, 100.1, 100.15];
  const spend = trackSpend(randomUUID(), async (input, init) => {
    if (String(input) === KEY) {
      calls.push("usage");
      return Response.json({ data: { usage: usage.shift() } });
    }
    calls.push(init?.method ?? "GET");
    return Response.json({});
  });
  await spend.fetch("https://openrouter.ai/api/v1/models");
  await spend.start(0.1);
  for (let i = 0; i < 20; i++) {
    // Replay sequential requests like the pipeline.
    // oxlint-disable-next-line no-await-in-loop
    await spend.fetch(CHAT, { method: "POST" });
  }
  await expect(spend.fetch(new Request(CHAT, { method: "POST" }))).rejects.toThrow(/budget/);
  expect(spend.blocked()).toBe(true);
  const result = await spend.finish();
  expect(result.actual).toBeCloseTo(0.15);
  expect(result.fallback).toBe(false);
  expect(calls).toEqual(["GET", "usage", ...Array(20).fill("POST"), "usage", "usage"]);
});

it.each([
  [
    "network",
    () => {
      throw new Error("unavailable");
    },
  ],
  ["HTTP", () => new Response(null, { status: 403 })],
  ["malformed JSON", () => new Response("{")],
  ["negative", () => Response.json({ data: { usage: -1 } })],
  ["string", () => Response.json({ data: { usage: "23" } })],
  ["missing", () => Response.json({ data: {} })],
  ["oversized", () => Response.json({ data: { usage: 20 }, padding: " ".repeat(65536) })],
] as const)("falls back without exposing a %s failure", async (_, failure) => {
  let reads = 0;
  const spend = trackSpend(randomUUID(), async () =>
    ++reads === 1 ? failure() : Response.json({ data: { usage: 99 } }),
  );
  await spend.start(1);
  expect(await spend.finish()).toEqual({ actual: undefined, fallback: true });
  expect(reads).toBe(2);
});

it("flags a failed intermediate check even when final usage is available", async () => {
  const readings = [
    Response.json({ data: { usage: 11 } }),
    new Response(null, { status: 500 }),
    Response.json({ data: { usage: 12 } }),
  ];
  const spend = trackSpend(randomUUID(), async (input) =>
    String(input) === KEY ? readings.shift()! : Response.json({}),
  );
  await spend.start(5);
  for (let i = 0; i < 21; i++) {
    // A missing reading must leave estimated spending in control.
    // oxlint-disable-next-line no-await-in-loop
    await spend.fetch(CHAT, { method: "POST" });
  }
  expect(await spend.finish()).toEqual({ actual: 1, fallback: true });
});
