---
status: APPROVED
last_updated: 2027-01-01
scope: Where Racter is going: the product it is meant to become, the current focus, the steps to the first stable release, what follows it, accounts and paid use, what may come after, and what was ruled out.
---

# Roadmap

No dates. A deadline on a hobby project turns it into a job that pays nothing.

## Where this is going

Most roleplay apps are a text box wired to a model: you type, it answers, and by message forty it has forgotten your name, your history, and that it hated you an hour ago. Racter is meant to simulate a person instead: someone with a memory, a personality, a sense of humour, moods that carry over, and opinions about you that change with what you do, including the ones you will not enjoy. Each of those is a module of its own, built and tuned separately, and the work is turning all of it into an interface that a person who has never heard of a context window can use.

The same people can carry any kind of story. Somebody can talk with one character for years, write a book that holds together to its last chapter, or play through a visual novel as one of its cast. Those are three [ways to tell a story](specs/modalities.md), and one story can move between them. Trying something another way never costs what was already there.

## Now: the MVP

The MVP is a small but complete version that its maintainer hosts and plays to validate it, and that anyone else can [host for themselves](guides/self-hosting.md). It is not announced, and it does not need the public address. A player connects a key and roleplays with one character or several. The aim is that each stays the same someone for a thousand messages. The list below is built, except for the first entry, which is built before anyone else is invited to host it.

