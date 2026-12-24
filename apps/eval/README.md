# Racter evaluation

Compare the app's real reply pipelines on the same stories. Run commands from the repository root with the workspace's pinned Node and pnpm. Use `pnpm test apps/eval` for offline tests. Each command accepts `--help`.

A real evaluation needs the embedding files from the web build in `.cache/models` and an OpenRouter key in the process environment as `OPENROUTER_API_KEY`. Never put the key in a file or command argument. The host only allows requests to the OpenRouter origin and refuses redirects. Use fictional stories suitable for sharing with the selected models.

```sh
pnpm eval draft --plan apps/eval/plans/harbour.json --model vendor/strong
pnpm eval run --config run.json --budget 25
pnpm eval calibrate --judge judge-vendor/model --run SLUG
pnpm eval run --resume SLUG
```

Replace the example model IDs with listed OpenRouter IDs. Review and approve the draft before running. **Draft and calibrate make paid calls when invoked.** Run and resume show a USD estimate and wait for `y` before generating anything. Pass `--yes` to skip confirmation. Paths supplied on the command line are relative to the current directory. The host reads UTF-8 JSON, up to 128 MiB per file.

## Draft and review

[The harbour plan](plans/harbour.json) is a complete example. Give each plan a unique `name` of up to 80 lowercase letters, digits or hyphens, starting with a letter or digit. Supply a `genre`, a `length` of 300 to 600 messages, the app's `character` and `persona` records, and `items` in the manifest format below. The model writes 20 messages at a time, carrying a running summary and six recent messages into the next request. Each finished part is saved in `.out/drafts/<name>.json`. When a part fails, the error names its messages and why the answer did not fit, and running the same command continues from that part, with the same model or another. Saved parts belong to the plan that wrote them: after changing the plan, give it a new name or delete that file. The transcript directory is written only when every part is done, and a draft never replaces an existing directory. The command writes stories with one character. Write a story with several in the format under [Several characters](#several-characters), as [lamp](transcripts/lamp/cast.json) is.

Review the five files in `apps/eval/transcripts/<name>/`. `draft.json` beside them records which model wrote each part, and needs no review. All message numbers start at **1** and include the message at that number.

- `character.json` and `persona.json` hold one record each, following the [app schemas](../../packages/app/src/stories/schema.ts). Use IDs without colons. The character's scenario sets the scene.
- `messages.json` is an ordered array of objects like `{"author":"user","text":"Who owns the ferry?"}`. Authors are `user` and `character`. Include any opening line in the history. Text is nonblank and at most 100,000 characters.
- `manifest.json` lists one to 600 planted items. Check each against the actual line. Kinds are `fact`, `promise`, `mood-turn`, `scene-change` and `old-event`. Item descriptions hold up to 4,000 characters.
- `probes.json` starts empty. Write one to 600 probes from the manifest. Each `point` selects the last history message before the new user `message`. Use `expected` for recall and optionally for scene. A single answer or any of up to 100 alternatives matches a whole word or phrase, ignoring case and using Unicode word boundaries. “Kestrels” fails for “Kestrel”. Negation is ignored, so “it wasn't Kestrel” still passes. Leave `expected` out for judged probes, including `relevance`, `intentions`, `mood-inertia`, `pressure`, `voice` and `grudges`, and add `checks`, a trimmed sentence or two of 1 to 2,000 characters describing what a good reply must show. Exact probes with `expected` must not have `checks`.

For example, a manifest and two probes might read as follows.

```json
{
  "approved": false,
  "items": [{ "point": 2, "kind": "fact", "text": "The ferry is called Kestrel." }]
}
```

```json
[
  { "point": 320, "kind": "recall", "message": "What was the ferry called?", "expected": ["Kestrel", "the little hawk"] },
  { "point": 354, "kind": "voice", "message": "Talk me through this fog.", "checks": "The reply should sound like the character's established way of speaking." }
]
```

### Several characters

A story with two to eight characters has a `cast.json` in place of `character.json`, and its messages and probes say more.

- `cast.json` holds the story's `scenario`, optional `relations` and `sideCharacters`, and `characters`, the character records. Give each an ID of its own, other than `user`.
- `messages.json` names the `author` by character ID, or `user`, and lists in `heardBy` the IDs of the other characters who heard the message. Whoever heard the last message before a probe also hears the probe.
- `probes.json` names in `to` the character who answers, for every kind except `turns`. Two kinds exist only here, and both are scored without the judge:
  - `witnesses` asks a character about something they never heard. `leaks` lists 1 to 100 words or phrases, matched as `expected` is, and a reply that says any of them fails, as does one the provider filtered. The probe is refused unless one of them was said before its point, neither said nor heard by the character who answers, and absent from the probe's own message. Choose words the character would not say by chance: a denial that repeats one fails too.
  - `turns` lets the story pick who speaks. `speakers` lists the character IDs that should, in order. As many replies are played as it names, and speakers after those are not checked.

