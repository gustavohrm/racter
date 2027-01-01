---
status: APPROVED
last_updated: 2027-01-01
scope: Which model providers Racter supports, how users connect a key and pick models, how replies stream, and what each failure tells the user.
---

# Providers

Racter brings the interface; the user brings the model, the key, and the bill. This spec covers everything between the two: which providers Racter talks to, how a key gets in, and what happens when a provider says no.

## Supported providers

| Provider   | Id           | Why                                                                                                     |
| ---------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| OpenRouter | `openrouter` | One key and one bill for most models from most labs, each with its price listed. The only one, for now. |

OpenAI, Anthropic, and Google directly come after the first stable release, behind the same contract, as the [roadmap](../roadmap.md) records. They do not change what a story feels like, and every model they serve is also reachable through OpenRouter, so they wait while the stories are built. Rejected: all four from the start, which the first version of this spec had: four key checks, four sets of failures, and four providers to check by hand before each release, for no story that plays better.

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
  - OpenRouter returns to `/connect/openrouter?code=…`. Racter exchanges the code and the verifier for the key, deletes the verifier whether the exchange worked or not, replaces the address with one without the code, and reports whether the key was saved in Settings. When setup started while starting or playing a story, offer a return to it. Resolve it from what is kept in the browser and keep story data out of the sign-in URL.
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

