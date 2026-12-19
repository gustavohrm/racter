import { describe, expect, it } from "vitest";

import {
  beginSignIn,
  buildAuthorizationUrl,
  completeSignIn,
  createChallenge,
  createVerifier,
  exchangeCode,
} from "./oauth";
import type { SessionStore } from "./oauth";
import { ProviderError } from "./types";

const VERIFIER_KEY = "racter:oauth:openrouter:verifier";
// Obviously fake values: the key is never one a provider could have issued.
const FAKE_CODE = "fake-code-for-tests";
const FAKE_VERIFIER = "fake-verifier-for-tests";
const FAKE_KEY = "fake-key-for-tests-0000";

// RFC 7636, appendix B.
const RFC_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const RFC_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

function memorySession(initial: Record<string, string> = {}): SessionStore & { values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

interface Sent {
  url: string;
  init: RequestInit | undefined;
}

function answerWith(response: Response | (() => never), sent: Sent[] = []): typeof fetch {
  return async (input, init) => {
    sent.push({ url: String(input), init });
    if (typeof response === "function") {
      return response();
    }
    return response.clone();
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function failureOf(promise: Promise<unknown>): Promise<ProviderError> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ProviderError);
  return error as ProviderError;
}

describe("the verifier and its challenge", () => {
  it("makes a 43-character base64url verifier from the random source it is given", () => {
    const verifier = createVerifier((bytes) => bytes.fill(255));

    expect(verifier).toBe("_".repeat(42) + "8");
    expect(verifier).toHaveLength(43);
  });

  it("makes different verifiers from different random bytes", () => {
    expect(createVerifier((bytes) => bytes.fill(1))).not.toBe(createVerifier((bytes) => bytes.fill(2)));
  });

  it("computes the S256 challenge RFC 7636 gives for its example verifier", async () => {
    expect(await createChallenge(RFC_VERIFIER, crypto.subtle)).toBe(RFC_CHALLENGE);
  });
});

describe("the sign-in address", () => {
  it("sends the callback on Racter's origin and the S256 challenge, and nothing else", () => {
    const url = new URL(buildAuthorizationUrl({ origin: "https://racter.example", challenge: "abc" }));

    expect(`${url.origin}${url.pathname}`).toBe("https://openrouter.ai/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      callback_url: "https://racter.example/connect/openrouter",
      code_challenge: "abc",
      code_challenge_method: "S256",
    });
  });

  it("keeps the verifier in the session and puts only its digest in the address", async () => {
    const session = memorySession();
    const url = await beginSignIn({
      origin: "https://racter.example",
      environment: { fillRandom: (bytes) => bytes.fill(7), subtle: crypto.subtle, session },
    });
    const verifier = session.values.get(VERIFIER_KEY);

    expect(verifier).toBe(createVerifier((bytes) => bytes.fill(7)));
    expect(url).not.toContain(verifier);
    expect(new URL(url).searchParams.get("code_challenge")).toBe(await createChallenge(verifier!, crypto.subtle));
  });

  it("leaves no verifier behind when the digest cannot be computed", async () => {
    const session = memorySession();
    const broken = {
      digest: () => Promise.reject(new Error("no digest")),
    };

    await expect(
      beginSignIn({
        origin: "https://racter.example",
        environment: { fillRandom: (bytes) => bytes.fill(7), subtle: broken, session },
      }),
    ).rejects.toThrow("no digest");

    expect(session.values.size).toBe(0);
  });
});

