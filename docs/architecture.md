---
status: APPROVED
last_updated: 2027-01-02
scope: What goes where, the boundaries between the shared app and its hosts, and the decisions behind providers, storage, embeddings, errors, routing, hosting, accounts and paid use, and the desktop host.
---

# Architecture

Racter runs entirely on the user's device. The browser talks straight to the model provider with the user's own key, stores everything in the browser's own storage, and never sends a key or a story to anything Racter runs. There is no Racter server, which is both the privacy story and the reason this costs nothing to host. [Accounts, sync, and paid use](#accounts-sync-and-paid-use), once built, add one beside this design and never under it: without an account, everything in this paragraph stays true.

## Layout

A pnpm workspace with one shared package and its hosts:

- `packages/app` (`@racter/app`): the product. React interface, domain types, the contracts the app reaches the outside world through, and everything that decides what Racter does. What a story is for the person telling it is in [Stories](specs/stories.md).
- `apps/web` (`@racter/web`): the browser host. A Vite build of the app, served by Cloudflare at `racter.app`, with `racter.chat` redirecting to it.
- `apps/eval` (`@racter/eval`): a Node host that runs the app's reply pipeline against scripted stories to measure it, as [Evaluation](specs/evaluation.md) describes. It ships nothing to users.

A desktop and mobile host is planned, as [Desktop and mobile](#desktop-and-mobile) describes, which is why the app is a package of its own rather than the web app's `src/`.

Dependencies point one way: a host depends on `@racter/app`, and the app never imports from a host.

## Boundaries

- The app MUST NOT reach a platform API that a host could lack, such as the window, the file system, or a desktop shell, except through a contract it defines and the host implements. The browser APIs every host has, IndexedDB, `fetch`, and `localStorage`, are not platform APIs in this sense: the desktop host is a webview, which has them too.
- A contract is added with its first consumer, never ahead of one.
- Every implementation of a contract passes that contract's conformance suite, as [Contracts](#contracts) describes.

## Contracts

The app defines three contracts, each with the first feature that uses it:

| Contract   | Where                  | Rules                                    | Implemented by                                                                                       |
| ---------- | ---------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Provider   | `src/ai/types.ts`      | [Providers](specs/providers.md#contract) | OpenRouter, and a scripted provider with no network for tests and the evaluation's own tests.        |
| Storage    | `src/storage/types.ts` | [Stories](specs/stories.md#contract)     | `@codenhub/store`, on its IndexedDB driver in the browser and its memory driver in tests and Node.   |
| Embeddings | `src/memory/types.ts`  | [Embeddings](#embeddings), below         | The embedding model, in a Web Worker in the browser and in-process in Node, and a fake one in tests. |

The app implements all three itself, and a host chooses and configures an implementation, such as which storage driver or where the model's files are, and passes it in. A host implements a contract only for what the app cannot reach from every host, as [Boundaries](#boundaries) requires.

The host passes what it built to `App` as one `services` prop: the storage, the provider, the embedder, the id and clock functions, the preferences, the model catalog, and the story engine that runs the [reply pipeline](specs/simulation.md#a-reply) over them. `apps/web/src/main.tsx` builds the browser's. A component reaches them through the services context and never constructs one, so a test or another host swaps an implementation by passing a different object.

Each contract lives in `packages/app/src/<area>/types.ts`, with a conformance suite next to it that turns its rules into tests, and a reference implementation that proves the suite passes for something that follows it, such as a scripted provider with no network. A new implementation's test file calls the suite with a harness that builds it. A rule added to a contract is added to its suite in the same change, so every implementation is held to it at once.

## Providers

Providers are reached through the [AI SDK](https://ai-sdk.dev) (`ai`, major version 7, and its `@ai-sdk/*` provider packages, plus OpenRouter's own provider for it), called from the browser with the user's key. Only `packages/app/src/ai/` imports it; everything else sees the provider contract.

Why the AI SDK: streaming, tool calls, and structured output are the three things the [reply pipeline](specs/simulation.md#a-reply) needs (a model asking for a memory is a tool call, an appraisal or a reflection is structured output), and the SDK gives all three across every provider Racter supports, in the browser, with one API.

Why behind a contract: the SDK breaks its API between majors, as it did from 4 to 5. Keeping it inside `src/ai/` means a major upgrade touches those files and nothing else, and the conformance suite says when the upgrade is done.

The AI SDK and OpenRouter's provider both need `zod` at run time. It stays inside `src/ai/` with them: the app's own schemas are written with `@codenhub/validation`, which hands the SDK a JSON Schema directly, so a second schema library never spreads past the files that need it.

Models are always passed as provider instances, such as `openrouter("…")`, never as a bare model id string, which the SDK resolves through Vercel's AI Gateway. The gateway is a proxy holding a Vercel key, the design [Hosting](#hosting) rules out. `ai` depends on `@ai-sdk/gateway` regardless; nothing in Racter configures it, and the content security policy does not allow its origin.

Rejected:

- **Hand-written `fetch` adapters.** No dependency, but four streaming formats, four tool-call formats, and four error shapes to parse and keep current. That is the SDK's job, done once for everyone.
- **Each provider's official SDK.** Four dependencies with four APIs, several of them refusing to run in a browser without a flag, and no shared shape to put behind the contract.
- **OpenAI's SDK against each provider's OpenAI-compatible endpoint.** One dependency and one API, but Anthropic's and Google's compatibility endpoints cover a subset of their own APIs, so features Racter needs later would mean a second client anyway.

### Signing in with a subscription

Using a ChatGPT or Claude plan instead of an API key is planned for the desktop host only, where the provider's terms allow a third-party app to do it, and is designed with that host. Two constraints shape it:

- The AI SDK community providers for it, such as `ai-sdk-provider-claude-code` and `ai-sdk-provider-codex-cli`, run in Node.js and start the provider's command-line tool installed on the computer. A Tauri webview has no Node.js, so the desktop host would start that tool itself, from Rust or a bundled helper process, behind a contract the app defines.
- Anthropic's Agent SDK documentation does not allow third-party apps to offer claude.ai login or subscription rate limits without Anthropic's approval, so a Claude plan is not promised. OpenAI's terms for a ChatGPT plan through Codex are checked before that work starts.

## Storage

Everything Racter keeps goes through `@codenhub/store`: characters, personas, Scenarios, stories with their branches, messages, memory, [record](specs/write.md#the-storys-record), and [talk with the co-writer](specs/co-writer.md#what-is-stored), the record of what each model did, and the saved key on its IndexedDB driver, and what is small and read at startup, on its `localStorage` driver. That is three groups, each under a key of its own:

| Key                   | Holds                                                                                                                                                                                                                                                                       | Owner                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `racter:consent:`     | When the user accepted the [age gate and disclaimer](specs/content.md#age-gate).                                                                                                                                                                                            | `acceptance`, one record.                                                                    |
| `racter:preferences:` | The default model for a new story (`nextModelId`), the models marked as favorites (`favoriteModelIds`), how often to be reminded of a backup (`backupReminder`), when the last one was made (`lastBackupAt`), and when the reminder was last put off (`backupPostponedAt`). | [Providers](specs/providers.md#models) and [Backups](specs/backups.md#keeping-stories-safe). |
| `racter:theme`        | Light or dark, written by `@codenhub/theme`, which the pre-paint script reads.                                                                                                                                                                                              | [Shared presentation](#shared-presentation).                                                 |

A preference that is missing, unreadable, or fails its schema reads as not chosen, never as an error: the interface falls back to its default.

Why IndexedDB for stories: a long roleplay is megabytes of text and embeddings, and pictures besides. `localStorage` holds a few megabytes per origin, blocks the page on every read and write, and stores strings only.

The store is key-value, with no indexes and no transactions across keys, so the layout does without both:

- Characters, personas, Scenarios, stories, branches, messages, versions of memory and of a book's record, messages with the co-writer, adaptations, the uses of a model, and the key are stored one record per id. A use is written once per reply, draft, or memory update rather than added to a running total, so two tabs never overwrite each other's count. Everything that belongs to one story is stored by kind, each kind under a prefix of their own per story, a branch as `branch:<storyId>:<branchId>`, with a key that sorts in the order they were written. Listing them lists the keys under the prefix and reads them together, which stands in for an index.
- Messages form a tree and a branch names its latest one, as [Branches](specs/branches.md#how-a-story-with-branches-is-read) describes. Storage reads a story's messages and keeps those on the path asked for, so nothing above it handles the tree. Rejected: a list of message ids on each branch, which is rewritten whole with every message and is one more thing that can disagree with the messages.
- **A message is written first, then the branch's latest message.** If the second write is lost, the next load follows the newer messages of that branch from the one it names, so what was said is not. A message records the branch it was written on, so that load never follows another branch's. Making a branch writes only its own record, and first one for the original branch in a story from before branches. Deleting a message first points the messages after it, and the branches that split off or end at it, to the one before, and removes it last, so a failure in between leaves a story that opens with everything else in it.
- A new message's id must sort after its parent's, whatever the clock did in between, so the id source takes the parent's id as a floor.
- Deleting a story deletes the story's own record first and everything else of it after. A failure in between leaves records that no story points to, which the interface never shows and a later cleanup finds by their prefix, never a story with parts missing. That stands in for the transaction. Deleting a branch first has the story open on another one, then deletes the corrections made at the branch's own position, then its record, and last the messages and memory no other branch uses. Those corrections go before the record because nothing else says whose they are. While another branch of the story cannot be read, what that one may use is kept. Deleting a character, which is refused while it shares a story with others, deletes its dependent stories first, each the same way, and the character last, so a failure in between leaves a character with fewer stories, never a story whose character is gone.
- Writes to the same key from two tabs overwrite each other, and the last one wins. With one record per message and per memory entry, that reaches only records that are rewritten whole, such as a story's own and a branch's. Memory is stored as versions that are added, and one is written again only for its vector, as [Simulation](specs/simulation.md#recall) records, or when a message it was written after or came from is deleted.
- Changes to one story take turns across tabs, under browser locks named for the story (the Web Locks API), whichever branch they are on. Whatever changes what is already there holds the story alone: deleting a branch or a version, an edit, a delete, a correction of memory or of who heard a message, a re-embedding, and a change of the cast, the model, or how the story is played. Replies and reflections only add to a story, so they share it, under two narrower locks: one reply is written at a time, each one in a round on its own, and one piece of work at a time runs for each character. Another version of a reply shares it too, since it is a message beside the one there was and takes nothing back. So does making a branch, which writes only its own record. So does moving to another version, under the lock for replies and the one for saving: if it held the story alone, the arrows would wait for a reflection still running. So a character's reply waits for their own reflection and for nobody else's. One more lock, held only while a new message is saved, has it follow the branch's latest message as it is then: two tabs that each saved one after the same message would split the line in two, and one of them would vanish from the page. The locks are always taken in the same order, the story's, then the reply's, then the character's, then the one for saving, so no two pieces of work wait for each other. Without the locks, a tab that read the story before another tab changed it writes from what it read, which restores a deleted story, a deleted fact, or memory of a message the user edited away. A send made while another tab holds a lock it needs waits and shows as thinking. Within one tab the changes queue in the order they were made, and the browser's lock is taken after that, so a tab never waits on itself. A browser without the API falls back to the queue within the tab. Rejected: a lock for each branch, which lets two branches be answered at once, and has to work out which branches a change to a shared message reaches before it can take the right ones. Rejected: one tab per story, with a takeover screen in the others, which adds a screen state and a takeover flow to prevent what the locks already prevent. Rejected: one lock for everything, which a story with one character had and which would hold every reply of a round until everybody's memory of the last one was written.

A branch reads the cast, the Notes, and the pins as they stood at its split point, so each records the message it took effect after: when a character joined, which reply used a Note up, when a memory was pinned. Copying a branch never copies model-use records.

An import publishes a story only after everything else of it is written, by writing the story's own record last. Records no story points to are invisible, and importing again is safe.

Every value read is checked against a schema written with `@codenhub/validation`, which the store accepts as a Standard Schema, because what an older version of Racter wrote, or someone edited by hand, can be wrong. An [imported file](specs/backups.md#export-and-import) is checked with the same schemas.

What is stored carries the version of its format, and so does an exported file. A change that would make an older record fail its schema comes with the step that upgrades one, run when Racter opens or the file is imported. A change that older records still pass needs no step, but still raises the version when an older Racter would misread what the new one writes. Data from a newer version than the app knows is left alone, with a message to reload. A record that still fails its schema is reported, never left out in silence: a story missing from the list looks deleted to the person who wrote it. Version 1 is a story as a single line of messages. Version 2 adds branches, and reads a version 1 story [as it is](specs/branches.md#stories-from-before-branches).

The version is one record beside the others, written before the first of them, and storage without one counts as version 1. Read it before every operation so a tab that sees a newer format refuses to start more work. A save that had already passed the check when another tab raised the version can still land, which is why version 2 reads such a message as the next one on the story's first branch.

Why `@codenhub/store` rather than a wrapper of our own: this reverses the earlier choice of an in-house IndexedDB wrapper, which rejected `@codenhub/store` because it was backed by `localStorage` only. Since 0.2 it has an IndexedDB driver, and the layout above covers what it lacks. The package is marked experimental; a defect found in it is worked around here and fixed upstream, as [Contributing](../CONTRIBUTING.md#a-defect-found-mid-task) describes. Rejected: the in-house wrapper, which buys an atomic delete with code nothing else runs. Rejected: Dexie, a capable library whose size and API surface buy nothing those needs use.

Saved keys are stored unencrypted, as [Security](guidelines/security.md#api-keys) records with its reason. `@codenhub/crypto` is not used: it hashes passwords, and Racter has none.

The browser can clear any of it: clearing site data, a private window, storage pressure on a phone, or Safari after seven days of use without touching the site deletes everything. [Backups](specs/backups.md#keeping-stories-safe) records what the interface tells the user about this.

## Embeddings

[Simulation](specs/simulation.md#recall) searches a story's memory by meaning, with embeddings computed in the browser by a small embedding model, so a search costs nothing, needs no second key, and sends no story text anywhere. Only `packages/app/src/memory/` touches the model; everything else asks it for vectors through a contract, like the provider's.

The model's files are served from Racter's own origin, as part of the build, and the browser keeps them after the first download. That keeps the content security policy's `connect-src` to the providers, and keeps a third-party model host out of what the page trusts. Running the model needs WebAssembly, which the policy allows with `'wasm-unsafe-eval'` in `script-src`: it permits compiling WebAssembly, not JavaScript's `eval`. Every served file stays within Cloudflare's limit of 25 MiB.

The model is `all-MiniLM-L6-v2`, quantized to 8 bits (`all-MiniLM-L6-v2-q8`, the name a stored vector records), about 23 MB, run with [Transformers.js](https://huggingface.co/docs/transformers.js) (`@huggingface/transformers`) on ONNX Runtime's plain WebAssembly build, about 14 MB. Transformers.js runs the same model in a browser and in Node, which the evaluation needs, as [Evaluation](specs/evaluation.md#where-it-lives) records. In the browser it runs in a Web Worker, so computing vectors never holds up typing or scrolling. Its defaults load the runtime from jsDelivr and the model from Hugging Face; Racter sets both paths to its own origin, and turns remote models off.

Three choices follow from how the runtime behaves, and each has a reason:

- **One text per run.** This model's output depends on the batch it is computed in: a text embedded in a batch had a cosine similarity of 0.990 to itself embedded alone, so the same text would give a different vector depending on what else was waiting. The embedder runs texts one at a time, which the contract's rule that the same text gives the same vector requires.
- **No cache of the compiled runtime.** With it on, Transformers.js imports the runtime's loader from a `blob:` URL, which `script-src 'self'` refuses. The browser's own HTTP cache keeps the files instead.
- **The plain build, by name.** Transformers.js imports `onnxruntime-web/webgpu`, whose default build embeds a 27 MB variant that the bundler would emit beside the app, over Cloudflare's limit. The web build resolves that import to the build that loads its runtime from a URL, and the embedder names the plain files. The build fails if any other WebAssembly file, or any file over 25 MiB, ends up in it.

The model's pinned revision, its dimension, and each file's SHA-256 hash are committed in `packages/app/src/memory/model.json`. The model's files are downloaded from Hugging Face by `scripts/models.ts`, which the web build runs, and each is checked against its hash: a file that does not match fails the build, so a changed upload on Hugging Face cannot reach users unnoticed. They are kept in the git-ignored `.cache/models/`, so a build downloads them once, and the evaluation reads the same files. A Vite plugin in `apps/web` serves the model's files at `/models/<revision>/<repo>/<file>` and the runtime's, from the `onnxruntime-web` package Transformers.js installs, at `/ort/`, in development and in the build. Rejected: committing them to git, which every clone of the repository would download for good, whatever replaces the model later.

The embeddings contract's suite tests these rules for every implementation:

- Embedding a list of texts returns one vector per text, in the same order, each with the model's dimension and a length of 1, so comparing two vectors is a dot product.
- The same text gives the same vector, within rounding.
- An empty list returns an empty list without loading the model.
- The implementation names its model, and a vector stored with a story records that name.
- Aborting the request's signal rejects it, and a failure to load the model rejects every request with an error that says the model could not be loaded, never a vector of zeros.

The model is trained on English. A story in another language still finds names and exact words through the search by words [Recall](specs/simulation.md#recall) runs beside it, but its search by meaning is weaker, which the [evaluation](specs/evaluation.md#what-runs-have-still-to-settle) is to measure. The contract keeps the model replaceable: a vector records which model computed it, and a change of model computes a story's vectors again the next time it opens.

Rejected: an embedding API through a provider, as [Simulation](specs/simulation.md#recall) records. Rejected: loading the model from Hugging Face's servers, which is the libraries' default: one more origin the page trusts, and one more party that sees each visitor. Rejected for now: `multilingual-e5-small`, which covers other languages but is about 118 MB, five times the download, and over the per-file limit unless split. Rejected: ONNX Runtime's default build, at 27 MB over the per-file limit, and its WebGPU build, which is larger still and buys speed a sentence-sized model does not need. Rejected: static embeddings such as Model2Vec, smaller and instant, but noticeably worse at finding by meaning, which is the reason to embed at all.

## Errors

Every failure the interface shows goes through `@codenhub/error`, from the first feature that can fail. What the code catches, from the AI SDK, the store, or the browser, becomes an `AppError` with a message that is safe to show, a code the interface branches on, and whether retrying is safe. The failures [Providers](specs/providers.md#failures) lists are registered as codes once, at startup, and the package's React error boundary shows what a component throws.

Why: an error nobody registered shows a generic message instead of its own text, which from a provider can quote the request, so a key or a story cannot reach the screen through an error message by accident.

What is registered, with whether the same call is safe to repeat:

| Code                                                                                              | Means                                                                                                          | Retryable                       |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `provider.<kind>`, for each kind in [Failures](specs/providers.md#failures), `unknown` among them | A provider request failed.                                                                                     | Yes, except `provider.aborted`. |
| `store.read_failed`, `store.write_failed`                                                         | The browser's storage could not be read or written.                                                            | Yes.                            |
| `store.quota_exceeded`, `store.invalid_value`                                                     | Storage is full, or a value does not fit its schema.                                                           | No.                             |
| `storage.newer-format`                                                                            | A newer Racter wrote what is stored, such as one updated in another tab. Reloading loads it.                   | No.                             |
| `embedder.failed`                                                                                 | The embedding model could not be loaded or run.                                                                | Yes.                            |
| `simulation.story-missing`                                                                        | The story, its branch, a character in it, or its persona no longer exists, such as one deleted in another tab. | No.                             |
| `simulation.not-found`                                                                            | The message or memory entry named does not exist.                                                              | No.                             |
| `simulation.nothing-to-retry`                                                                     | The latest message is not the user's and no round was cut short, so there is nothing to try again.             | No.                             |
| `simulation.nothing-to-regenerate`                                                                | No character has replied since the user's last message, so there is nothing to write again.                    | No.                             |
| `simulation.invalid-input`                                                                        | The message or correction does not fit what storage accepts.                                                   | No.                             |
| `simulation.too-many-pins`                                                                        | A character has as many pinned memories as they can.                                                           | No.                             |
| `simulation.pins-too-long`                                                                        | What a character has pinned does not fit the model beside the story.                                           | No.                             |

Retryable means that repeating the call is safe, not that it will work: a repeated call can fail the same way, as `provider.unknown` can. A simulation error carries a fixed message and the name of the field at fault, never the user's text.

## Routing

The app routes in the browser with React Router in declarative mode. Each screen, story, and branch has its own path, so reloading the page or going back lands where the user was.

| Path                                                                                          | Screen                                                                                       |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/`                                                                                           | Home, with the latest stories.                                                               |
| `/stories/new`                                                                                | Starting a story.                                                                            |
| `/stories/:storyId`                                                                           | A story, on the branch last open.                                                            |
| `/stories/:storyId/branches/:branchId`                                                        | One branch of it, so that two tabs can hold two branches and a reload stays on the same one. |
| `/scenarios/:scenarioId`                                                                      | Editing a saved setup.                                                                       |
| `/characters`, `/characters/new`, `/characters/:characterId`, `/characters/:characterId/edit` | The characters, creating one, one's page, and editing one.                                   |
| `/personas`                                                                                   | The personas.                                                                                |
| `/models`, `/models/<model id>`                                                               | The models, and one's page. A model id contains a slash.                                     |
| `/settings`                                                                                   | Settings.                                                                                    |
| `/connect/openrouter`                                                                         | Where OpenRouter's sign-in sends the user back to.                                           |
| Any other path                                                                                | A page that says it was not found.                                                           |

Before any of them, the app shows the [age gate](specs/content.md#age-gate) until it is accepted. A screen that throws shows the error boundary's message, not a blank page.

Rejected: keeping the current screen in component state, which loses it on every reload.

## Shared presentation

The app's stylesheet, `@racter/app/style.css`, imports `@codenhub/styles/tw`, which brings Tailwind CSS v4 with CodenHub's tokens, reset, layout helpers, and component classes. The stylesheet MUST NOT also import `tailwindcss`, which would emit Tailwind's base styles twice. It declares its own folder with `@source`, because a host reaches the package through `node_modules`, where Tailwind does not scan on its own. Brand logos are not in the icons a project gets by default, so the stylesheet asks for the `simple-icons` family by name, and the build emits only the ones the app uses: OpenRouter's, and those of the makers of models that `models/makers.ts` names. A maker without a logo there shows its initial.

Components use the `@codenhub/styles` component classes (`.btn`, `.card`, `.ipt`, and the rest) wherever one fits, and Tailwind utilities for layout. Further CodenHub packages arrive with the first feature that needs them: `@codenhub/theme` for light and dark, `@codenhub/toaster` for toasts and confirmations, `@codenhub/icons` for icons, and `@codenhub/i18n` for interface text.

- Icons come through `@codenhub/icons/tw`, so Tailwind emits only the icons the app names; the plain stylesheet would ship every Phosphor icon, over a megabyte.
- The theme's pre-paint script, which sets light or dark before the first paint, is served as a file (`/theme.js`) from Racter's own origin, not inlined, so `script-src` stays `'self'` with no hash or nonce to keep in step.
- Messages are rendered from Markdown by `react-markdown`, which builds React elements and never sets HTML; raw HTML in a message is dropped, as [Security](guidelines/security.md#foreign-script) requires. Rejected: a renderer of our own, which is a parser for text a model writes, the input most worth getting right, written by hand.

### Interface languages

The interface is English only through the first stable release, and translations come after it, as the [roadmap](roadmap.md) records. So that translating is filling in a dictionary rather than a refactor, every string a feature adds to the interface goes through `@codenhub/i18n` from the first feature that adds one.

## Hosting

`apps/web` deploys as an assets-only Cloudflare Worker: Cloudflare serves the build, runs none of Racter's code, and answers an unknown path with `index.html`, since the app routes in the browser. `apps/web/wrangler.jsonc` holds the configuration and `apps/web/src/public/_headers` the security headers. Anyone can host a copy, on Cloudflare or elsewhere, as [Self-hosting](guides/self-hosting.md) describes.

The content security policy's `connect-src` lists exactly the origins of the providers [Providers](specs/providers.md#supported-providers) names, so adding a provider adds its origin there, and dropping one removes it.

Every provider Racter supports or plans to accepts requests straight from a browser. Anthropic's API requires the `anthropic-dangerous-direct-browser-access: true` header to do so; the name is a warning to apps that would ship their own key in the page. Racter ships no key, which is the case the header exists for.

Rejected: **a server that proxies requests made with the user's own key.** It would hide nothing a user needs hidden, would see every key and every story, would make Racter a custodian of secrets, and would cost money every month. The browser-only design avoids all of it.

The public app is served from its final address from the first public deployment, because the browser ties everything in [Storage](#storage) to the address: a move leaves every story behind, and only an export by hand brings one along.

### Installing

The web host carries a [web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) and its icons, so a browser can add Racter to a home screen or a computer's apps. It protects stories more than it adds convenience: Safari keeps the data of a Home Screen app and deletes an unused site's, as [Backups](specs/backups.md#keeping-stories-safe) records. An installed Racter still needs a connection. Rejected for now: a service worker, which installing no longer requires and which would add a second, cached copy of the app to keep up to date.

## Accounts, sync, and paid use

None of this is built. The [roadmap](roadmap.md#planned-not-the-focus-accounts-sync-and-paid-use) says when it may be and what has to be answered first. These rules are settled now, so that nothing built before it stands in its way and no version of it weakens what Racter promises without it.

- **Everything works without an account.** The app never asks for one to play, to export, or to use the user's own key.
- **The user's own key never reaches Racter.** Its requests go from the browser to the provider, signed in or not, and the key is left out of sync, so each device is connected on its own.
- **Synced data is encrypted in the browser, with a key Racter never has.** Racter's server holds the account's email address, encrypted records, and their sizes and times. A recovery key is shown once, when sync is turned on. Losing it, with no signed-in device left, loses the synced copy for good, and the interface says so before turning sync on. What is still in a browser is unaffected.
- **Paid use passes through Racter, and Racter says so.** The provider's key is Racter's, so the request goes through Racter's server, which sees the text on its way. It keeps none of it and logs none of it: what is stored is the model, the tokens, the cost, and the time, which billing needs. "Racter never sees the story" is true of the user's own key only, and is never said of paid use.
- **The user chooses between the two, and Racter never switches.** A key that fails or runs dry is an error to show, not a reason to send the story through Racter instead.
- **Cards never reach Racter.** The payment processor's own page takes them.
- **Leaving is complete.** Deleting an account deletes its synced records and its email address, and leaves the stories in the browser where they are.

It fits the design as it stands. Paid use is one more implementation of the provider contract, and sync sits behind the storage contract, so stories and the reply pipeline know about neither. The server is a Worker of its own at an address of its own, so the one that serves the app still runs none of Racter's code, and the content security policy gains exactly one origin.

What encryption does not cover: whoever serves a web app can serve a changed one, so a user of sync still trusts the code Racter ships. The encryption protects synced stories from a leaked database, from a curious look, and from a demand for what the server holds. The source is public, and anyone may host it for themselves, for whoever wants to trust less than that.

Rejected: **no accounts, ever**, and export alone for moving stories. It leaves out people who play on a phone and a computer, for whom a file moved by hand every evening is no answer, and people who will never open an account with a model provider. Rejected: **sync that Racter can read**, which would make recovering a lost password easy, and would make one breach publish everybody's stories. Rejected: **an account for everyone**, which would collect an email address from people who need nothing from a server.

## Desktop and mobile

Planned after the first stable release, as the [roadmap](roadmap.md) records: a host built with [Tauri](https://tauri.app), which renders the same app in the operating system's own webview and ships no browser of its own.

Why Tauri: an installer of a few megabytes that starts fast, and a webview has the IndexedDB, `fetch`, and `localStorage` the app already uses, so the app runs in it unchanged. Rejected: Electron, which bundles a copy of Chromium and Node.js into every install for APIs the app does not use.

What it changes:

- The webview differs per system: Safari's WebKit on macOS and iOS, WebView2 on Windows, WebKitGTK on Linux, and Android's WebView. Safari joins the browsers the app is tested in.
- Tauri's mobile support is younger than its desktop support, so mobile follows desktop.
- The host can make requests from Rust, outside the webview's cross-origin rules, which is what makes local models reachable, and can keep keys in the operating system's credential store. Each reaches the app through a contract the host implements, as [Boundaries](#boundaries) requires.
