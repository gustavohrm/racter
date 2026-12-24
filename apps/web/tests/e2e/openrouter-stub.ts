import type { Page, Route } from "@playwright/test";

/*
 * A stand-in for https://openrouter.ai, in the shapes its API answers with, so the smoke test needs no network
 * and no real key. Each answer a model gives is recorded here by the name of the step that asks for it.
 */

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

export const STUB_MODEL = { id: "stub/model", name: "Stub Model" };
export const OTHER_STUB_MODEL = { id: "stub/other", name: "Other Stub" };

/** What the model answers for a step that asks for structured output, by the step's name. */
const ANSWERS: Record<string, unknown> = {
  personality: {
    traits: "Patient and dry",
    values: "Honesty",
    fears: "Fog",
    wants: "A clear sky",
    voice: "Quiet",
    limits: "Stays near the light",
    underStress: "Counts the waves",
    forgiveness: "Slowly",
    temperament: { mood: "Calm", relationship: { trust: 1, affection: 0, tension: -1 } },
  },
  recall: { queries: [] },
  appraisal: {
    notices: "The user asks about the sail.",
    feeling: "Uneasy.",
    wants: "To know who is coming.",
    action: "Answers plainly.",
    relationshipChange: { trust: 0, affection: 0, tension: 0 },
    changeCause: "",
    grudges: [],
    mood: "Watchful",
  },
  check: { verdict: "ok", note: "" },
  reflection: {
    scene: { place: "The lighthouse", present: ["Keeper", "Sailor"], time: "Dusk", situation: "Talking" },
    episodes: [],
    facts: [],
    intentions: [],
    grudges: [],
    relationshipChange: { trust: 0, affection: 0, tension: 0 },
    changeCause: "",
    mood: "Calm",
  },
  beliefs: { beliefs: [] },
  summary: { summary: "They talked at the lighthouse." },
};

/** The words of the reply, split as a provider streams them. */
export const REPLY_CHUNKS = ["A fishing", " boat, out of", " the harbour."];
export const REPLY_TEXT = REPLY_CHUNKS.join("");
/** What it writes when the author asks for a draft. */
export const DRAFT_TEXT = "The storm is an hour out, and the lamp will not light.";

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, json: body });
}

function chat(content: string) {
  return {
    id: "stub",
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
}

function stream(chunks: readonly string[]): string {
  const parts = [
    ...chunks.map((content) => ({ choices: [{ delta: { content }, finish_reason: null }] })),
    { choices: [{ delta: {}, finish_reason: "stop" }] },
  ];
  return [...parts.map((part) => `data: ${JSON.stringify(part)}`), "data: [DONE]", ""].join("\n\n");
}

/** A chat request, by the step it was for, with `speak` for the streamed reply and `draft` for a streamed draft, and the model it named. */
export interface StubbedChat {
  step: string;
  model: string | undefined;
}

/**
 * Answers every request the page makes to OpenRouter, and records what was asked for.
 *
 * @returns What was requested, in order: `paths` has `models`, `key`, or the step name of each chat request,
 * and `chats` has each chat request with the model it named.
 */
export async function stubOpenRouter(page: Page): Promise<{ paths: string[]; chats: StubbedChat[] }> {
  const paths: string[] = [];
  const chats: StubbedChat[] = [];
  await page.route("https://openrouter.ai/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    if (pathname === "/api/v1/models") {
      paths.push("models");
      await json(route, {
        data: [STUB_MODEL, OTHER_STUB_MODEL].map((model) => ({
          ...model,
          context_length: 32_000,
          pricing: { prompt: "0", completion: "0" },
          supported_parameters: ["tools", "structured_outputs", "response_format"],
        })),
      });
      return;
    }
    if (pathname === "/api/v1/key") {
      paths.push("key");
      await json(route, { data: { limit_remaining: 5 } });
      return;
    }
    if (pathname === "/api/v1/chat/completions") {
      const body = request.postDataJSON() as {
        model?: string;
        stream?: boolean;
        messages?: unknown;
        response_format?: { json_schema?: { name?: string } };
      };
      const isDraft = JSON.stringify(body.messages ?? "").includes("You help an author write");
      const step = body.stream ? (isDraft ? "draft" : "speak") : (body.response_format?.json_schema?.name ?? "");
      paths.push(step);
      chats.push({ step, model: body.model });
      if (body.stream) {
        await route.fulfill({
          status: 200,
          headers: { ...CORS, "content-type": "text/event-stream" },
          body: stream(isDraft ? [DRAFT_TEXT] : REPLY_CHUNKS),
        });
        return;
      }
      await json(route, chat(JSON.stringify(ANSWERS[step] ?? {})));
      return;
    }
    await route.fulfill({ status: 404, headers: CORS, json: { error: { code: 404, message: "not stubbed" } } });
  });
  return { paths, chats };
}