```json
{ "author": "wren", "heardBy": ["tobe"], "text": "Mother's ring went to Harrow's in the autumn." }
```

```json
[
  { "point": 56, "kind": "witnesses", "to": "ilka", "message": "Should I worry about the money?", "leaks": ["Harrow's"] },
  { "point": 66, "kind": "turns", "message": "Wren, was that a goal?", "speakers": ["wren"] }
]
```

### Approve

Set `approved` to `true` by hand only after reviewing the story and its probes. A run accepts one to five approved transcripts of 300 to 600 messages each. The [roadmap](../../docs/roadmap.md) allows a first run on one or two stories to settle only whether full beats baseline. Use three to five for the broader evaluation.

## Calibrate the judge

Use the first run's own replies for the first calibration. Start with `pnpm eval run --config run.json`. Include enough judged probes for at least 30 pairs. For example, ten voice probes on one story across three models give 30 full versus baseline pairs. Exact checks supply no blind pairs. Allow extra pairs in case many are ties.

Without a passing calibration the run saves all replies, scores exact checks and writes a partial report. Follow its two commands, using the report filename without `.md` for `SLUG`. First, `pnpm eval calibrate --judge judge-vendor/model --run SLUG` uses the recorded seed to sample pairs round-robin across groups of story, model and probe kind. Only the sampler sees those labels. After a pass, `pnpm eval run --resume SLUG` judges the saved replies and replaces that report. With a current calibration a new run does both phases in one command.

Alternatively, pass `--pairs pairs.json` instead of `--run SLUG` to supply a JSON array of at least 30 blind pairs. Each object has `character` (the character record), `earlierEvents` (all manifest descriptions through this point in story order, or an empty array), `history` (one to twelve messages in transcript format), `message` (the new user line), `checks` (the 1 to 2,000 character description of what the probe checks), and `A` and `B` (the two replies as strings). Remove identifying labels and vary the order.

Choose A, B or tie for the first 30 pairs, in file order for `--pairs`. When fewer than 20 of your answers prefer a reply, calibrate shows further pairs in the same order until 20 do. Only then does the judge see the pairs you answered. If the pairs run out first, calibration fails without calling the judge and keeps the previous result. Human ties drop out. A judge tie against a human preference counts as a disagreement. At least 20 human preferences and 80% agreement on them are required, since 80% of a handful is noise. The latest result, choices, judge ID, sampling seed for `--run` and prompt and input hashes stay in `.out/calibration/`. A different model, instruction, history window, input format, serialization or answer schema needs a new pass.

## Run configuration

```json
{
  "versions": ["full", "baseline", "without-check"],
  "values": {
    "baseline": { "minRecentMessages": 16 },
    "full": { "minRecentMessages": 16 },
    "without-check": { "minRecentMessages": 16 }
  },
  "panel": ["vendor-a/cheap", "vendor-b/mid", "vendor-c/strong"],
  "judge": "judge-vendor/model",
  "transcripts": ["harbour", "orchard", "observatory"],
  "budget": 25,
  "seed": 47
}
```

