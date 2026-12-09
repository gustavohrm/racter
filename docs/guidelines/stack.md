---
status: APPROVED
last_updated: 2026-12-09
scope: TypeScript, JavaScript, and Node.js conventions, on top of the coding guidelines.
---

# TypeScript guidelines

The [coding guidelines](code.md) hold for every language in the project. This document adds what is particular to TypeScript, JavaScript, and Node.js, and the tools that check them.

## Naming

- Files and folders: kebab-case (`user-service.ts`, `api-routes/`).
- Variables and functions: camelCase (`getUserById`, `isValid`).
- Classes and types: PascalCase (`UserService`, `ApiResponse`).
- Constants: UPPER_SNAKE_CASE (`MAX_RETRY_ATTEMPTS`).

## TypeScript

- Use strict TypeScript; `tsconfig.base.json` sets the flags.
- Prefer `const` to `let`; never use `var`.
- Prefer `unknown` to `any`. Validate `unknown` at the boundary before use.
- Prefer interfaces for object shapes and type aliases for unions and intersections.
- Use type-only imports when importing only types.
- Prefer string-literal unions or `as const` objects to `enum`. `enum` is not erasable syntax: Node.js type stripping rejects it, so code that `tsc` and Vitest accept can fail when Node.js loads it. Tests of `enum` support are the exception. Rejected: allowing `enum` with its members named in UPPER_SNAKE_CASE, for that reason ([codenhub/codenhub@e3ae18df](https://github.com/codenhub/codenhub/commit/e3ae18df)).
- Keep casts narrow and close to the boundary that justifies them.
- Do not export types or values that are not part of the package or module API.
- A function with three or more parameters takes a typed options object instead, under the exceptions the [coding guidelines](code.md#code) give.

## Modules and imports

- Group related files in a folder with an `index.ts` entrypoint.
- Prefer named exports, except where a tool or framework requires a default export, such as config files or framework routes.
- Use barrel files only as package or folder entrypoints.
- Do not deep-import another package's internals unless the subpath is part of its `exports`.

## Async and logging

- Use `async`/`await` for asynchronous code.
- Run independent async work in parallel with `Promise.all()`. Sequential awaits in a loop need a reason, given in the comment on the lint suppression they require.
- `console` is for examples, CLIs, debugging utilities, entrypoints reporting startup failures, and deliberate diagnostics. Casual logging is not a substitute for error handling.

## TSDoc

The API documentation the [coding guidelines](code.md#documentation-in-code) require is TSDoc in source. Every symbol exported from a published package's entrypoint, through `package.json` `exports`, is that package's API: functions, classes and their public members, interfaces, type aliases, constants, and configuration objects. Its TSDoc:

- Opens with a one-sentence summary of what the symbol does for the caller, in the present tense. Longer explanation goes in `@remarks`.
- Documents every parameter and type parameter with `@param` and `@typeParam`, giving intent and any constraint, unit, or accepted range rather than the type. A `@param` MAY be left out only when the name already fixes the meaning exactly.
- Documents the returned value with `@returns`, including the states a caller must handle, such as an empty collection, `null`, or a failed result. Leave it out for `void`.
- Gives one `@throws` per error type, with the condition that triggers it. A symbol that reports failure by return value instead says so where a reader would expect a throw.
- Gives `@defaultValue` to an optional parameter or property whose default a caller cannot infer.
- Carries `@deprecated` with the replacement and, when known, the version that removes it.
- Documents each public member of a class or interface with its own TSDoc. A bare member is an incomplete API.
- Prefers `{@link OtherSymbol}` to repeating another symbol's contract.

`@example` blocks are encouraged for any non-obvious usage; each MUST be realistic and compile against the current API.

An export needed only to compose entrypoints SHOULD stay out of public entrypoints. When one cannot, mark it `@internal`.

oxlint checks the structure of the tags.

`packages/app` is private and has no published API, so these rules apply to what other modules in the workspace import, chiefly the contracts in `src/<area>/types.ts` once they exist, whose TSDoc states the rules every implementation follows. No check fails on an undocumented export; review does.

## Formatting, linting, and type checking

- oxfmt formats code and JSON, and Prettier formats Markdown. While working, `pnpm format:check`, `pnpm lint:check`, and `pnpm typecheck` run the gate's parts on their own; [Workspace](../workspace.md#root-scripts) lists them.

## React

- Function components and hooks only, written in `.tsx`, one exported component per file, named in PascalCase in a kebab-case file such as `chat-list.tsx`.
- Components receive what they do with the outside world, such as the provider or storage contract, through props or context, never by importing an implementation. Tests then pass a scripted provider or storage on the store's memory driver.
- State lives in the lowest component that needs it. A store library arrives with the first state that several distant components share, not before.
- An effect that starts a request aborts it on cleanup, through the request's `AbortSignal`.

## Styling

- Tailwind CSS v4 through `@codenhub/styles/tw`, imported once in `packages/app/src/style.css`, as [Architecture](../architecture.md#shared-presentation) records.
- Use a `@codenhub/styles` component class, such as `.btn` or `.card`, where one fits, and Tailwind utilities for layout and spacing. A one-off color or size goes into a theme token instead of an arbitrary value.
