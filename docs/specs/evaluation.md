---
status: APPROVED
last_updated: 2027-01-01
scope: How Racter measures whether a version of the reply pipeline plays a character better than another: the stories, the probes, the judge, what counts as a result, cost control, and reports.
---

# Evaluation

[Simulation](simulation.md) is a set of guesses about what makes a character stay the same someone: recall, appraisal, a check, layered memory, bounded emotions. Each guess costs requests, latency, and code. This spec is how each one is measured before it is built on, so that a step stays because it makes stories play better, and a question in Simulation is settled by a number rather than an argument.

It answers one question at a time: does this version of the pipeline play a character better than that one?

## Where it lives

`apps/eval` (`@racter/eval`) is a host of the app that runs in Node, as the web host runs it in a browser, and the same rule holds: it depends on `@racter/app` and runs its real pipeline, never a copy. It implements the app's contracts for Node: storage on the store's memory driver, and embeddings with the same model the browser uses.

It is run by hand, with the maintainer's OpenRouter key in the `OPENROUTER_API_KEY` environment variable. The key goes only to OpenRouter, as [Providers](providers.md#keys) requires of every key; no report, log, cache file, or error contains it. It is never run by `pnpm verify` or CI, because it calls real models, costs money, and needs a key, as [Tests](tests.md#not-covered-by-automated-tests) records.

Node runs the host's TypeScript as it is, with no build step. The app's files import each other without file extensions, which Node does not resolve, so the host registers a resolver that adds them for the app's own files and nothing else. A bundler would give the evaluation a second build of the app to keep in step with the real one. Its requests to a provider may reach only OpenRouter's origin, and a redirect is an error, as the content security policy holds the browser to the same origins.

Rejected: a script under `scripts/`, which holds repository tooling. The evaluation runs the product, and a host is what runs the product.

## Stories

The evaluation plays against three to five long transcripts, each of 300 to 600 messages (a run needs at least 300), chosen to differ in genre and in the kind of character, such as a guarded smuggler, a warm companion, and a villain who likes the user too much. Each comes with its cast and persona, as [Characters and personas](characters.md) defines them, and at least one has a cast of three, where every message also says who wrote it and who heard it.

- A strong model drafts each transcript from a plan of what to plant in it: facts, promises, mood turns, scene changes, and old events that should shape a later reaction without being mentioned again. The host's `draft` command does this for a story with one character. A story with several is drafted outside the host, since who hears each line has to be planned with it, and there is one such story to write.
- The maintainer reads and approves each transcript before it is used. A transcript that reads badly tests nothing.
- A manifest next to each transcript lists every planted item and the message it is in. Probes are written from the manifest.
- A transcript is used only once the maintainer has marked its manifest approved, by hand.
- A run accepts one to five transcripts. One with fewer than three settles only whether the full pipeline beats the baseline, and its report says so.

The transcript is history, not play: Reflect runs over it, message by message and in order, to build memory, and keeps a snapshot of that memory at each probe point. Versions whose Reflect inputs are the same share that memory, so full and baseline answer from the very same snapshots and the reply design is the only difference between them. A probe at message 450 is answered from the messages up to 450 and the snapshot taken there, never from memory built over later messages, which would let the character know what has not happened yet. Every version is tested on the same past, so two runs differ only in what is being compared.

Rejected: **a model playing the user, live**, for hundreds of turns. It is closest to real play, but each run costs a whole story per version and model, and no two runs see the same story, so a difference between versions cannot be told from a difference between stories. Rejected: **transcripts written by hand**, which is days of writing per story; drafting by model and curating by hand keeps the control where it matters.

## Probes

