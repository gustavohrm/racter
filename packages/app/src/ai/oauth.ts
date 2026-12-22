import { object, string } from "@codenhub/validation";

import { ProviderError } from "./types";
import type { ProviderErrorKind } from "./types";

/*
 * OpenRouter's browser sign-in (OAuth with PKCE), as docs/specs/providers.md#keys describes. No secret is
 * kept in the page: the verifier is random, lives in this tab's sessionStorage, and only its SHA-256 digest
 * leaves. Nothing here logs, and no error carries the code, the verifier, or the key.
 */

/** Where the browser goes to sign in and approve. */
const AUTHORIZATION_URL = "https://openrouter.ai/auth";
/** Where the code and the verifier are traded for a key. */
const EXCHANGE_URL = "https://openrouter.ai/api/v1/auth/keys";
/** The address OpenRouter returns to, on Racter's own origin. */
export const OPENROUTER_CALLBACK_PATH = "/connect/openrouter";
const VERIFIER_STORAGE_KEY = "racter:oauth:openrouter:verifier";
/** 32 random bytes make a 43-character verifier, the length RFC 7636 recommends. */
const VERIFIER_BYTES = 32;
/** A bound on what the address may hand the exchange; real codes are far shorter. */
const MAX_CODE_LENGTH = 2048;
const MAX_KEY_LENGTH = 4096;

const ExchangeAnswerSchema = object({ key: string({ min: 1, max: MAX_KEY_LENGTH }) });

/** The part of `sessionStorage` the sign-in uses. */
export type SessionStore = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/** What the sign-in touches in the browser, so a test controls the randomness, the digest, and the network. */
export interface SignInEnvironment {
  /** Fills the array with random bytes; `crypto.getRandomValues` in the browser. */
  fillRandom: (bytes: Uint8Array<ArrayBuffer>) => void;
  /** The browser's `crypto.subtle`, which computes the SHA-256 digest. */
  subtle: Pick<SubtleCrypto, "digest">;
  /** Holds the verifier for this tab only. */
  session: SessionStore;
  fetch: typeof fetch;
}

/** What coming back from OpenRouter produced. */
export type SignInResult =
  /** The exchange worked; the key is not yet saved anywhere. */
  | { status: "key"; key: string }
  /** The address had no code, or this tab had no verifier: nothing was exchanged. */
  | { status: "incomplete" };

/** The browser's own implementations, read when a sign-in starts so importing this file needs none of them. */
export function browserSignInEnvironment(): SignInEnvironment {
  return {
    fillRandom: (bytes) => {
      crypto.getRandomValues(bytes);
    },
    subtle: crypto.subtle,
    session: sessionStorage,
    fetch: (input, init) => fetch(input, init),
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * Makes a random verifier, from the platform's secure generator.
 *
 * @param fillRandom - Fills an array with random bytes.
 * @returns 43 characters of base64url, the form PKCE's S256 method expects.
 */
export function createVerifier(fillRandom: SignInEnvironment["fillRandom"]): string {
  const bytes = new Uint8Array(VERIFIER_BYTES);
  fillRandom(bytes);
  return toBase64Url(bytes);
}

/**
 * Computes the S256 challenge for a verifier: the base64url of its SHA-256 digest.
 *
 * @param verifier - What {@link createVerifier} made.
 * @param subtle - The browser's `crypto.subtle`.
 */
export async function createChallenge(verifier: string, subtle: SignInEnvironment["subtle"]): Promise<string> {
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

/**
 * Builds the address that sends the user to OpenRouter to sign in and approve.
 *
 * @param options - The origin OpenRouter returns to, and the verifier's challenge.
 */
export function buildAuthorizationUrl({ origin, challenge }: { origin: string; challenge: string }): string {
  const url = new URL(AUTHORIZATION_URL);
  url.searchParams.set("callback_url", `${origin}${OPENROUTER_CALLBACK_PATH}`);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

/**
 * Starts a sign-in: makes a verifier, keeps it in this tab's `sessionStorage`, and returns where to send the
 * user.
 *
 * @remarks The verifier is stored only once its challenge exists, so a failed digest leaves nothing behind.
 * A second sign-in started in the same tab replaces the first one's verifier.
 */
export async function beginSignIn({
  origin,
  environment,
}: {
  origin: string;
  environment: Pick<SignInEnvironment, "fillRandom" | "subtle" | "session">;
}): Promise<string> {
  const verifier = createVerifier(environment.fillRandom);
  const challenge = await createChallenge(verifier, environment.subtle);
  environment.session.setItem(VERIFIER_STORAGE_KEY, verifier);
  return buildAuthorizationUrl({ origin, challenge });
}

/** Reads the verifier and deletes it in the same step, so nothing after this can leave it behind. */
function takeVerifier(session: SessionStore): string | undefined {
  try {
    return session.getItem(VERIFIER_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  } finally {
    try {
      session.removeItem(VERIFIER_STORAGE_KEY);
    } catch {
      // Storage that refuses a read refuses this too; there is nothing else to do with it.
    }
  }
}

function kindForStatus(status: number): ProviderErrorKind {
  if (status === 402) {
    return "quota";
  }
  if (status === 429) {
    return "rate-limit";
  }
  if (status === 408 || status >= 500) {
    return "unavailable";
  }
  // OpenRouter answers 400 or 403 for a code that is wrong, used, or expired, and for a verifier that does
  // not match: the sign-in was refused, which is what `auth` tells the user to do something about.
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return "auth";
  }
  return "unknown";
}

/**
 * Trades the code OpenRouter returned, and the verifier, for a key.
 *
 * @param options - The code, the verifier it was made with, and the `fetch` to use.
 * @returns The key. It is not saved here.
 * @throws {@link ProviderError} for a refused code (`auth`), no credit (`quota`), throttling, an unreachable or
 * failing OpenRouter, or an answer without a key (`unknown`). None carries the code, the verifier, or the key.
 */
export async function exchangeCode({
  code,
  verifier,
  fetch: send,
}: {
  code: string;
  verifier: string;
  fetch: typeof fetch;
}): Promise<string> {
  let response: Response;
  try {
    response = await send(EXCHANGE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    // A failed fetch says nothing the user can act on beyond "could not reach", and its text is not ours to show.
    throw new ProviderError({ provider: "openrouter", kind: "network" });
  }
  if (!response.ok) {
    throw new ProviderError({
      provider: "openrouter",
      kind: kindForStatus(response.status),
      cause: { status: response.status },
    });
  }
  const answer = await ExchangeAnswerSchema(await response.json().catch(() => undefined));
  if (!answer.ok) {
    throw new ProviderError({ provider: "openrouter", kind: "unknown" });
  }
  return answer.value.key;
}

/**
 * Finishes a sign-in from the address OpenRouter returned to.
 *
 * @remarks The verifier is deleted first, before anything can fail, so every outcome leaves none behind. A
 * return without a code, or in a tab without the verifier, such as a link opened elsewhere, exchanges nothing.
 *
 * @param options - The address's query string (`location.search`) and the browser's pieces.
 * @throws {@link ProviderError} as {@link exchangeCode} does.
 */
export async function completeSignIn({
  search,
  environment,
}: {
  search: string;
  environment: Pick<SignInEnvironment, "session" | "fetch">;
}): Promise<SignInResult> {
  const verifier = takeVerifier(environment.session);
  const code = new URLSearchParams(search).get("code");
  if (!code || code.length > MAX_CODE_LENGTH || !verifier) {
    return { status: "incomplete" };
  }
  const key = await exchangeCode({ code, verifier, fetch: environment.fetch });
  return { status: "key", key };
}
