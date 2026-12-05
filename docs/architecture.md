---
status: APPROVED
last_updated: 2026-12-03
scope: What goes where, the boundaries between the shared app and its hosts, and the decisions behind providers, storage, and hosting.
---

# Architecture

Racter runs entirely on the user's device. The browser talks straight to the model provider with the user's own key, stores everything in the browser's own storage, and never sends a key or a story to anything Racter runs. There is no Racter server, which is both the privacy story and the reason this costs nothing to host.

## Layout

A pnpm workspace with one shared package and one host:

- `packages/app` (`@racter/app`): the product. React interface, domain types, the provider and storage contracts, and everything that decides what Racter does.
- `apps/web` (`@racter/web`): the browser host. A Vite build of the app, served by Cloudflare at `racter.coden.dev`.

A desktop host is planned, as the [roadmap](roadmap.md) records, which is why the app is a package of its own rather than the web app's `src/`.

Dependencies point one way: a host depends on `@racter/app`, and the app never imports from a host.

## Boundaries

- The app MUST NOT reach a platform API that a host could lack, such as the window, the file system, or a desktop shell, except through a contract it defines and the host implements. The browser APIs every host has, IndexedDB, `fetch`, and `localStorage`, are not platform APIs in this sense: the desktop host is planned as a webview, which has them too.
- A contract is added with its first consumer, never ahead of one.
- Every implementation of a contract passes that contract's conformance suite, as [Contracts](#contracts) describes.

## Contracts

Two contracts carry everything the app does with the outside world. Each one lives in `packages/app/src/<area>/types.ts`, with a conformance suite next to it that turns its rules into tests, and a reference implementation that proves the suite passes for something that follows it.

| Contract       | Rules                                  | Suite                             | Reference implementation             |
| -------------- | -------------------------------------- | --------------------------------- | ------------------------------------ |
| `TextProvider` | [Providers](specs/providers.md)        | `src/ai/provider-contract.ts`     | `createScriptedProvider`, no network |
| `Storage`      | [Chats](specs/chats.md#what-is-stored) | `src/storage/storage-contract.ts` | `createMemoryStorage`, in memory     |

A new implementation's test file calls the suite with a harness that builds it, as `scripted-provider.test.ts` and `memory-storage.test.ts` do. A rule added to a contract is added to its suite in the same change, so every implementation is held to it at once.

## Providers

Providers are reached through the [AI SDK](https://ai-sdk.dev) (`ai` and its `@ai-sdk/*` provider packages, plus OpenRouter's own provider for it). Only the adapters in `packages/app/src/ai/providers/` import it; everything else sees `TextProvider`.

Why the AI SDK: streaming, tool calls, and structured output are the three things Racter's later features need (memory retrieval is tool calls, emotion tracking is structured output), and the SDK gives all three across every provider Racter supports, in the browser, with one API. Its community providers also cover signing in with a subscription, which the desktop host is planned to use.

Why behind a contract: the SDK breaks its API between majors, and did so from 4 to 5. Keeping it inside the adapters means a major upgrade touches those files and nothing else, and the conformance suite says when the upgrade is done.

Rejected:

- **Hand-written `fetch` adapters.** No dependency, but four streaming formats, four tool-call formats, and four error shapes to parse and keep current. That is the SDK's job, done once for everyone.
- **Each provider's official SDK.** Four dependencies with four APIs, several of them refusing to run in a browser without a flag, and no shared shape to put behind the contract.

## Storage

Chats, messages, and saved keys live in IndexedDB, through an in-house implementation of the `Storage` contract. Preferences, which are small and read at startup, live in `localStorage` through `@codenhub/store`.

Why IndexedDB for chats: a long roleplay is megabytes of text, and later images. `localStorage` holds a few megabytes per origin, blocks the page on every read and write, and stores strings only.

Why in-house rather than a library: the contract needs three object stores (chats, messages, keys), one index (messages by chat), and one transaction that spans two stores (deleting a chat with its messages). That is a small wrapper over the IndexedDB API. Rejected: Dexie, a capable library whose size and API surface buy nothing those needs use. Rejected: `@codenhub/store` for chats, which is `localStorage`-backed and has the limits above.

The browser can clear any of it: clearing site data, a private window, or storage pressure on a phone deletes everything. [Chats](specs/chats.md#what-is-stored) records what the interface tells the user about this.

## Shared presentation

The app's stylesheet, `@racter/app/style.css`, imports `@codenhub/styles/tw`, which brings Tailwind CSS v4 with CodenHub's tokens, reset, layout helpers, and component classes. The stylesheet MUST NOT also import `tailwindcss`, which would emit Tailwind's base styles twice. It declares its own folder with `@source`, because a host reaches the package through `node_modules`, where Tailwind does not scan on its own.

Components use the `@codenhub/styles` component classes (`.btn`, `.card`, `.ipt`, and the rest) wherever one fits, and Tailwind utilities for layout. Further CodenHub packages arrive with the first feature that needs them: `@codenhub/theme` for light and dark, `@codenhub/toaster` for toasts and confirmations, `@codenhub/icons` for icons, and `@codenhub/i18n` for interface text.

### Interface languages

The interface is English only until the first stable release, and translations land before it, as the [roadmap](roadmap.md) records. So that translating is filling in a dictionary rather than a refactor, every string a feature adds to the interface goes through `@codenhub/i18n` from the first feature that adds one. The holding page that ships now predates that rule and is replaced by the first feature.

## Hosting

`apps/web` deploys as an assets-only Cloudflare Worker: Cloudflare serves the build, runs none of Racter's code, and answers an unknown path with `index.html`, since the app routes in the browser. `apps/web/wrangler.jsonc` holds the configuration and `apps/web/src/public/_headers` the security headers.

The content security policy's `connect-src` lists exactly the provider origins in `PROVIDER_ORIGINS` (`packages/app/src/ai/types.ts`), and `apps/web/src/headers.test.ts` fails when the two lists disagree. Adding a provider means adding its origin in both places.

Every provider Racter supports accepts requests straight from a browser. Anthropic's API requires the `anthropic-dangerous-direct-browser-access: true` header to do so; the name is a warning to apps that would ship their own key in the page. Racter ships no key, which is the case the header exists for.

Rejected: **a server that proxies provider requests.** It would hide nothing a user needs hidden, would see every key and every story, would make Racter a custodian of secrets, and would cost money every month. The browser-only design avoids all of it.
