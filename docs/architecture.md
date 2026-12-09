---
status: APPROVED
last_updated: 2026-12-09
scope: What goes where, the boundaries between the shared app and its hosts, and the decisions behind providers, storage, errors, routing, hosting, and the desktop host.
---

# Architecture

Racter runs entirely on the user's device. The browser talks straight to the model provider with the user's own key, stores everything in the browser's own storage, and never sends a key or a story to anything Racter runs. There is no Racter server, which is both the privacy story and the reason this costs nothing to host.

## Layout

A pnpm workspace with one shared package and one host:

- `packages/app` (`@racter/app`): the product. React interface, domain types, the contracts the app reaches the outside world through, and everything that decides what Racter does.
- `apps/web` (`@racter/web`): the browser host. A Vite build of the app, served by Cloudflare at `racter.coden.dev`.

A desktop and mobile host is planned, as [Desktop and mobile](#desktop-and-mobile) describes, which is why the app is a package of its own rather than the web app's `src/`.

Dependencies point one way: a host depends on `@racter/app`, and the app never imports from a host.

## Boundaries

- The app MUST NOT reach a platform API that a host could lack, such as the window, the file system, or a desktop shell, except through a contract it defines and the host implements. The browser APIs every host has, IndexedDB, `fetch`, and `localStorage`, are not platform APIs in this sense: the desktop host is a webview, which has them too.
- A contract is added with its first consumer, never ahead of one.
- Every implementation of a contract passes that contract's conformance suite, as [Contracts](#contracts) describes.

## Contracts

The app defines no contracts yet. The provider and storage contracts are designed with the first chat feature, once how characters work, remember, and interact is designed far enough that an interface written ahead of it would not fix that design in advance. [Providers](specs/providers.md#contract) and [Chats](specs/chats.md#contract) hold the rules each one starts from.

Each contract lives in `packages/app/src/<area>/types.ts`, with a conformance suite next to it that turns its rules into tests, and a reference implementation that proves the suite passes for something that follows it, such as a scripted provider with no network. A new implementation's test file calls the suite with a harness that builds it. A rule added to a contract is added to its suite in the same change, so every implementation is held to it at once.

## Providers

Providers are reached through the [AI SDK](https://ai-sdk.dev) (`ai`, major version 7, and its `@ai-sdk/*` provider packages, plus OpenRouter's own provider for it), called from the browser with the user's key. Only `packages/app/src/ai/` imports it; everything else sees the provider contract.

Why the AI SDK: streaming, tool calls, and structured output are the three things Racter's later features need (memory retrieval is tool calls, emotion tracking is structured output), and the SDK gives all three across every provider Racter supports, in the browser, with one API.

Why behind a contract: the SDK breaks its API between majors, as it did from 4 to 5. Keeping it inside `src/ai/` means a major upgrade touches those files and nothing else, and the conformance suite says when the upgrade is done.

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

Everything Racter keeps goes through `@codenhub/store`: chats, messages, and saved keys on its IndexedDB driver, and preferences, which are small and read at startup, on its `localStorage` driver.

Why IndexedDB for chats: a long roleplay is megabytes of text, and later images. `localStorage` holds a few megabytes per origin, blocks the page on every read and write, and stores strings only.

The store is key-value, with no indexes and no transactions across keys, so the layout does without both:

- Chats and keys are stored one record per id. Messages are stored under a prefix per chat, one record per message, with a key that sorts in the order the messages were written. Listing a chat's messages lists the keys under its prefix and reads them together, which stands in for an index.
- Deleting a chat deletes its messages first and the chat last. A failure in between leaves messages that no chat points to, which the interface never shows and a later cleanup finds by their prefix, never a chat with messages missing. That stands in for the transaction.
- Writes to the same key from two tabs overwrite each other, and the last one wins. With one record per message, that reaches only a chat's own record, such as when it was last played.

Every value read is checked against a schema written with `@codenhub/validation`, which the store accepts as a Standard Schema, because what an older version of Racter wrote, or someone edited by hand, can be wrong. Imports, once they exist, are checked with the same schemas.

Why `@codenhub/store` rather than a wrapper of our own: this reverses the earlier choice of an in-house IndexedDB wrapper, which rejected `@codenhub/store` because it was backed by `localStorage` only. Since 0.2 it has an IndexedDB driver, and the layout above covers what it lacks. The package is marked experimental; a defect found in it is worked around here and fixed upstream, as [Contributing](../CONTRIBUTING.md#a-defect-found-mid-task) describes. Rejected: the in-house wrapper, which buys an atomic delete with code nothing else runs. Rejected: Dexie, a capable library whose size and API surface buy nothing those needs use.

Saved keys are stored unencrypted, as [Security](guidelines/security.md#api-keys) records with its reason. `@codenhub/crypto` is not used: it hashes passwords, and Racter has none.

The browser can clear any of it: clearing site data, a private window, or storage pressure on a phone deletes everything. [Chats](specs/chats.md#what-is-stored) records what the interface tells the user about this.

## Errors

Every failure the interface shows goes through `@codenhub/error`, from the first feature that can fail. What the code catches, from the AI SDK, the store, or the browser, becomes an `AppError` with a message that is safe to show, a code the interface branches on, and whether retrying is safe. The failures [Providers](specs/providers.md#failures) lists are registered as codes once, at startup, and the package's React error boundary shows what a component throws.

Why: an error nobody registered shows a generic message instead of its own text, which from a provider can quote the request, so a key or a story cannot reach the screen through an error message by accident.

## Routing

The app routes in the browser with React Router, in its declarative mode, from the first feature with a second screen. Each chat has its own path, so reloading the page or going back lands where the user was.

Rejected: keeping the current screen in component state, which loses it on every reload.

## Shared presentation

The app's stylesheet, `@racter/app/style.css`, imports `@codenhub/styles/tw`, which brings Tailwind CSS v4 with CodenHub's tokens, reset, layout helpers, and component classes. The stylesheet MUST NOT also import `tailwindcss`, which would emit Tailwind's base styles twice. It declares its own folder with `@source`, because a host reaches the package through `node_modules`, where Tailwind does not scan on its own.

Components use the `@codenhub/styles` component classes (`.btn`, `.card`, `.ipt`, and the rest) wherever one fits, and Tailwind utilities for layout. Further CodenHub packages arrive with the first feature that needs them: `@codenhub/theme` for light and dark, `@codenhub/toaster` for toasts and confirmations, `@codenhub/icons` for icons, and `@codenhub/i18n` for interface text.

### Interface languages

The interface is English only until the first stable release, and translations land before it, as the [roadmap](roadmap.md) records. So that translating is filling in a dictionary rather than a refactor, every string a feature adds to the interface goes through `@codenhub/i18n` from the first feature that adds one. The holding page that ships now predates that rule and is replaced by the first feature.

## Hosting

`apps/web` deploys as an assets-only Cloudflare Worker: Cloudflare serves the build, runs none of Racter's code, and answers an unknown path with `index.html`, since the app routes in the browser. `apps/web/wrangler.jsonc` holds the configuration and `apps/web/src/public/_headers` the security headers.

The content security policy's `connect-src` lists exactly the origins of the providers [Providers](specs/providers.md#supported-providers) names, so adding a provider adds its origin there.

Every provider Racter supports accepts requests straight from a browser. Anthropic's API requires the `anthropic-dangerous-direct-browser-access: true` header to do so; the name is a warning to apps that would ship their own key in the page. Racter ships no key, which is the case the header exists for.

Rejected: **a server that proxies provider requests.** It would hide nothing a user needs hidden, would see every key and every story, would make Racter a custodian of secrets, and would cost money every month. The browser-only design avoids all of it.

## Desktop and mobile

Planned after the MVP, as the [roadmap](roadmap.md) records: a host built with [Tauri](https://tauri.app), which renders the same app in the operating system's own webview and ships no browser of its own.

Why Tauri: an installer of a few megabytes that starts fast, and a webview has the IndexedDB, `fetch`, and `localStorage` the app already uses, so the app runs in it unchanged. Rejected: Electron, which bundles a copy of Chromium and Node.js into every install for APIs the app does not use.

What it changes:

- The webview differs per system: Safari's WebKit on macOS and iOS, WebView2 on Windows, WebKitGTK on Linux, and Android's WebView. Safari joins the browsers the app is tested in.
- Tauri's mobile support is younger than its desktop support, so mobile follows desktop.
- The host can make requests from Rust, outside the webview's cross-origin rules, which is what makes local models reachable, and can keep keys in the operating system's credential store. Each reaches the app through a contract the host implements, as [Boundaries](#boundaries) requires.
