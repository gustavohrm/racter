# @racter/app

The Racter app itself: the React interface, the domain types, and the contracts it uses to reach the outside world. Hosts such as [`apps/web`](../../apps/web) render it; it never imports from them. Private to this workspace, never published.

## What is in it

- `src/app.tsx`: the root component a host renders.
- `src/style.css`: the stylesheet a host imports as `@racter/app/style.css`, built on `@codenhub/styles`.
- `src/ai/`: the `TextProvider` contract, `ProviderError`, the provider conformance suite, and the scripted provider that never touches the network.
- `src/storage/`: the `Storage` contract, its conformance suite, and the in-memory storage.

[Providers](../../docs/specs/providers.md) and [Chats](../../docs/specs/chats.md) specify the behavior behind each contract, and [Architecture](../../docs/architecture.md#contracts) how the suites work.

## Using it from a host

```tsx
import { App } from "@racter/app";
import "@racter/app/style.css";
```

## Testing an implementation

A new implementation of a contract runs its suite from its own test file, as the IndexedDB storage will once it exists:

```ts
import { describeStorageContract } from "./storage-contract";
import { createIndexedDbStorage } from "./indexeddb-storage";

describeStorageContract("IndexedDB storage", () => createIndexedDbStorage());
```