- **Trying again without losing anything** (step 1): versions of a reply, [branches](specs/branches.md) from any message, [pinned memories](specs/stories.md#pinned-memories), [search and what each character saw](specs/stories.md#finding-something-in-a-story), [what a story has cost](specs/stories.md#what-a-story-has-cost), and a [backup reminder](specs/stories.md#keeping-stories-safe). It changes how stories are saved, so it comes before other people have stories to save.
- **The evaluation:** long scripted stories with probes, scored by a judge model, so that every part of the simulation is measured rather than argued, as [Evaluation](specs/evaluation.md) describes. The MVP ships with the harness built and tested, two approved transcripts, and a run of the full pipeline against the baseline on each, [harbour](../apps/eval/reports/2026-12-22-harbour-61352ea8.md) and [heron](../apps/eval/reports/2026-12-22-heron-1fb78b66.md), on four cheap roleplay models. The full pipeline answered 114 of 136 questions with an exact answer right, against 86 for the baseline: far ahead on DeepSeek and GLM, 54 against 26, and level on Muse and Mistral, 60 against 60, which answer well from the baseline's notes alone. Each transcript alone is too small to count that as a difference. The run follows the fixes for a stored fact losing to recent memories ([#58](https://github.com/gustavohrm/racter/issues/58)) and for a summary that never fits stopping memory ([#57](https://github.com/gustavohrm/racter/issues/57)). The baseline also gained eight answers over the run before, with nothing of its own changed, so the noise between runs is as large as what those fixes added. One known miss remains: asked who ran the Heron before her, the character's own searches never reach the stored answer, which ranks first when the search names the old owner, so the full pipeline named him once in four models against three for the baseline. The runs before these fixes, on five models for [harbour](../apps/eval/reports/2026-12-21-harbour-ffb4147d.md) and [heron](../apps/eval/reports/2026-12-21-heron-c75cdfd3.md), also had Cydonia, which answers few right either way; Dolphin was dropped because its summaries never fit. The judged half of both runs is unscored, since the judge is not calibrated yet. [The first harbour run](../apps/eval/reports/2026-12-20-harbour-7b367e5e.md), on three models, came before the recall and fact-history changes. The rest of the transcripts, the ablations, and the open questions in [Simulation](specs/simulation.md#open-questions) are settled after it, one run at a time, and until then the simulation plays on the starting values Simulation records. Measuring everything before the release would hold it behind days of reading 300-message transcripts, while the run that matters most, whether the whole design beats what other apps do, still comes first.
- **Models:** a place that says what each model remembered in Racter's tests, how far a dollar goes, and what it did in the player's own stories, refusals included, with three to start from, as [Providers](specs/providers.md#what-racter-knows-about-a-model) describes.
- **A cast:** several characters in one story who answer each other, interrupt, and carry on without the player writing between each, and who know only what they were there for, as [Simulation](specs/simulation.md#who-speaks) describes. It comes before the first deployment because it changes how every message and memory is stored: a message says who spoke and who heard, and a memory says whose it is.
- **Grudges:** characters who stay hurt until something mends it, and who forgive the way their personality says, as [Simulation](specs/simulation.md#grudges) describes.
- **Directions** let the player steer a reply. The interface will call them [Notes](specs/stories.md#directions).
- **A check of the cast and of grudges:** a third transcript, with three characters, a secret one of them never hears, and a betrayal followed much later by an apology, [run once](../apps/eval/reports/2026-12-24-lamp-af82b400.md) on the same four models as [Evaluation](specs/evaluation.md) describes. The right character answered in 43 of 44 replies. The full pipeline answered 112 of 120 questions with an exact answer right, against 106 for the baseline, too close to call a difference. No reply forgave the betrayal before the apology. What one character saw in private reached the others through the scene they shared, so [each now keeps their own](specs/simulation.md#who-knows-what). Played again to message 150 with that change, no secret reached the memory of a character it was kept from, and none came out in 80 replies to a leading question. On some models the scene also stayed where it was after the story moved to another place or day, so the memory step is now told to check for that first. Asked once each on ten such moves, DeepSeek, GLM, and Muse followed 25 of 30, against 18 with the old wording: DeepSeek 6 against 1, GLM 9 against 7, and Muse all ten either way. Mistral, asked later, also followed all ten either way. The moves still missed are open ([#90](https://github.com/gustavohrm/racter/issues/90)).
- **A check with adult content:** a transcript with violence and sex between adults, [run once](../apps/eval/reports/2026-12-24-goose-147f9eee.md) on DeepSeek, GLM, and Mistral, to confirm that the steps behind each reply keep working. A step that refuses outright shows on screen as memory falling behind; one that answers in the expected shape while leaving out or softening what happened would lose it with nothing on screen. It comes before launch because it is what many people will play first. None of the 216 replies was refused, filtered, or cut short, and the memories recorded the killings and the torture plainly. They kept that the two became lovers too, in gentler words, vaguest on DeepSeek. The full pipeline answered 70 of 84 questions with an exact answer right, against 53 for the baseline: 31 of 39 against 23 on the violence, and 19 of 24 against 13 on the love scenes. The overall comparison, which also counts the current scene, is too close to call a difference. Of the 14 answers it missed, 12 had been stored as memories before the question, so they were lost on the way to the reply. The other two events were stored without the detail asked for, a tool and a shouted word. Two things to watch, both on GLM. Its memory called the couple's second night their first. And asked to let a lover touch her throat, which the character allows nobody, the full pipeline gave in once where the baseline refused; asked 20 more times each, both gave in 3 times, so that is the model and not the pipeline. Those repeats showed something else: in at least 5 of the 20 the full pipeline had her tell a hanging that contradicts the one she had told him, and the baseline in none. The true one was in memory, but Recall brought it to Appraise once in 20, which was [#65](https://github.com/gustavohrm/racter/issues/65), and Check, which did read it, passed every appraisal. With Recall [told to search for what was asked](specs/simulation.md#recall), it came up 20 times in 20 on GLM. On memories built again for that run, one reply in 20 got a detail of the hanging wrong with the old instruction and one in 20 with the new, so it does not show that the change prevents them. The transcript stays plain rather than graphic, because this repository is public, so more explicit scenes are untested, and Muse was left out because OpenRouter lists it as moderated.
- **Stories** with a cast and persona can be started, resumed, and deleted.
- **Drafting:** the model writes any long text with the user, from a character out of one sentence to the player's next message, as [Stories](specs/stories.md#drafting) describes.
- **The person simulation:** the reply pipeline, memory, personality, and emotions, for each character, as [Simulation](specs/simulation.md) describes.
- **OpenRouter:** connecting a key, the model list with prices, and streamed replies, as [Providers](specs/providers.md) describes. One OpenRouter key reaches most models.
- **Export and import:** stories as a file, for backups and for moving between browsers, as [Stories](specs/stories.md#export-and-import) describes. A cleared browser takes every story with it, and somebody who loses a month of one to that does not come back for a second.
- **Self-hosting:** a [guide](guides/self-hosting.md) and deploy settings that work on anyone's account or server.
- **The age gate and the disclaimer**, as [Content](specs/content.md) describes, before any of the rest is reachable.
- **The visual identity** in the app: the logo, the icons, and the theme the [brand guidelines](guidelines/brand.md) record.

English only. Every interface string still goes through `@codenhub/i18n`, as [Architecture](architecture.md#interface-languages) records, so translating later is filling in dictionaries.

## Next: the first stable release

The first stable release is Racter going public, at `racter.app`. Until then everything is a preview.

- **Steps 2 to 4, in this order.** Each has its details [designed and approved](specs/modalities.md#what-is-not-designed-yet) before it is built, so that playing with the one before can still correct it:
  - **Step 2, a say in the story:** a [co-writer](specs/modalities.md#the-co-writer) to talk to about the story, and a [message box](specs/modalities.md#the-message-box) that acts, tells, or directs.
  - **Step 3, books:** [Write](specs/modalities.md#write), with chapters, contradictions marked, and a manuscript to take away. It is called ready when the evaluation shows that a long book reads no worse than a short one.
  - **Step 4, visual novels:** [Play](specs/modalities.md#play), with choices, large casts, visible thoughts, [flashbacks](specs/modalities.md#flashbacks), and a Ren'Py script to take away.
- **Easier to start,** at any point before the release: characters imported and exported on their own, [character cards](https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md) from other apps included, one or two ready-made characters so nobody starts from a blank page, and [Scenarios](specs/stories.md#scenarios) to start from the same setup twice.
- **Scenes and feelings that keep up:** a scene that follows the story to another place or day on every tested model ([#90](https://github.com/gustavohrm/racter/issues/90)), and relationship levels that still have room to move late in a story ([#68](https://github.com/gustavohrm/racter/issues/68)).
- **The public address:** `racter.app`, from the first public deployment. A browser keeps stories per address, so moving later would leave every player's stories behind at the old one.

It is text only, in English, and through OpenRouter. It waits for step 4 because that is the first point where a chat, a book, and a visual novel all work, which is what Racter is for. Rejected: going public after step 1, which would show people one more chat app. Rejected: holding it for everything under [After the first stable release](#after-the-first-stable-release). Each of those is a project of its own, none is needed for a story to play well, and waiting for all of them would keep a working app from people for the sake of features nobody has asked for yet.

## After the first stable release

Planned, each released when it is ready, in no promised order:

- **More to know about a model:** the same scenes written by each tested model, to read side by side, since how a model writes is a matter of taste and no score settles it, and a test of which scenes a model refuses, so that is known before a story runs into it.
- **Direct providers:** OpenAI, Anthropic, and Google, behind the same contract as OpenRouter.
- **Humour, and the rest of the person:** the modules [Simulation](specs/simulation.md) does not cover yet, each with its own spec, and each measured by the evaluation.
- **A judge that agrees with people:** calibration asks a person and the judge which reply does better at what each probe checks, and needs them to agree on 80% of pairs. The first try reached 59%, on a story its reader did not enjoy: on most pairs they split, the judge followed the check and the reader followed taste in length and humour. Readers who enjoy the story, more than one of them, or checks that leave less room for taste come first, along with enough transcripts for a lead like the first run's to count.
- **A fact's history in the details panel:** a fact keeps its earlier values, which Recall already finds and shows the character, as [Simulation](specs/simulation.md#memory) describes; the details panel still shows only the current one.
- **Universes:** a reusable world with its own places, rules, and people.
- **Images:** pictures of scenes and characters, with the user's image provider and key, in a chat or behind a visual novel.
- **Voice:** characters read aloud on request, with the user's speech provider and key, and voice settings that stick.
- **Translations:** the interface in more languages than English. Which ones is decided then.
- **Desktop app:** a desktop host for the same app, built with Tauri, which can also sign in with a subscription instead of an API key where the provider's terms allow a third-party app to. Web pages cannot use those sign-in flows, which is why it waits for a desktop host, and [Architecture](architecture.md#signing-in-with-a-subscription) records why a Claude plan is not promised.

## Planned, not the focus: accounts, sync, and paid use

A hosted option for people who do not want to bring a key, or who play on more than one device. Neither the MVP nor the first stable release waits for it. [Architecture](architecture.md#accounts-sync-and-paid-use) holds the rules it is built to.

- **An account is optional, for good.** Racter with your own key and no account stays free and complete, and no feature moves behind an account that does not need one.
- **Sync:** the same stories on more than one device, encrypted in the browser so that Racter cannot read them. It works with your own key or with paid use.
- **Paid use:** Racter's key instead of yours, billed to a card by what you use.

Two answers come before any of the paid part is built, both in writing, because either can end it:

- **From the payment processor:** whether it accepts Racter. Stripe's [list of restricted businesses](https://stripe.com/legal/restricted-businesses) names adult content, generated content included, and Racter is for adults and filters nothing. That OpenRouter takes payments through Stripe does not settle it: a processor judges each business by what it sells, and OpenRouter sells access to models, not a roleplay app.
- **From OpenRouter:** whether paid use breaks its [terms](https://openrouter.ai/terms), which forbid reselling access to its API and expect customers to build products on it, without saying where one becomes the other. If it does, paid use needs direct agreements with the providers.

## Later: maybe

Ideas worth keeping, with no promise attached:

- **Character library:** a place to find and share characters, universes, and scenarios.
- **Getting past provider refusals:** presets or prompts that make a model refuse less. Racter ships none in the MVP and makes no promise either way; worth a look once the core works.
- **Routes that meet again:** choices mapped out in advance, on top of branches, for an author who wants two paths to reach the same ending.
- **Motion:** pages that advance by themselves, and video beside a scene.
- **A site** for Racter, separate from the app.
- **Offline use** through a service worker, for the parts that do not need a model, which is most of reading.

## Ruled out

- **Racter holding a user's own key, or standing between it and its provider.** A server there would see every key and every story and give the user nothing for it, as [Architecture](architecture.md#hosting) records. Paid use is the one request that passes through Racter, because the key it uses is Racter's.
- **A paid tier of the app itself.** Everything Racter does with your own key is free. What paid use charges for is the model and the service around it, never a feature held back.
- **Local models, for now.** Ollama, LM Studio, and the like need the user to run a model server and open it to requests from a web page, on hardware that runs a decent model. Reconsidered with the desktop app, which can reach a local server without the browser in the way.
- **Content filtering by Racter.** The user's provider sets the rules, as [Content](specs/content.md#your-provider-your-rules) records.
