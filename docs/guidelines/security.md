---
status: APPROVED
last_updated: 2026-12-03
scope: How code keeps the project's security commitments, for anyone writing or reviewing a change.
---

# Security guidelines

This document says how code handles secrets, untrusted input, and what leaves the process, so the same problem is solved the same way everywhere. Vulnerabilities are reported as [SECURITY.md](../../SECURITY.md) describes, never in a public issue.

Racter has no server. What it protects lives in the user's browser: the user's API keys, which spend the user's money, and their chats, which exist nowhere else. The threats are a script that is not Racter's running in Racter's page, a key sent anywhere but its own provider, and a key or story leaking into something the user shares, such as a bug report or an export. [Architecture](../architecture.md) states the design this rests on, and [Providers](../specs/providers.md#keys) what users are promised about keys; where either disagrees with this document, they win and this one is fixed.

Sections that start with "When the project serves web requests" or that describe a server, such as sessions, authorization, and stored tokens the project issues, do not apply until Racter has a server, which the [roadmap](../roadmap.md#ruled-out) rules out.

## Secrets

When the project stores or issues secrets:

- **Random values** for anything security-relevant come from the runtime's cryptographically secure generator, such as `crypto.getRandomValues` in JavaScript or `secrets` in Python, injected where code needs to be testable. Never a general-purpose generator such as `Math.random` or `random`.
- **High-entropy tokens** the project issues, such as session ids, one-time codes, reset tokens, and API keys, are stored as a digest, never as the value. A leaked database then holds nothing a client can present.
- **Passwords** go through a memory-hard key derivation function where the runtime allows, with the algorithm and parameters stored next to each hash so they can be upgraded on the next login.
- **Recoverable secrets**, ones the project must read back, are encrypted with an authenticated cipher, with a key id stored beside each ciphertext so the key can be rotated. Users' provider keys are the one exception, recorded under [API keys](#api-keys).
- **Comparisons** of a secret or digest against input are constant-time.
- **Showing a secret** happens once, in the response to the action that created it, and that response is never cached.
- **Secrets in the repository** do not exist. Configuration reads them from the environment or a secret store; examples use obvious placeholders.

## Never in logs, errors, or responses

- An error message names the field, never its value.
- An unexpected error reaches the caller as a generic failure. Its detail goes only to the log, which redacts known secret-bearing fields.
- URLs can carry codes and tokens in their query strings. Log the path, not the full URL.
- Page content, form values, and anything a user typed stay out of logs.
- Where a leak would matter, a test proves it: it feeds known secrets through the flow and asserts they never appear in what was logged, returned, or stored.

## Untrusted input

- Every input crossing a trust boundary is validated at that boundary, before any other code sees it, and parsed into a typed value. What does not parse is rejected, not passed along.
- Every input has a size bound, such as a request body, an uploaded file, or a file read from disk, and every string and collection in a schema has a maximum. The read itself enforces the bound: an input of exactly the limit is accepted, and once the read finds more than the limit, it stops and the input is rejected, never truncated and parsed as if it were whole. Reading at most `limit + 1` bytes and rejecting when the extra byte exists is enough. A reader whose chunks have a fixed maximum size can stop at the first chunk that crosses the limit; one that takes chunks of any size a stream hands it must cap each read at the bytes left under `limit + 1`. Checking the size after reading the whole input is too late, because the memory is already used. A size check before the read can reject an input early, but it is not the bound, because another program can grow a file between the check and the read.
- Files a user can edit by hand are untrusted input too. [Files a user can edit](#files-a-user-can-edit) says how they are read and written.
- Do not build URLs, paths, or redirects from values a client controls, such as the `Host` or `X-Forwarded-*` headers. A redirect target comes from an allowlist and is compared exactly.
- Do not build a query, command, or HTML by concatenating input. Use parameters, argument arrays, and escaping by default.

## Files a user can edit

Files a user can edit by hand, such as settings, sessions, and caches, are untrusted input, and every value read from one is checked as if it came from a request. A bad edit never stops the program from starting, and never costs the user what they wrote:

- **A file that does not parse** is set aside, and the program starts with defaults. A file over its size bound counts as one that does not parse: the read stops at the bound as it does for any input, and the file is set aside rather than stopping the program.
- **Setting a file aside** never overwrites it. A file holding what the user wrote, such as settings, is renamed next to the original, under a name no earlier set-aside file has, such as one carrying the time, so the user can find their edits and repair them. Writing defaults over it would destroy those edits on the next save, and reusing one name, such as `settings.json.bak`, would destroy the earlier copy on the next failure. A file the program can rebuild, such as a cache or a session, is deleted instead: keeping it saves nothing the user wrote, and a kept session file leaves a token on disk.
- **A value that fails its check**, in a file that parses, is replaced by its default, and the rest of the file is kept. Setting aside the whole file would never mix edited values with defaults, but it would reset every setting over one bad value, such as a theme an older version does not know. Where one check covers several values, such as a minimum that must not exceed a maximum, all of them return to their defaults together, so no check passes on a mix of the user's values and defaults. Before the program first writes the file back, it sets the original aside as above, so the rejected value is not lost.
- **The user is told** when a file holding what they wrote is set aside or one of its values is replaced, somewhere they will see it, such as the interface or the program's output, not only a log file. The notice names the file, and the field when one value was replaced, and says where the original was kept once it has been set aside. It never shows a value, as [Never in logs, errors, or responses](#never-in-logs-errors-or-responses) requires: a hand-edited file can hold anything.
- **The program writes the file** to a temporary file in the same directory and renames it over the original. A crash or a full disk during the write then leaves the old file whole, instead of a truncated one the next start would set aside. The temporary file shares the directory because only a rename within one file system replaces a file in a single step; across file systems a rename fails, and copying instead is not a single step. The temporary file is created exclusively, under a name no other file has, with the original's permissions, so it never writes through a file that was already there and never makes a private file readable to others.

## Web responses and sessions

When the project serves web requests:

- Every response goes through one place that sets the security headers, including a Content Security Policy. A route never loosens them.
- No inline script, unless it carries a per-response nonce.
- Authenticated pages and every response holding a secret are not cached.
- Session cookies are `HttpOnly`, `Secure`, and `SameSite=Lax` or stricter, and `__Host-` prefixed where possible.
- Every state-changing request uses a non-GET method and is protected against cross-site request forgery.
- Every authorization check runs on the server, declared where the route is defined, before the handler runs.

## Outbound calls and dependencies

- The project calls only services it needs for the feature at hand, or that its operator configured. No telemetry, update checks, or third-party lookups without a recorded decision and, where users are affected, a way to turn them off.
- Every dependency is a trust decision. The rule in [Coding guidelines](code.md#architecture-and-design) on adding dependencies applies with extra force to anything that runs at install time or handles secrets.

## API keys

A user's provider key is a recoverable secret: Racter must send it back to the provider with every request.

- **Stored unencrypted, in IndexedDB, as an exception** to [Recoverable secrets](#secrets). It is scoped to provider keys in the browser. Encrypting it would need a key to encrypt with, and in the browser that key sits in the same origin as the ciphertext: any script able to read IndexedDB can read the key and call the same decrypt function. It would protect against nothing a same-origin script cannot undo, and it would make a guarantee look stronger than it is. A passphrase the user types on every visit would protect a stolen disk image, at the cost of typing it every visit; it is not planned, and a user who needs it can ask through an issue. The protection that counts is keeping foreign script out of the page, below.
- **Sent to its own provider's origin only**, in the header that provider expects, never in a URL. `PROVIDER_ORIGINS` in `packages/app/src/ai/types.ts` is the list.
- **Never in a log, an error, a model list, or an export.** The provider contract suite feeds a known key through every failure and asserts no `ProviderError` contains it (`packages/app/src/ai/provider-contract.ts`). An export of chats, when it exists, leaves keys out.
- **Shown masked** once saved, such as `sk-or-…a3f9`, and never copied back to the clipboard by Racter.
- **Deleted on request**, from Settings, at once and for good.

## Foreign script

A script that runs in Racter's page can read every key, so keeping one out is the main defense.

- The content security policy in `apps/web/src/public/_headers` allows scripts from Racter's own origin only, with no inline script and no `eval`, and network requests to Racter's origin and the provider origins only. `apps/web/src/headers.test.ts` fails when `script-src` loosens or `connect-src` drifts from `PROVIDER_ORIGINS`.
- No third-party script, analytics, font, or widget loads at run time. Fonts and icons are bundled with the build.
- Model output is untrusted input. A reply is rendered as Markdown with raw HTML disabled, never set as HTML, and links in it open with `rel="noopener noreferrer"`.
- A dependency that ships code into the page is a trust decision, as [Outbound calls and dependencies](#outbound-calls-and-dependencies) says, held to it with extra care because it runs next to the keys.

## Reviewing a change

A change that touches any of the above names it in its pull request and adds or updates its tests. The [pull request template](../../.github/pull_request_template.md) carries the check. Ask:

- Does it add a way for untrusted input to reach the code? Is that input validated and bounded at the boundary?
- Does a secret, token, user's data, or full URL now reach a log, error, or response, other than the one that shows a new secret to its creator?
- Does it store a secret, and is it stored as a digest or encrypted as above?
- Does it add a permission, capability, endpoint, or outbound call? Is that named in the pull request and tested?
- Does it read or write a file a user can edit? Does it follow every rule in [Files a user can edit](#files-a-user-can-edit), from checking each value to writing through a temporary file?

- Can the change put a key anywhere but a request to its own provider, including an error, a log, a console message, or an export?
- Does it add a script, a style, a font, or a request from another origin? Does the content security policy still hold, and does `headers.test.ts` pass without being loosened?
- Does it render text from a model or a user as HTML?
