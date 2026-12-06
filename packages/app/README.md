# @racter/app

The Racter app itself: the React interface, the domain types, and the contracts it uses to reach the outside world. Hosts such as [`apps/web`](../../apps/web) render it; it never imports from them. Private to this workspace, never published.

## What is in it

- `src/app.tsx`: the root component a host renders. For now, the holding page.
- `src/brand/`: the mark, drawn from the brand files.
- `src/style.css`: the stylesheet a host imports as `@racter/app/style.css`, built on `@codenhub/styles`.

## Using it from a host

```tsx
import { App } from "@racter/app";
import "@racter/app/style.css";
```