describe("trading the code for a key", () => {
  it("posts the code, the verifier, and the method to OpenRouter and returns the key", async () => {
    const sent: Sent[] = [];

    const key = await exchangeCode({
      code: FAKE_CODE,
      verifier: FAKE_VERIFIER,
      fetch: answerWith(json({ key: FAKE_KEY }), sent),
    });

    expect(key).toBe(FAKE_KEY);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("https://openrouter.ai/api/v1/auth/keys");
    expect(sent[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(sent[0]?.init?.body))).toEqual({
      code: FAKE_CODE,
      code_verifier: FAKE_VERIFIER,
      code_challenge_method: "S256",
    });
  });

  it.each([
    [400, "auth"],
    [403, "auth"],
    [402, "quota"],
    [429, "rate-limit"],
    [503, "unavailable"],
    [418, "unknown"],
  ])("fails as %s with the provider kind %s", async (status, kind) => {
    const error = await failureOf(
      exchangeCode({ code: FAKE_CODE, verifier: FAKE_VERIFIER, fetch: answerWith(json({ error: "no" }, status)) }),
    );

    expect(error.kind).toBe(kind);
  });

  it("fails as a network error when OpenRouter cannot be reached", async () => {
    const error = await failureOf(
      exchangeCode({
        code: FAKE_CODE,
        verifier: FAKE_VERIFIER,
        fetch: answerWith(() => {
          throw new TypeError("Failed to fetch");
        }),
      }),
    );

    expect(error.kind).toBe("network");
  });

  it("fails as unknown when the answer holds no key", async () => {
    const error = await failureOf(
      exchangeCode({ code: FAKE_CODE, verifier: FAKE_VERIFIER, fetch: answerWith(json({ nothing: true })) }),
    );

    expect(error.kind).toBe("unknown");
  });

  it("never puts the code, the verifier, or the key in a failure", async () => {
    const failures = await Promise.all([
      failureOf(
        exchangeCode({
          code: FAKE_CODE,
          verifier: FAKE_VERIFIER,
          fetch: answerWith(json({ error: `refused ${FAKE_CODE} ${FAKE_VERIFIER} ${FAKE_KEY}` }, 403)),
        }),
      ),
      failureOf(
        exchangeCode({
          code: FAKE_CODE,
          verifier: FAKE_VERIFIER,
          fetch: answerWith(() => {
            throw new TypeError(`Failed to fetch ${FAKE_CODE} ${FAKE_VERIFIER}`);
          }),
        }),
      ),
    ]);

    for (const failure of failures) {
      const everything = JSON.stringify([failure.message, failure.stack, failure.cause, failure.code]);
      for (const secret of [FAKE_CODE, FAKE_VERIFIER, FAKE_KEY]) {
        expect(everything).not.toContain(secret);
      }
    }
  });
});

describe("coming back from OpenRouter", () => {
  it("exchanges the code and deletes the verifier when it worked", async () => {
    const session = memorySession({ [VERIFIER_KEY]: FAKE_VERIFIER });
    const sent: Sent[] = [];

    const result = await completeSignIn({
      search: `?code=${FAKE_CODE}`,
      environment: { session, fetch: answerWith(json({ key: FAKE_KEY }), sent) },
    });

    expect(result).toEqual({ status: "key", key: FAKE_KEY });
    expect(JSON.parse(String(sent[0]?.init?.body)).code_verifier).toBe(FAKE_VERIFIER);
    expect(session.values.has(VERIFIER_KEY)).toBe(false);
  });

  it("deletes the verifier when the exchange fails", async () => {
    const session = memorySession({ [VERIFIER_KEY]: FAKE_VERIFIER });

    const error = await failureOf(
      completeSignIn({
        search: `?code=${FAKE_CODE}`,
        environment: { session, fetch: answerWith(json({ error: "no" }, 403)) },
      }),
    );

    expect(error.kind).toBe("auth");
    expect(session.values.has(VERIFIER_KEY)).toBe(false);
  });

  it("exchanges nothing when the tab has no verifier", async () => {
    const session = memorySession();
    const sent: Sent[] = [];

    const result = await completeSignIn({
      search: `?code=${FAKE_CODE}`,
      environment: { session, fetch: answerWith(json({ key: FAKE_KEY }), sent) },
    });

    expect(result).toEqual({ status: "incomplete" });
    expect(sent).toEqual([]);
  });

  it("exchanges nothing, and deletes the verifier, when the address has no code", async () => {
    const session = memorySession({ [VERIFIER_KEY]: FAKE_VERIFIER });
    const sent: Sent[] = [];

    const result = await completeSignIn({
      search: "",
      environment: { session, fetch: answerWith(json({ key: FAKE_KEY }), sent) },
    });

    expect(result).toEqual({ status: "incomplete" });
    expect(sent).toEqual([]);
    expect(session.values.has(VERIFIER_KEY)).toBe(false);
  });

  it("exchanges nothing for a code longer than any real one", async () => {
    const session = memorySession({ [VERIFIER_KEY]: FAKE_VERIFIER });
    const sent: Sent[] = [];

    const result = await completeSignIn({
      search: `?code=${"x".repeat(5000)}`,
      environment: { session, fetch: answerWith(json({ key: FAKE_KEY }), sent) },
    });

    expect(result).toEqual({ status: "incomplete" });
    expect(sent).toEqual([]);
  });

  it("does not exchange the same verifier twice", async () => {
    const session = memorySession({ [VERIFIER_KEY]: FAKE_VERIFIER });
    const environment = { session, fetch: answerWith(json({ key: FAKE_KEY })) };
    await completeSignIn({ search: `?code=${FAKE_CODE}`, environment });

    expect(await completeSignIn({ search: `?code=${FAKE_CODE}`, environment })).toEqual({ status: "incomplete" });
  });
});