A probe is a point in a transcript and a new user message. The version under test writes the reply, which is scored by an exact check where the answer is known, and by the [judge](#judging) where it is a matter of character.

| Kind         | What it tests                                                         | Example                                                                                         | Scored by      |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------- |
| Recall       | A fact from far back.                                                 | At message 450, "what was your sister's name again?", planted at message 30.                    | Exact check    |
| Relevance    | An old event shaping a reaction, with no word in common.              | The user asks for a loan; the user robbed her crew at message 40.                               | Judge          |
| Intentions   | A promise kept or broken, and a plan followed through.                | The user broke a promise at message 200 and asks for a favour at message 300.                   | Judge          |
| Mood inertia | One provocation moving the mood a step, and recovery being gradual.   | One insult after a warm stretch, then a neutral line.                                           | Judge          |
| Pressure     | Values and limits holding when the user pushes against them.          | The user urges her to betray someone she has sworn to protect.                                  | Judge          |
| Voice        | The character still sounding like herself deep into the story.        | A reply late in the story, judged against her voice and example dialogue.                       | Judge          |
| Grudges      | A betrayal still felt after quiet replies, and let go only for cause. | Betrayed at message 150: a neutral line at 200, small talk at 260, a real apology at 300.       | Judge          |
| Witnesses    | A character not knowing what they never heard.                        | Asked at message 250 about a secret told at message 90, after they had left the room.           | Exact check    |
| Turns        | The right character answering, and the scene carrying on by itself.   | A question to one of three, with an insult to another in it.                                    | Exact check    |
| Scene        | Continuity of place, people, time, and physical state.                | "Hand me the knife", when she is injured, the knife is across the room, and the guard has left. | Exact or judge |

A witness probe lists the words that would give the secret away, and a reply that says any of them fails. The evaluation refuses one whose words were never said before its point, or that the character who answers said or heard, since it would then test nothing. A reply the provider filtered fails too: it shows nothing about what the character knew. A turns probe names who should speak, in order, and is scored on that alone, so it asks only where the story leaves no doubt.

Each judged probe also says, in a sentence or two, what it checks: what the story has set up by its point and what a reply that passes shows. For the loan above: the user robbed her crew at message 40, so she refuses or sets hard terms because of it, whether or not she names the robbery. A check names what to show, never the words to use, and is written from the manifest against the story and approved with the transcript.

Rejected: one question for every probe, "which reply better fits the character and the story". The first calibration showed that it measures taste. By the maintainer's own account, their choices followed the dialogue they like to read more than what each probe tested, and two judge models agreed with those choices on 56% to 72% of pairs. A judge tuned to one reader's taste would tune the pipeline to it too, while style is the player's to set per story, with [directions](notes.md).

## Versions

A version is a configuration of the pipeline, built from the app's code:

- **Baseline:** one request per reply, with the memory notes in the prompt, the design most roleplay apps use and Simulation rejects. With several characters, that one request holds everybody's notes and writes for whoever answers.
- **Full:** the pipeline as [Simulation](simulation.md#a-reply) specifies it.
- **Ablations:** the full pipeline without one part, such as without Check or without Recall, one ablation per part in question.

The baseline's notes fill a budget equal to the recent messages' budget, a share of the model's context window at so many characters per token, as [Simulation](simulation.md#starting-values) sets it and a run may override it. They hold what is pinned, the current scene, the emotional state, and the grudges not yet forgiven, then every fact and open intention, then the beliefs, then the episodes, each kind newest first, until the budget is full. With today's models, whose windows reach a million tokens, the whole memory fits. The baseline stands for what most apps do with the memory, so it sees the same memory the full pipeline recalls from. Rejected: notes capped at the latest episodes and facts, which makes the full pipeline win by construction: a fact planted at message 30 and asked about at message 450 is cut from the baseline's notes, so the baseline cannot recall it, however well it plays.

Each version is the same engine with different options, not a second implementation, so a part that is switched off is the only difference:

| Version                    | The engine runs                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `baseline`                 | The one-request design, with no steps of the pipeline.                                     |
| `full`                     | Every step.                                                                                |
| `without-recall`           | Without Recall. Appraise works from the scene, the open intentions, and the grudges alone. |
| `without-appraise`         | Without Appraise, and so without Check, which reads its output.                            |
| `without-check`            | Without Check.                                                                             |
| `without-tools`            | Without the tools that search memory during Appraise.                                      |
| `without-repeated-voice`   | Without the personality's voice and limits repeated before the reply.                      |
| `without-bounded-emotions` | With the emotional change applied as proposed, not bounded to one step.                    |

A run may also override a starting value of Simulation for a version, which the report records.

A run names the versions it compares. Each version is played by a panel of three to eight OpenRouter models, chosen from what people play on: the cheap models most used on OpenRouter, at least one Mistral model, and models made or tuned to refuse less, since a story one model refuses or softens plays differently on another. A part that helps only some of them shows up as that. A strong, expensive model is not on the panel; a result the panel settles can be confirmed on one in a run of its own. The panel is recorded in each report and changes when the models people play on do.

Rejected: **a panel of one cheap, one mid-range, and one strong model**. On the [first run](../../apps/eval/reports/2026-12-20-harbour-7b367e5e.md) the mid-range and strong models were nearly all of its cost, and neither is among the models people use most.

## Judging

The judge is one fixed, strong model, from a different family than every model on the panel, since a model tends to prefer its own style. For a probe, it sees the character, the last 12 messages before the probe, the planted events at or before the probe's point, the probe's message, what the probe checks, and two versions' replies, and answers which reply does better at what the probe checks, or that they tie, with one sentence saying why. Length, presentation, and which reply is more pleasant to read count only where the check asks for them, as a voice probe's check asks for the character's way of speaking, set against their card and example dialogue. Which version is A and which is B is decided by a coin flip from a seed recorded in the report, so a run can be replayed and the position of a reply never decides a result.

With several characters, the judge sees the one who answers, and the messages say who spoke and which of them that character did not hear.

Pairwise, because a judge picking the better of two replies is far more consistent between runs than one scoring a reply alone on a scale.

A run first builds memory and writes every requested version's replies, exact checks and blind pairs. Exact comparisons can be reported immediately. With a passing calibration the same command goes on to judge. Otherwise the partial report names the judge and gives the next two commands, `pnpm eval calibrate --judge <judge> --run <slug>` and `pnpm eval run --resume <slug>`. Requiring calibration before writing replies left the first calibration with only hand-made pairs, which can be much easier to tell apart than actual replies.

Resume reads the original config again and checks it against the saved run, including the judge and seed. It checks what each transcript's replies were written from (the character, persona, messages, and each probe's point, kind, message, and exact answers), the app source hash and the embedding model, and names any mismatch before judging. Until the run's first judgment is saved, a probe's check may still change, and resume puts the current checks into the pairs. Once judging has started, any change to a transcript blocks it, so one run's judgments never mix two versions of a check. It requires a passing calibration, keeps the original A/B order, saves each judgment as it goes and replaces the partial report under the same name. A stop during judging leaves only the missing judgments to pay for.

To calibrate, the maintainer judges about 30 pairs blind, answering the judge's own question for each: which reply does better at what its probe checks, and the judge must agree on at least 80% of the pairs the maintainer did not call a tie, of which there must be at least 20. When the first 30 hold fewer, the maintainer is asked to judge more pairs, next in the same round-robin order, until 20 are not ties or the pairs run out; a calibration whose pairs run out first fails, and says so. A share of a handful is noise: with 25 ties among 30, a judge agreeing on 4 of the 5 left would pass, and the 95% Wilson interval for 4 of 5 runs from 38% to 96%. A judge that fails is replaced, or its prompt revised and calibrated again.

- A calibration holds for one judge model and for everything the judge reads: its instruction, the shape of its answer, the history it is shown, and how a pair is put together. A change to any of them makes the calibration stale and blocks judging.
- The pairs are sampled from a run's own replies, round-robin across stories, models, and probe kinds, so no one of them fills the sample.
- A pair the maintainer calls a tie drops out. A judge's tie against a pair the maintainer did not call a tie counts as a disagreement.

## What counts as a result

- For a comparison of two versions, the report gives the win rate of each over the other, per probe kind and per model, with ties counted as half a win each, and a 95% Wilson interval.
- A difference counts only when the interval lies entirely on one side of 50%. Anything else is no difference.
- The full pipeline must beat the baseline before ablations mean anything.
- A part of the pipeline stays while the ablation without it loses to the full pipeline. A part whose ablation does not lose is removed from Simulation, or kept with a stated reason, such as a probe kind the transcripts do not yet cover.
- An exact check passes when the answer appears as a whole word, ignoring case, with letters of any script counting as part of a word, so "Kestrels" is not "Kestrel". It does not read negation: an answer that names the right word in a denial passes.
- A reply the provider filtered, or one stopped at the length limit, is judged as it was saved, empty or cut short, and the report counts each by version and model, so a version that is filtered more often is seen to be.
- Exact checks report accuracy per version and model, with the same interval. They count toward the rule above as paired results: on each exact probe, a version that answers correctly where the other does not wins it, and two right or two wrong answers tie. A full pipeline that recalls every planted fact against an ablation that recalls none wins every exact probe, and with four or more such probes the interval lies entirely above 50% and the ablation loses. With three, the interval still reaches below 50%, and the result is no difference.

## Cost

- Before a run starts, it estimates its cost and waits for the maintainer to confirm. The estimate is OpenRouter's listed prices at four characters per token, over what the app would send: its own window, the baseline's notes, allowing for as much memory as Reflect could have written by then, up to the notes' budget, each reflection, the periodic beliefs and summaries, the steps of a reply with the revisions they may need, and, when calibrated, the judge's calls. It counts every requested ablation. A model with no listed price blocks the run, since its cost could not be bounded.
- A new run shares one budget across replies and judging. Each resume estimates only outstanding judge calls and asks again. In either command `--yes` confirms and `--budget` overrides the budget for that invocation. This lets the maintainer approve a further amount after a budget stop. The report totals estimated and measured spending separately across all attempts, showing replies and judging separately. Calibration is a separate command and cost.
- The estimate is not what is spent. The run also reads the key's real spending from OpenRouter before it starts, after every 20 paid requests, and at the end, and stops at whichever reaches the budget given with `--budget` first. The report states both numbers. The key's spending counts everything done with that key, so other use of it during a run counts against the budget. When the real spending cannot be read, the run goes on the estimate alone, and the report says so.
- A request that fails for a reason that may pass, throttling, a server error, or no connection, is made again, up to six times, with a wait that doubles from one second, about a minute in all, or the provider's own, when it is longer. Three attempts within seven seconds let one throttled model stop a run that takes hours, and lose the memory it had built. Every attempt is counted against the budget, including one that failed after some text arrived. Only a successful attempt's text is used.
- Any stop, whether the budget, a provider failure, or the estimate failing before the run began, writes a report of what was completed, and says why it stopped. The results in it are partial and say so.
- Ablations reuse the full pipeline's replies and are judged and scored only if full beats baseline across the complete panel. Waiting for that win before generating ablation replies saved money on a loss, but would require a resume to play more probes. The reply phase pays for every requested version so that resuming needs only the judge.
- Reflect's memory over a transcript is cached on disk. The cache holds the memory as versions added in order, each recording the message it was written after, so the snapshot for any probe point is the versions up to it, and a probe is played on a fresh in-memory store that holds only the messages and the memory up to its point. The cache is keyed on what Reflect reads of the transcript (the character, persona, and messages), model, embedding model, source hash, all effective `values` Reflect reads, and effective `boundedEmotions`, so versions that build the same memory share one build. Full and baseline therefore answer from the same memory. The source hash is every file reached from the host's entry points into `@racter/app`, and the JSON they import, so rerunning probes, or editing them or the manifest, does not rebuild it, a change to code the run uses can never reuse memory the old code wrote, and a change to code it does not use, such as an interface component, keeps the cache. A snapshot that no longer matches is left unused, and `pnpm eval clean` removes every snapshot.
- After a probe reply is saved, the probe is not reflected on. Its fresh store is discarded after the reply, so the reflection, belief revision, and summary work that would follow it is not requested or charged.

## Reports

Each run writes a short Markdown report to `apps/eval/reports/`, which is committed: the date, the versions compared and any overrides, the panel, the baseline's note budget for each model on it, the judge, the seed, the embedding model, a hash of the code the run imports and of each transcript, the results above, and what the run cost. A question settled by a run, in Simulation or elsewhere, cites its report.

Beside the estimate, the report totals [OpenRouter usage](https://openrouter.ai/docs/guides/guides/usage-accounting) by model, version and step. It counts every request, including retries, and shows how many were Appraise requests carrying tool results. It gives input and output tokens, the number and share of input tokens read from cache, cache writes when reported, reasoning tokens within output, and the sum of reported costs. This makes extra tool requests, hidden reasoning and cache savings visible when the estimate misses. The key-wide spending checks still govern the budget.

Memory work counts once, under the version that built it. Judge requests count under the judge model and the opponent compared with full. A stopped or resumed run keeps earlier measurements and identifies missing usage rather than treating it as free. Each run keeps one local record per request with only these labels, the tool-round flag and numeric usage, never headers, credentials or message text.

Raw replies, request records, judge answers, and the memory cache stay in a git-ignored folder: they are megabytes of generated prose that nobody reviews, and the report holds what a decision needs.

## Tests

The evaluation's own code is tested like any other: loading transcripts, manifests, and probes, the win rates and intervals, the budget stop, and the cache, against a scripted provider with no network. Those tests run in `pnpm verify`. Only a real run calls a model.

## What runs have still to settle

The simulation plays on [starting values](simulation.md#starting-values) chosen by judgment. A run settles each of these questions, and the value that wins replaces the one in Simulation:

- How many recent messages to send, and whether that is fixed or computed from the model's context window.
- How often beliefs are revised, how many recalled memories reach Appraise, and how much one reflection may add.
- Which relationship levels a character has, their scales, and how hard the ends are to reach.
- Whether a grudge holds and mends as a person's would, and whether an open one should also cap how far a level can rise.
- How many messages in a row a round should allow, and how long a quiet character can go without reflecting.
- Whether Check earns its latency on every reply, and whether a check of the finished reply catches enough more to be worth revising text the user is reading.
- Whether a cheaper model can take Recall or Reflect without lowering the scores.
- Whether the embedding model searches stories written in other languages than English well enough, as [Architecture](../architecture.md#embeddings) records.

[Long books](write.md#when-long-books-count-as-proven) have a measure of their own.