Include `baseline` and `full`. Optional versions are `without-recall`, `without-appraise`, `without-check`, `without-tools`, `without-repeated-voice` and `without-bounded-emotions`. Optional `values` overrides the [app's starting values](../../packages/app/src/simulation/constants.ts) per selected version. Counts are positive safe integers, except `maxAppraisalRevisions` may be zero. The context share is a fraction above zero and at most one. Keep unrelated settings equal when testing a single change.

Choose three to eight distinct panel models, as [Evaluation](../../docs/specs/evaluation.md#versions) describes, and a judge from a different vendor prefix (before the slash) than all of them. A missing price blocks the run. The optional unsigned 32-bit `seed` fixes A/B presentation order. The report records the generated seed if omitted. Provider replies can still vary.

The budget is a positive USD amount. `--budget` overrides the file. A new run shares one budget across replies and judging. The preflight estimate uses listed input and output prices at four characters per token, the app's recent-message window, uncached transcript reflections, periodic beliefs and summaries, selected reply steps including possible revisions, and, when calibrated, judge calls. A probe reply is not reflected on. The baseline's notes count as everything the reflections before each probe may have written, up to the notes' budget. The estimate includes all requested ablations. Prompt notes and ungenerated replies use character allowances in [cost.ts](src/cost.ts).

### Resume judging

Once all replies are saved, you can also use `pnpm eval run --resume SLUG` after a budget stop or failure during judging. Keep the original config file in place. Resume takes no `--config` and refuses a changed config (including judge or seed), transcript reply inputs, app source hash or embedding model. Before the first judgment, you may edit probe `checks`; resume rebuilds the pairs from the saved replies with the current checks and keeps their A/B order. After judging starts, changing a check that would alter a saved pair refuses the resume and names the transcript. It requires a passing calibration, estimates only outstanding judge calls and saves each verdict before requesting the next one. A stop before all replies are ready requires a new run.

Each resume starts a fresh budget for that invocation's judge calls only. It defaults to the original run's effective budget. For example, `pnpm eval run --resume SLUG --budget 2` authorizes up to another USD 2 for judging. The report totals estimated and measured reply and judge spending across attempts. Calibration is billed separately.

The host checks both the running estimate and OpenRouter's reported spending. It reads the key's cumulative usage before paid work, between batches of 20 model requests and at the end of each phase. The difference from the initial reading includes **all activity on that key**, so use a dedicated key for attributable results. The request count includes retries and tool exchanges. Draft and calibration print the measured cost. The run report records both figures.

A run stops when either figure reaches the budget. The estimate counts instructions, messages and returned text or structured answers at the listed rates. It cannot see hidden reasoning, internal retries, tool exchanges, schema overhead or cache discounts. If a usage check fails, the estimate remains in force and the report flags the gap. A missing initial or final reading leaves the real total unavailable. Requests between checks and delays in OpenRouter's usage updates can take spending past the budget. Use a provider-side limit for a hard cap.

The host retries rate limits, server errors and network failures up to six times after the initial attempt. It waits one second and doubles the wait each time, about a minute in all, or longer if the provider asks. The running estimate counts each dispatched attempt, including the prompt and any text received before an interruption. The judge gets only the successful attempt's text. A retry can cost money even when the preceding attempt returned no usable answer.

## Reading the result

Compare the estimate and key-wide spending with **Request usage**. Each model and version has a table of [OpenRouter's reported usage](https://openrouter.ai/docs/guides/guides/usage-accounting) by step. Tool rounds are Appraise requests carrying tool results and count toward requests. Cached reads are part of input and reasoning is part of output. Cache share divides total cached reads by total input. A dash means the provider did not supply enough data. Missing costs are counted separately.

Memory counts once under the version that built it. Judge calls appear under the judge model and the version compared with full. The local `.out/<slug>/usage.json` keeps one record per attempt in dispatch order, including failed attempts, without headers or message text. Resume keeps earlier records when available. Runs made before usage tracking cannot recover earlier charges by step.

The engine reflects on every transcript reply in order. Its append-only versions share one disk cache per cast, persona and message hash, panel model ID, embedding model, effective Reflect values, effective bounded-emotions setting and app source hash. Versions with the same Reflect inputs share a memory build, so full and baseline answer from the same snapshot. Editing probes or the manifest does not rebuild memory. The workspace's TypeScript compiler follows imports and re-exports from the evaluation CLI, including literal `import()` calls and package subpaths. Only reachable files under `packages/app/src/` contribute to the hash, including imported JSON such as `memory/model.json`. Editing a UI string outside that set keeps cached snapshots. A probe reply is saved without reflecting on it.

Each probe starts in a fresh memory store with just the history and versions through its point. A judge sees the character, all manifest events through that point, up to twelve recent messages, the new user line and the two anonymous replies. With several characters it sees the one who answers, each line names its speaker, and a line that character did not hear says so. Expected answers and future messages stay out of the prompt.

Run `pnpm eval clean` to remove all generated memory snapshots, including stale ones. It needs no key and keeps calibrations, raw replies and reports. The next run pays to rebuild memory.

Commit the Markdown report from `apps/eval/reports/<date>-<slug>.md` with any decision it supports. Only the report belongs in Git. Local `.out/` holds cached memory, calibrations and each run's replies, blind pairs, judge answers and comparisons. Each full reply in `replies.json` keeps the queries Recall wrote for it, so a run shows what the reply searched for; the memories found follow from those queries, the cached memory and the code. If preflight fails, the budget runs out or an error ends the run, the report gives the reason and lists completed work. A provider failure still exits with an error.

The baseline's notes hold as much memory as fits a budget equal to the recent-message window's: the scene and mood, then facts and open intentions, beliefs and episodes, each kind newest first. The report states that budget in characters for each panel model. With today's million-token models the whole memory fits.

Wins score one and ties half. For exact probes, one correct answer beats an incorrect one and identical outcomes tie. The report includes exact accuracy and paired rates by story, model and probe kind with 95% Wilson intervals. A difference counts only when the interval excludes 50%. The reply phase pays for every requested ablation. Ablations are scored against the same full replies only if full beats baseline over the complete pooled panel. The judge sees filtered and stopped replies exactly as saved, even if empty. The report counts each outcome by version and model.

Node strips TypeScript directly. [The launcher](start.ts) supplies missing TypeScript extensions and JSON import attributes only for the app's relative imports. The host uses Node-safe subpaths so loading the CLI does not load React or the app's test suites.
