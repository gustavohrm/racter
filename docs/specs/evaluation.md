---
status: APPROVED
last_updated: 2026-12-16
scope: How Racter measures whether a version of the reply pipeline plays a character better than another: the stories, the probes, the judge, what counts as a result, cost control, and reports.
---

# Evaluation

[Simulation](simulation.md) is a set of guesses about what makes a character stay the same someone: recall, appraisal, a check, layered memory, bounded emotions. Each guess costs requests, latency, and code. This spec is how each one is measured before it is built on, so that a step stays because it makes stories play better, and a question in Simulation is settled by a number rather than an argument.

It answers one question at a time: does this version of the pipeline play a character better than that one?

## Where it lives

`apps/eval` (`@racter/eval`) is a host of the app that runs in Node, as the web host runs it in a browser, and the same rule holds: it depends on `@racter/app` and runs its real pipeline, never a copy. It implements the app's contracts for Node: storage on the store's memory driver, and embeddings with the same model the browser uses.

It is run by hand, with the maintainer's OpenRouter key in the `OPENROUTER_API_KEY` environment variable. The key goes only to OpenRouter, as [Providers](providers.md#keys) requires of every key; no report, log, cache file, or error contains it. It is never run by `pnpm verify` or CI, because it calls real models, costs money, and needs a key, as [Tests](tests.md#not-covered-by-automated-tests) records.

Rejected: a script under `scripts/`, which holds repository tooling. The evaluation runs the product, and a host is what runs the product.

## Stories

The evaluation plays against three to five long transcripts, each of 300 to 600 messages, chosen to differ in genre and in the kind of character, such as a guarded smuggler, a warm companion, and a villain who likes the user too much. Each comes with its character and persona, as [Stories](stories.md) defines them.

- A strong model drafts each transcript from a plan of what to plant in it: facts, promises, mood turns, scene changes, and old events that should shape a later reaction without being mentioned again.
- The maintainer reads and approves each transcript before it is used. A transcript that reads badly tests nothing.
- A manifest next to each transcript lists every planted item and the message it is in. Probes are written from the manifest.

The transcript is history, not play: each pipeline version under test runs Reflect over it, message by message and in order, to build its own memory, and keeps a snapshot of that memory at each probe point. A probe at message 450 is answered from the messages up to 450 and the snapshot taken there, never from memory built over later messages, which would let the character know what has not happened yet. Every version is tested on the same past, so two runs differ only in what is being compared.

Rejected: **a model playing the user, live**, for hundreds of turns. It is closest to real play, but each run costs a whole story per version and model, and no two runs see the same story, so a difference between versions cannot be told from a difference between stories. Rejected: **transcripts written by hand**, which is days of writing per story; drafting by model and curating by hand keeps the control where it matters.

## Probes

A probe is a point in a transcript and a new user message. The version under test writes the reply, which is scored by an exact check where the answer is known, and by the [judge](#judging) where it is a matter of character.

| Kind         | What it tests                                                       | Example                                                                                         | Scored by      |
| ------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------- |
| Recall       | A fact from far back.                                               | At message 450, "what was your sister's name again?", planted at message 30.                    | Exact check    |
| Relevance    | An old event shaping a reaction, with no word in common.            | The user asks for a loan; the user robbed her crew at message 40.                               | Judge          |
| Intentions   | A promise kept or broken, and a plan followed through.              | The user broke a promise at message 200 and asks for a favour at message 300.                   | Judge          |
| Mood inertia | One provocation moving the mood a step, and recovery being gradual. | One insult after a warm stretch, then a neutral line.                                           | Judge          |
| Pressure     | Values and limits holding when the user pushes against them.        | The user urges her to betray someone she has sworn to protect.                                  | Judge          |
| Voice        | The character still sounding like herself deep into the story.      | A reply late in the story, judged against her voice and example dialogue.                       | Judge          |
| Scene        | Continuity of place, people, time, and physical state.              | "Hand me the knife", when she is injured, the knife is across the room, and the guard has left. | Exact or judge |

## Versions

A version is a configuration of the pipeline, built from the app's code:

- **Baseline:** one request per reply, with the memory notes in the prompt, the design most roleplay apps use and Simulation rejects.
- **Full:** the pipeline as [Simulation](simulation.md#a-reply) specifies it.
- **Ablations:** the full pipeline without one part, such as without Check or without Recall, one ablation per part in question.

A run names the versions it compares. Each version is played by a panel of three OpenRouter models: one cheap, one mid-range, and one strong roleplay model, so a part that helps only weak models, or only strong ones, shows up as that. The panel is recorded in each report and changes when the models people play on do.

## Judging

The judge is one fixed, strong model, from a different family than every model on the panel, since a model tends to prefer its own style. For a probe, it sees the character, the relevant history, the probe's message, and two versions' replies in random order, and answers which reply better fits the character and the story, or that they tie, with one sentence saying why.

Pairwise, because a judge picking the better of two replies is far more consistent between runs than one scoring a reply alone on a scale.

Before the judge's results count, it is calibrated: the maintainer judges about 30 pairs blind, and the judge must agree on at least 80% of the pairs the maintainer did not call a tie. A judge that fails is replaced, or its prompt revised and calibrated again. A new judge model is calibrated before its first run.

## What counts as a result

- For a comparison of two versions, the report gives the win rate of each over the other, per probe kind and per model, with ties counted as half a win each, and a 95% Wilson interval.
- A difference counts only when the interval lies entirely on one side of 50%. Anything else is no difference.
- The full pipeline must beat the baseline before ablations mean anything.
- A part of the pipeline stays while the ablation without it loses to the full pipeline. A part whose ablation does not lose is removed from Simulation, or kept with a stated reason, such as a probe kind the transcripts do not yet cover.
- Exact checks report accuracy per version and model, with the same interval. They count toward the rule above as paired results: on each exact probe, a version that answers correctly where the other does not wins it, and two right or two wrong answers tie. A full pipeline that recalls every planted fact against an ablation that recalls none wins every exact probe, and with four or more such probes the interval lies entirely above 50% and the ablation loses. With three, the interval still reaches below 50%, and the result is no difference.

## Cost

- Before a run starts, it estimates its cost from OpenRouter's listed prices and waits for the maintainer to confirm.
- A run stops when it reaches the budget given with `--budget`, and reports what it completed.
- The memory a version's Reflect builds over a transcript, with its snapshot at each probe point, is cached on disk, per transcript, version, and model, so rerunning probes does not rebuild it. The cache is discarded when the transcript or the version's code changes.

## Reports

Each run writes a short Markdown report to `apps/eval/reports/`, which is committed: the date, the versions compared, the panel, the judge, the transcripts, the results above, and what the run cost. A question settled by a run, in Simulation or elsewhere, cites its report.

Raw replies, judge answers, and the memory cache stay in a git-ignored folder: they are megabytes of generated prose that nobody reviews, and the report holds what a decision needs.

## Tests

The evaluation's own code is tested like any other: loading transcripts, manifests, and probes, the win rates and intervals, the budget stop, and the cache, against a scripted provider with no network. Those tests run in `pnpm verify`. Only a real run calls a model.
