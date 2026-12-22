---
status: APPROVED
last_updated: 2026-12-22
scope: Which model providers Racter supports, how users connect a key and pick models, how replies stream, and what each failure tells the user.
---

# Providers

Racter brings the interface; the user brings the model, the key, and the bill. This spec covers everything between the two: which providers Racter talks to, how a key gets in, and what happens when a provider says no.

## Supported providers

| Provider   | Id           | Why                                                                                                     |
| ---------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| OpenRouter | `openrouter` | One key and one bill for most models from most labs, each with its price listed. The only one, for now. |

OpenAI, Anthropic, and Google directly come after the first release, behind the same contract, as the [roadmap](../roadmap.md) records. They do not change what a story feels like, and every model they serve is also reachable through OpenRouter, so they wait while the stories are built. Rejected: all four in the first release, which the first version of this spec had: four key checks, four sets of failures, and four providers to check by hand before each release, for no story that plays better.

The list in code lives with the provider contract in `packages/app/src/ai/`, once it exists. [Architecture](../architecture.md#providers) records how providers are reached and why through the AI SDK.

Not supported, on purpose:

- **Local models** (Ollama, LM Studio, and the like). Out of scope until after the first stable release.
- **A custom endpoint**, any URL that speaks OpenAI's API. The content security policy lists exactly the origins Racter talks to, as [Architecture](../architecture.md#hosting) records; an endpoint the user types would mean allowing every origin, which is the protection a stolen key would otherwise have to get past.
- **Signing in with a subscription** (a ChatGPT or Claude plan instead of an API key). Those sign-in flows are built for desktop and command-line apps, not web pages, so this waits for the desktop host, and comes only where the provider's terms allow a third-party app to use it, as [Architecture](../architecture.md#signing-in-with-a-subscription) records.

## Keys

A provider has one key. Settings shows whether one is saved, with Replace and Remove, and the key only masked, as [Security](../guidelines/security.md#api-keys) records, never whole. Rejected: several labelled keys per provider with one active, which the first version of this spec had. It served people who split a work and a personal account, a case nobody has asked for, at the cost of a list, labels, and an "active" state on every key.

There are two ways in:

- **Connect OpenRouter**, the main one. It goes to openrouter.ai, where the user signs in and approves, and comes back with a key, which is saved. It is OpenRouter's browser sign-in flow (OAuth with PKCE): no secret is kept in the page, and the user never has to find, copy, or paste a key. The way there is a link, not a form, so the content security policy's `form-action` stays `'self'`.
  - Before leaving, Racter makes a random verifier with `crypto.getRandomValues` and keeps it in `sessionStorage`, which only this tab can read and which the browser drops when the tab closes. The link carries only the verifier's SHA-256 digest (`S256`).
  - OpenRouter returns to `/connect/openrouter?code=…`. Racter exchanges the code and the verifier for the key, deletes the verifier whether the exchange worked or not, replaces the address with one without the code, and goes to Settings, which says whether the key was saved.
  - A return without a code, or with a code but no verifier in this tab, such as a link opened in another tab, saves nothing and says to connect again.
  - Connecting replaces a saved key only once the new one has been received.
- **Paste a key**, for users who already have one. Before it is saved, Racter checks it with OpenRouter (`TextProvider.checkKey`), which costs nothing:
  - A key OpenRouter accepts is saved.
  - A key OpenRouter refuses is not saved, and the form says it was refused.
  - A key whose own spending limit, set on OpenRouter, is used up is saved, with a notice that replies will fail until the limit is raised or resets. The key works; its allowance does not.
  - A check that cannot reach OpenRouter saves nothing, and the form says so and offers to try again.

The check cannot see whether the account behind a key has credit: OpenRouter's free key check reports the key's own limit and spending, never the account's balance, and reading the balance needs a management key, which Racter does not ask for. An empty account shows on the first reply instead, as a `quota` failure that says to top it up.

A key is stored only in this browser. [Security](../guidelines/security.md#api-keys) records how, what may and may not touch it, and why it is not encrypted. A key is sent only to its own provider's origin. No other request, log, error, or export ever contains it.

## Models

- The model list comes from the provider (`TextProvider.listModels`) when a list of models first opens. Racter keeps no model list of its own, because it would be wrong by next Tuesday. Entries that only take batches of requests are left out, since they cannot answer in a chat.
- Wherever a model is chosen, its name is a button, and pressing it opens the list beside it. Each row shows the maker's logo or initial, the name, the maker, and how the price compares.
- **Favorites:** a star on each row marks a model as a favorite, kept as the `favoriteModelIds` [preference](../architecture.md#storage). With at least one, the list opens on the favorites alone, and one press takes the filter off. The model in use is shown even when the filter leaves it out.
- **Roleplay:** a model that OpenRouter lists in its roleplay category carries a Roleplay label, and the list opens on those while there are no favorites. The label is OpenRouter's judgment and not Racter's, and it is asked for without the key. When it cannot be fetched, the list works without it. Rejected: a list of good models kept by Racter, wrong by the same Tuesday.
- A search looks through every model whatever the filter, and lists what the filter would hide after what it keeps, so a search never comes back empty because of a filter somebody forgot.
- **Price:** each model shows one to four dollar signs, so the cheap ones can be told from the expensive ones by somebody who has never heard of a token. A free model says so, and one with no price of its own, such as a router, says that it varies.
  - The level comes from the provider's listed prices, weighed as a reply uses them: about 40 tokens read for each one written, which is what the evaluation's runs of the whole pipeline measured. The second level starts at $0.30 per million tokens at that mix, the third at $1.50, and the fourth at $5.
  - The exact prices, for reading and for writing, and the context window stand at the foot of the list, for the model that is pointed at or focused, and for the one in use otherwise.
  - Racter never estimates what a reply or a story costs: a reply is several requests of varying size, as [Simulation](simulation.md#cost) describes, and a guess shown as a number would be read as a promise. The [roadmap](../roadmap.md#left-before-the-mvp-ships) records the calculator that will replace this.
  - Rejected: no prices at all, which the first version of this spec had, before OpenRouter was the one source; it sent users to another site to compare. Rejected: the two prices on every row under the words In and Out, tried on 2026-12-22, which only told something to people who know how a model is billed.
- Each story has its own model. A new story starts with the one the last story was created or switched to, kept as the `nextModelId` [preference](../architecture.md#storage), a text of 1 to 200 characters. A preference that is missing or does not fit reads as no choice, so the first story asks the user to pick one.
- The user can switch a story's model at any time, from the model's name under the message box or from the story's details:
  - Pressing a model switches to it at once. The arrow keys only move through the list, because a key press must not move a story to a model that bills differently. Every row says how its price compares, and choosing the old model again undoes the switch. Until 2026-12-22 a choice was confirmed with "Use this model": that button guarded against the arrow keys, which now change nothing.
  - The next reply, and each reflection after it, comes from the new model, and the story so far goes along unchanged. Nothing already written is changed, and the story's place in the list of recently played stories does not move.
  - A switch made while a reply is being written waits for it, and that reply finishes on the model it began with. The wait shows as busy and says which model finishes the reply. Choosing the story's own model again gives the switch up, and choosing a third replaces it.
  - A story is changed one at a time across tabs, as [Architecture](../architecture.md#storage) records, so a switch also waits for another tab's reply, and fails as `simulation.story-missing` if the story was deleted meanwhile.
  - A failed reply whose message says to pick another model (`invalid-request`, `unavailable`, and `invalid-output`) has a "Pick another model" button, which opens the list of models.
- Each model also carries what the provider lists it as supporting: tool calls, structured outputs, and a JSON mode. The reply pipeline reads them to choose how it asks for a structured answer, as [Simulation](simulation.md#structured-answers) describes, and whether to offer the model a tool to search memory, as [Recall](simulation.md#recall) describes. The list does not filter on them: every listed model can play.
- Apart from [reasoning](#replies), requests use the provider's default generation settings. Racter exposes no temperature, length, or sampler settings until a story is shown to play worse without them.

## Replies

- A reply streams in as the model writes it, after the steps that come before it, as [Simulation](simulation.md#a-reply) describes.
- Every request in the reply pipeline asks for the least reasoning the model allows. Racter turns reasoning off where it can and otherwise asks for the lowest effort the provider lists. Models that offer no choice keep their default. Appraise already decides what the character does and Check reviews that decision. Leaving reasoning at the default can make the player pay for hundreds of extra tokens on each step, even for a one-sentence reply. Racter never shows or saves the model's reasoning.
- The [evaluation judge](evaluation.md#judging) keeps the model's default reasoning because it weighs two answers without the pipeline's review steps.
- While a reply is on its way, the send button becomes a stop button. Stopping keeps the text received so far as the character's message.
- A failed reply never loses the user's message: it stays in the story, and the error offers to try again.
- Interface text says plainly that the provider bills the user.

## Failures

Every failure a provider reports is a `ProviderError` with one of these kinds, and each kind tells the user one thing they can do:

| Kind              | What the user is told                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `auth`            | The provider refused the key. Connect again, or paste another key, in Settings.                                   |
| `quota`           | The account behind the key is out of credit or over its limit. Top it up with the provider.                       |
| `rate-limit`      | Too many requests. Try again in a moment, or after the wait the provider gave, when it gave one.                  |
| `network`         | The provider could not be reached. Check the connection and try again.                                            |
| `unavailable`     | The provider or the model is down or overloaded. Try again later, or pick another model.                          |
| `invalid-request` | The provider refused the request, such as an unknown model or a story too long for the model. Pick another model. |
| `invalid-output`  | The model's answer did not fit what Racter asked, twice. Try again, or pick another model.                        |
| `aborted`         | Nothing: the user stopped it.                                                                                     |
| `unknown`         | Something failed that Racter could not classify. Try again; the details are in the console.                       |

## Contract

The provider contract, designed with the first story feature as [Architecture](../architecture.md#contracts) records, starts from these rules, and its conformance suite tests each one for every implementation:

- `listModels` returns each model id once, each with a non-empty name, its listed prices, its context window, and what it supports.
- `checkKey` answers a working key with `valid: true`, a refused key with `valid: false, reason: "rejected"`, and a key whose own spending limit is used up with `valid: false, reason: "no-credit"`. It throws only when it cannot reach an answer, as a `network` error, which includes OpenRouter answering with a server error (a 5xx status): the key was not judged, so it is neither saved nor reported as refused.
- `streamText` yields any number of `text` events, then exactly one `finish` event, last.
- Aborting the request's signal mid-stream stops it with an `aborted` error; a signal already aborted yields nothing.
- A refused key fails requests as `auth`, an empty account as `quota`, and throttling as `rate-limit`.
- Every failure is a `ProviderError` naming the provider, and no error ever contains the key or the request's messages, in its message, stack, or cause. The cause is built, not kept: it holds only the HTTP status, the provider's own error code with any key removed and cut to 300 characters, and a fixed message naming the status. The error the SDK threw, and the text the provider sent back, which can quote the request, are never kept.
- `generateObject` returns only an answer its schema accepts. An answer that does not parse or fit is asked for once more, with the failure named, as [Simulation](simulation.md#structured-answers) records, and a second such answer fails as `invalid-output`. That error's cause names the second failure and the field it is about, such as `messages: Expected at most 20 items`, so the evaluation can say why a draft failed. The app still shows only the message in the table above.
- `generateObject` offers the request's tools only to a model that supports tools, runs each call's input through the tool's schema before running it, and stops offering them after the request's limit of calls.
