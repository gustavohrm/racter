---
status: APPROVED
last_updated: 2026-12-19
scope: Test categories, where each lives, and coverage expectations.
---

# Tests

This document defines how the project is tested: what kinds of tests exist, where they live, how they run, and what they are expected to cover. The conventions for writing an individual test are in the [coding guidelines](../guidelines/code.md#testing), and the runners, file names, configuration, and commands of the project's stack are in [stack tests](stack-tests.md).

## Principles

- **Test behavior, not implementation.** A test verifies what a caller can observe, not how the code produces it.
- **Fast and deterministic.** A flaky test is a bug. Time, randomness, and the network come from sources a test controls; a test that depends on real timing, the network, or a real window does not belong in the default suite.
- **Error paths count.** Failure cases are tested as carefully as the happy path, and inputs and edge cases early.
- **No permanent absence checks.** A test asserting only that a removed name, class, or token is gone, such as an assertion that some output does not contain `old-name`, verifies nothing about current behavior: it is indistinguishable from asserting the absence of a string that never existed. Such a check earns its place only while a rename or removal is in flight, as a guard against a forgotten reference; delete it once the change is verified, in the same pull request. A durable rule, such as "no compatibility aliases", is a lint rule or repository check, not a permanent unit test.

## Categories

| Category    | Where                                      | Runs                                     | Covers                                                                       |
| ----------- | ------------------------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------- |
| Unit        | Next to the code it tests                  | With the default suite                   | One module, its boundaries replaced by fakes.                                |
| Integration | In the package or app it belongs to        | With the default suite                   | Several modules together, or a real boundary such as a database or a server. |
| Browser     | In the package or app, apart from its code | Apart from the default suite, on its own | Full user journeys, rendering, and visual regression in real browsers.       |

The default suite is what the gate's test step runs. Add a category only when the project has tests for it: an empty suite, or a script that passes without running anything, misleads more than a missing one.

Manual usage scenarios, such as a playground used during development, are outside these categories.

### Unit tests

- A test file is named after the file it covers, as [stack tests](stack-tests.md#runners-and-file-names) gives.
- What to mock, and what to test against real temporary state instead, is owned by the [coding guidelines](../guidelines/code.md#testing).
- Do not import test utilities across distant packages, except from a package or subpath that exists to share them.
- The app's tests run in jsdom, so a component is tested through what a user sees and does, with Testing Library. A shared setup file runs before each test: it removes what the last test rendered, empties `localStorage` and `sessionStorage`, and resets the address, so no test reads what another left. A test that needs Node, not a DOM, says so in its first line with `@vitest-environment node`.
- jsdom applies no stylesheet, so a colour class that names a token the stylesheet does not define renders nothing and passes every other test. `classes.test.ts` compiles the app's stylesheet and fails when a colour utility class used in a component has no rule.
- A test that needs the real embedding model uses the files in the model cache, as [Tooling](../tooling.md#the-embedding-model) describes, and skips when they are absent, so `pnpm verify` needs no download. It never downloads them. Every other test uses the fake embedder, which the contract suite holds to the same rules.

### Integration tests

- Integration tests live inside the package or app they belong to. Do not add a repository-root `tests/` directory by default.
- When a journey or orchestration genuinely spans packages, a dedicated workspace package for those tests is allowed, rather than placing them in one of the packages they cross.

### Browser tests

- Browser suites are configured and run apart from the default suite, so the loop everyone runs constantly stays fast and needs no browser installed.
- A suite SHOULD cover every engine its users run, because catching what one engine does differently is what the suite is for.
- The storage conformance suite runs on real IndexedDB in Chromium, Firefox, and WebKit, through `pnpm test:browser`, where each test gets a database of its own. The embeddings suite runs the Web Worker embedder with the real model in the same way, and skips without the model cache.
- One end-to-end smoke test, `pnpm test:e2e` in `apps/web`, walks the shortest real journey: accepting the age gate, saving a key, creating a persona and a character, playing a reply, and changing the story's model, on the built app in Chromium at desktop width. OpenRouter is stubbed, so it makes no paid request and needs no key. It does not cover other engines or a phone layout.
- In CI, a failed browser test is retried once and a pass on the retry is reported as flaky, not as passed; locally it is not retried. [Stack tests](stack-tests.md#browser-suites) gives the setting and the evidence behind it.
- Add visual regression tests once a component has an agreed visual design, not for placeholder interfaces.

## Coverage

The coverage script writes a report, as [stack tests](stack-tests.md#coverage) describes. The suggested target is **80%**. It guides development and review; it is not a gate and never fails a build, because a coverage threshold that blocks merges gets satisfied with tests that execute lines without asserting anything.

## Not covered by automated tests

Behavior that no automated test reaches is listed here with how it is verified instead, usually by hand, and why a suite was not added. A gap that is written down can be judged; a gap nobody recorded is found by a user.

- **Real provider APIs.** No test calls a provider, and neither does `pnpm verify` or CI: the network costs money and needs a key, and a provider's answer changes under the test. Adapters are tested against stubbed responses through the provider contract suite, and checked by hand against each provider with a real key before the release that adds or changes one.
- **How well characters play.** Whether a character remembers, stays in character, and changes mood believably is judged by the [evaluation](simulation.md#evaluation), which runs by hand with a key, since it calls real models and costs money.
- **Real IndexedDB, outside the gate.** The storage contract's suite runs against the store's memory driver in `pnpm test`, and against its IndexedDB driver in the browser suite, which `pnpm verify` does not run. CI runs it as a job of its own, as [CI](../ci.md) records, so a change that breaks only one engine is caught before merge and not before the local gate.
- **The deployed headers.** `headers.test.ts` checks the `_headers` file, not what Cloudflare serves. After a deploy, the response headers of `racter.coden.dev` are checked by hand.

## Conformance suites

A contract the app defines ships with a suite that every implementation of it runs, as [Architecture](../architecture.md#contracts) records. Each contract has one, next to its types:

| Contract   | Run against                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| Storage    | The store's memory driver in `pnpm test`, and its IndexedDB driver in each browser.                             |
| Provider   | The scripted provider, and OpenRouter's adapter against stubbed responses.                                      |
| Embeddings | The fake embedder, and the real model in Node and, in a Web Worker, in each browser, when the cache is present. |

A suite file exports a `describe…Contract` function and holds no tests of its own; the implementation's test file calls it, so the suite's tests are reported under that implementation.
