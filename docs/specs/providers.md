---
status: APPROVED
last_updated: 2026-12-09
scope: Which model providers Racter supports, how users add keys and pick models, how replies stream, and what each failure tells the user.
---

# Providers

Racter brings the interface; the user brings the model, the key, and the bill. This spec covers everything between the two: which providers Racter talks to, how a key gets in, and what happens when a provider says no.

## Supported providers

| Provider   | Id           | Why                                                                                  |
| ---------- | ------------ | ------------------------------------------------------------------------------------ |
| OpenRouter | `openrouter` | One key and one bill for most models from most labs. The default, and first to ship. |
| OpenAI     | `openai`     | For users who already pay OpenAI directly.                                           |
| Anthropic  | `anthropic`  | For users who already pay Anthropic directly.                                        |
| Google     | `google`     | For users who already pay Google directly, through the Gemini API.                   |

The list in code lives with the provider contract in `packages/app/src/ai/`, once it exists. [Architecture](../architecture.md#providers) records how they are reached and why through the AI SDK.

Not supported, on purpose:

- **Local models** (Ollama, LM Studio, and the like). Out of scope until after the first stable release.
- **Signing in with a subscription** (a ChatGPT or Claude plan instead of an API key). Those sign-in flows are built for desktop and command-line apps, not web pages, so this waits for the desktop host, as the [roadmap](../roadmap.md) records, and comes only where the provider's terms allow a third-party app to use it, as [Architecture](../architecture.md#signing-in-with-a-subscription) records.

## Keys

- A user adds a key for a provider in Settings, with a label of their choosing. A provider can hold several keys, and exactly one of them is active; adding the first one makes it active.
- Before a key is saved, Racter checks it with the provider (`TextProvider.checkKey`), which costs nothing or close to it:
  - A key the provider accepts is saved.
  - A key the provider refuses is not saved, and the form says the provider refused it.
  - A key whose account has no credit is saved, with a notice that replies will fail until the account is topped up. The key works; the wallet does not.
  - A check that cannot reach the provider saves nothing, and the form says so and offers to try again.
- A key is stored only in this browser. [Security](../guidelines/security.md#api-keys) records how, what may and may not touch it, and why it is not encrypted.
- A key is sent only to its own provider's origin. No other request, log, error, or export ever contains it.

## Models

- The model list comes from the provider (`TextProvider.listModels`), for the active key, when Settings opens and when the user asks to refresh it. Racter keeps no model list of its own, because it would be wrong by next Tuesday.
- Each chat has its own provider and model. A new chat starts with the ones the last chat was created or switched to, and the user can switch them in the chat at any time: the next reply comes from the new model, and the story so far goes along unchanged. A long horror story on a cheap model and a slow-burn romance on an expensive one can live side by side.
- Keys are not per chat: each provider has one active key, which every chat on that provider uses.

## Replies

- A reply streams in as the model writes it.
- While a reply streams, the send button becomes a stop button. Stopping keeps the text received so far as the character's message.
- A failed reply never loses the user's message: it stays in the chat, and the error offers to try again.
- Racter shows no prices and estimates no costs. Interface text says plainly that the provider bills the user.

## Failures

Every failure a provider reports is a `ProviderError` with one of these kinds, and each kind tells the user one thing they can do:

| Kind              | What the user is told                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `auth`            | The provider refused the key. Check it, or add another, in Settings.                                                                 |
| `quota`           | The account behind the key is out of credit or over its limit. Top it up with the provider.                                          |
| `rate-limit`      | Too many requests. Try again in a moment, or after the wait the provider gave, when it gave one.                                     |
| `network`         | The provider could not be reached. Check the connection and try again.                                                               |
| `unavailable`     | The provider or the model is down or overloaded. Try again later, or pick another model.                                             |
| `invalid-request` | The provider refused the request, such as an unknown model or a chat too long for the model. Pick another model or shorten the chat. |
| `aborted`         | Nothing: the user stopped it.                                                                                                        |
| `unknown`         | Something failed that Racter could not classify. Try again; the details are in the console.                                          |

## Contract

The provider contract, designed with the first chat feature as [Architecture](../architecture.md#contracts) records, starts from these rules, and its conformance suite tests each one for every implementation:

- `listModels` returns each model id once, each with a non-empty name.
- `checkKey` answers a working key with `valid: true`, a refused key with `valid: false, reason: "rejected"`, and an empty account with `valid: false, reason: "no-credit"`. It throws only when it cannot reach an answer, as a `network` error.
- `streamText` yields any number of `text` events, then exactly one `finish` event, last.
- Aborting the request's signal mid-stream stops it with an `aborted` error; a signal already aborted yields nothing.
- A refused key fails requests as `auth`, an empty account as `quota`, and throttling as `rate-limit`.
- Every failure is a `ProviderError` naming the provider, and no error ever contains the key, in its message, stack, or cause.
