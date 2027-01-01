---
status: IMPLEMENTED
last_updated: 2027-01-01
scope: Index of the project documentation.
---

# Documentation

`docs/` holds durable project knowledge. [Contributing](../CONTRIBUTING.md) contains the contributor workflow, and [agent instructions](../AGENTS.md) contain how agents work here. The [documentation guidelines](guidelines/documentation.md) define how these documents are written, what their status means, and how they change.

Every document in `docs/` is listed here. Adding, moving, or deleting one updates this index in the same change.

## Overview

| Document                        | Contains                                                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Architecture](architecture.md) | What goes where, the boundaries, and the decisions behind providers, storage, embeddings, errors, routing, hosting, accounts and paid use, and the desktop host. |
| [Roadmap](roadmap.md)           | The MVP, what the first stable release adds and what follows it, accounts and paid use, what may come, and what was ruled out.                                   |

## Guidelines

| Document                                     | Contains                                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [Brand](guidelines/brand.md)                 | The name, the voice, and the visual identity, and why each was chosen.                                           |
| [Code](guidelines/code.md)                   | Naming, design, errors, inputs and state, testing practices, and documentation in code.                          |
| [Documentation](guidelines/documentation.md) | Metadata, prompts, status and authority, recording decisions, exceptions, document roles, layout, and the voice. |
| [Stack](guidelines/stack.md)                 | The conventions of the project's languages and the tools that check them.                                        |
| [Security](guidelines/security.md)           | Secrets, API keys, foreign script, untrusted input, and reviewing a change.                                      |

## Guides

| Document                               | Contains                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [Self-hosting](guides/self-hosting.md) | Running your own copy, on your computer, on Cloudflare, or on a server, and keeping its stories safe. |

## Repository references

| Document                  | Contains                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [Workspace](workspace.md) | The root scripts and what each guarantees, the shared tool configurations, the pinned toolchain, installs, and dependency versions. |
| [Tooling](tooling.md)     | Setup, how the scripts are implemented, the compiler and test runner configuration, narrowing a run, and adding a package.          |
| [CI](ci.md)               | The verification jobs, the setup action, action pinning, dependency updates, and branch protection.                                 |

## Specifications

| Document                                    | Contains                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [Tests](specs/tests.md)                     | Test categories, where each lives, and coverage.                                                                            |
| [Stack tests](specs/stack-tests.md)         | The stack's runners, file names, configuration, scripts, and commands.                                                      |
| [Stories](specs/stories.md)                 | Characters, personas, Scenarios, casts, Notes, playing a story, pinned memories, search, storage, backups, and export.      |
| [Ways to tell a story](specs/modalities.md) | Chat, Write, and Play, the message box, choices, the co-writer, finding the past, flashbacks, and taking a story elsewhere. |
| [Branches](specs/branches.md)               | Versions of a reply, branches, changing a past several branches share, and how a story with branches is read.               |
| [Providers](specs/providers.md)             | Supported providers, keys, models, streamed replies, and what each failure tells the user.                                  |
| [Content](specs/content.md)                 | The age gate, the disclaimer, and where responsibility for content lies.                                                    |
| [Simulation](specs/simulation.md)           | Who speaks and who hears it, the reply pipeline, memory, personality, emotions, and grudges.                                |
| [Evaluation](specs/evaluation.md)           | How versions of the reply pipeline are compared: stories, probes, the judge, and reports.                                   |