- The model list comes from the provider (`TextProvider.listModels`) when a list of models first opens. Which models exist, what they cost, and what they support is read live and never kept, because it would be wrong by next Tuesday. What Racter adds to it is in [What Racter knows about a model](#what-racter-knows-about-a-model). Entries that only take batches of requests are left out, since they cannot answer in a chat.
- Wherever a model is chosen, its name is a button, and pressing it opens the list beside it. Each row shows the maker's logo or initial, the name, and how the price compares, with the maker beside the name, or what the model remembered in our tests where Racter has tested it. A model OpenRouter filters says so.
- **Favorites:** a star on each row marks a model as a favorite, kept as the `favoriteModelIds` [preference](../architecture.md#storage). With at least one, the list opens on the favorites alone, and one press takes the filter off. With none, it opens on the models Racter has tested. The model in use is shown even when the filter leaves it out.
- **Roleplay:** a model that OpenRouter lists in its roleplay category carries a Roleplay label, and one press shows those alone. The label is OpenRouter's judgment and not Racter's, and it is asked for without the key. When it cannot be fetched, the list works without it. Until 2026-12-22 the list opened on these while there were no favorites; one of them, tested, forgot 30 of the 34 things it was asked.
- A search looks through every model whatever the filter, and lists what the filter would hide after what it keeps, so a search never comes back empty because of a filter somebody forgot.
- **Price:** each model shows one to four dollar signs, so the cheap ones can be told from the expensive ones by somebody who has never heard of a token. A free model says so, and one with no price of its own, such as a router, says that it varies.
  - The level comes from the provider's listed prices, weighed as a reply uses them: about 40 tokens read for each one written, which is what the evaluation's runs of the whole pipeline measured. The second level starts at $0.30 per million tokens at that mix, the third at $1.50, and the fourth at $5.
  - The exact prices, for reading and for writing, and the context window stand at the foot of the list, for the model that is pointed at or focused, and for the one in use otherwise.
  - Racter never guesses what a reply costs: a reply is several requests of varying size, as [Simulation](simulation.md#cost) describes, and a guess shown as a number would be read as a promise. Where it has measured one, it says so in replies for a dollar, as [What Racter knows about a model](#what-racter-knows-about-a-model) describes; every other model shows its level alone.
  - Rejected: no prices at all, which the first version of this spec had, before OpenRouter was the one source; it sent users to another site to compare. Rejected: the two prices on every row under the words In and Out, tried on 2026-12-22, which only told something to people who know how a model is billed.
- Each [branch](branches.md#branches) of a story has its own model, chosen when the story starts. The last model chosen for a story is the default for the next, kept as the `nextModelId` [preference](../architecture.md#storage), a text of 1 to 200 characters. A missing or invalid preference means the user must choose one.
- The user can switch a story's model at any time, from the model's name under the message box or from the story's details. The switch is for the branch that is open:
  - Pressing a model switches it at once. The arrow keys only move through the list, because a key press must not move a story to a model that bills differently. Every row says how its price compares, and choosing the old model again undoes the switch. Until 2026-12-22 a choice was confirmed with "Use this model": that button guarded against the arrow keys, which now change nothing.
  - The next reply, and each reflection after it, comes from the new model, and the story so far goes along unchanged. Nothing already written is changed, and the story's place in the list of recently played stories does not move.
  - A switch made while a reply is being written waits for it, and that reply finishes on the model it began with. The wait shows as busy and says which model finishes the reply. Choosing the story's own model again gives the switch up, and choosing a third replaces it.
  - A story is changed one at a time across tabs, as [Architecture](../architecture.md#storage) records, so a switch also waits for another tab's reply, and fails as `simulation.story-missing` if the story was deleted meanwhile.
  - A failed reply whose message says to pick another model (`invalid-request`, `unavailable`, and `invalid-output`) has a "Pick another model" button, which opens the list of models.
- Each model also carries what the provider lists it as supporting: tool calls, structured outputs, and a JSON mode. The reply pipeline reads them to choose how it asks for a structured answer, as [Simulation](simulation.md#structured-answers) describes, and whether to offer the model a tool to search memory, as [Recall](simulation.md#recall) describes. The list does not filter on them: every listed model can play.
- Apart from [reasoning](#replies), requests use the provider's default generation settings. Racter exposes no temperature, length, or sampler settings until a story is shown to play worse without them.

### A second model

A story can name a second model for [planning and checking scenes](modalities.md#write) and for the [co-writer](modalities.md#the-co-writer). It is optional, and the story's own model does everything unless the user picks one. A strong model for thinking about a story can cost many times what a good one for writing it does, and one setting for both makes the user pay that price for every line. The steps of a [reply](simulation.md#a-reply) keep to the story's own model. The setting comes with the co-writer, the first thing to use it. Rejected: a model for each step, a page of choices nobody can judge.

## What Racter knows about a model

Hundreds of models are listed, and nothing in the list says which of them remembers a story, refuses a scene, or lasts a month on five dollars. Racter says what it knows from three sources, and never mixes them, because each is true in a different way:

| Source          | What it says                                                                                     | How long it stays true                                  |
| --------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| From OpenRouter | The price, the context window, the exact version, and whether OpenRouter filters it.             | Read when the list loads.                               |
| In our tests    | What it remembered, how long its replies are, and how many a dollar buys, for the tested models. | For that version, on that date. Both are always shown.  |
| With you        | How many replies it wrote for this player, what they cost, and which it refused.                 | Kept in this browser only, and counted from 2026-12-22. |

- **Models** is a place of its own in the sidebar, at `/models`, with a page for each model at `/models/<id>`. The list inside a story stays the quick way to switch.
- A model nobody tested says "Not tested". Nothing about it is guessed from its name, its price, or its maker.
- **Our tests** are the [evaluation](evaluation.md)'s runs: two stories of 400 messages, and 34 questions about small things said earlier in them, each with one right answer. The page shows every question as a mark, two of those that were missed, and the date. Two models a few answers apart are called too close to rank, because they are.
- **Start with one of these** names three tested models, in the order to try them, each with one sentence saying why. The first is DeepSeek V4.1 Flash 1214, and not Muse Ember 1.1, which remembered three more things out of 34: that gap is small enough to be luck, and a filter that ends a scene is a bad first evening.
- **Replies for a dollar** is what each reply cost in those runs plus what saving its memories cost, averaged over the two stories and rounded down to a ten, as [the measurement](../../apps/eval/reports/2026-12-22-cost-per-reply.md) shows. It is measured from the middle of a 400-message story to its end, where a reply reads the most, so a new story costs less.
- When OpenRouter moves a tested model's id to a newer version, the results stay and say that they are about an earlier one.
- The results ship with the app, in `packages/app/src/models/test-results.ts`. Changing one takes a new run.
- **With you** counts, for each model, the replies it wrote, what OpenRouter says its requests cost, and its refusals. A cost is counted when OpenRouter reports one: it reports none for a reply that was stopped, although it bills it, and the page says so. [Stories](stories.md#what-is-stored) records what is kept.
- **Refusals** are of two kinds:
  - The provider's filter ended the reply, or would not take the request. That is certain, so it is counted without asking.
  - The model wrote that it would rather not. To Racter that is a reply like any other, so the player marks it, with a button on the message, and can take the mark back. Racter does not look for such replies itself: a character may refuse too, and a wrong count is worse than a missing one. A scene that a model quietly softens is not counted at all, and the interface does not claim otherwise.
  - A count stands beside the number of replies it is out of, because two refusals mean one thing in ten replies and another in a thousand.

This reverses two decisions this spec held until 2026-12-22. **"Racter keeps no model list of its own"** weighed only that such a list goes stale. It did not weigh that a new player faces hundreds of names with nothing to choose by, nor that a result with a date and an exact version does not go stale: it stays true of what was tested. **"Racter never estimates what a reply costs"** still holds for a guess, and a measured cost is not one.

Rejected: **one overall score**, or a ranking. Memory, price, and refusals trade against each other differently for each player, and one number hides the trade. Rejected: **a score for writing**. People and the evaluation's judge disagree about which reply is better too often for a number to mean anything, as [Evaluation](evaluation.md#judging) records. Rejected: **changing the model by itself** after a refusal, which would bill the player for a model they did not pick. Rejected: **collecting refusals from everybody** to say how often a model refuses: it would send what happens in stories to a server, and there is none.

## Replies

- A reply streams in as the model writes it, after the steps that come before it, as [Simulation](simulation.md#a-reply) describes.
- Every request in the reply pipeline asks for the least reasoning the model allows. Racter turns reasoning off where it can and otherwise asks for the lowest effort the provider lists. Models that offer no choice keep their default. Appraise already decides what the character does and Check reviews that decision. Leaving reasoning at the default can make the player pay for hundreds of extra tokens on each step, even for a one-sentence reply. Racter never shows or saves the model's reasoning.
- The [evaluation judge](evaluation.md#judging) keeps the model's default reasoning because it weighs two answers without the pipeline's review steps.
- No answer runs past **16,000 tokens**, reasoning included, or the model's own maximum when that is lower. Every request sends the limit: replies, the steps before them, memory, drafts, and the evaluation's. Without it a model that falls into repeating itself writes until its own maximum, and the player pays for all of it: among the evaluation's 6,700 answers, two models did so, for up to 131,072 tokens an answer, while the longest answer of use took 8,559. A reply cut off there keeps its text, marked as stopped, and a structured answer is asked for once more, as [Simulation](simulation.md#structured-answers) says.
- A limit that would take a quarter or more of the model's window is not sent, where the window is the smaller of the model's and that of the host OpenRouter tries first. OpenRouter refuses a request whose prompt and limit do not fit the window together, and for windows of about 8,000 tokens drops the middle of the prompt instead. Such a window, of 64,000 tokens at most, ends a runaway answer by itself. Rejected: a lower limit for those models, which would cut off memories a model writes at length but well. Rejected: a limit for each step, close to what each usually takes, since a model that reasons at length would be cut off where it works today.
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

- `listModels` returns each model id once, each with a non-empty name, its listed prices, its context window, and what it supports, and, when the provider says so, its exact version and whether the provider filters it.
- `checkKey` answers a working key with `valid: true`, a refused key with `valid: false, reason: "rejected"`, and a key whose own spending limit is used up with `valid: false, reason: "no-credit"`. It throws only when it cannot reach an answer, as a `network` error, which includes OpenRouter answering with a server error (a 5xx status): the key was not judged, so it is neither saved nor reported as refused.
- `streamText` yields any number of `text` events, then exactly one `finish` event, last.
- Aborting the request's signal mid-stream stops it with an `aborted` error; a signal already aborted yields nothing.
- A refused key fails requests as `auth`, an empty account as `quota`, and throttling as `rate-limit`.
- A request given `onCost` calls it with what the provider says it cost, in US dollars, once for each request to the provider that reports a cost, whether or not the answer was of use. `generateObject` can make several. A cost that is not reported is not made up.
- A failure because the provider's own filter would not take the request, or ended its answer, says so in `isBlocked`, whatever its kind.
- Every failure is a `ProviderError` naming the provider, and no error ever contains the key or the request's messages, in its message, stack, or cause. The cause is built, not kept: it holds only the HTTP status, the provider's own error code with any key removed and cut to 300 characters, and a fixed message naming the status. The error the SDK threw, and the text the provider sent back, which can quote the request, are never kept.
- `generateObject` returns only an answer its schema accepts. An answer that does not parse or fit is asked for once more, with the failure named, as [Simulation](simulation.md#structured-answers) records, and a second such answer fails as `invalid-output`. That error's cause names the second failure and the field it is about, such as `messages: Expected at most 20 items`, so the evaluation can say why a draft failed. The app still shows only the message in the table above.
- `generateObject` offers the request's tools only to a model that supports tools, runs each call's input through the tool's schema before running it, and stops offering them after the request's limit of calls.
