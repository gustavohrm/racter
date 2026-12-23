---
status: APPROVED
last_updated: 2026-12-23
scope: Where Racter is going: the product it is meant to become, the current focus, what lands before the first stable release, accounts and paid use, what may come after, and what was ruled out.
---

# Roadmap

No dates. A deadline on a hobby project turns it into a job that pays nothing.

## Where this is going

Most roleplay apps are a text box wired to a model: you type, it answers, and by message forty it has forgotten your name, your history, and that it hated you an hour ago. Racter is meant to simulate a person instead: someone with a memory, a personality, a sense of humour, moods that carry over, and opinions about you that change with what you do, including the ones you will not enjoy. Each of those is a module of its own, built and tuned separately, and the work is turning all of it into an interface that a person who has never heard of a context window can use.

Racter will have two modes:

- **Chat:** one to one. You and a character, the way most roleplay works. The MVP builds this one.
- **Lore:** one to many. You become someone inside a universe with its own cast, and a story gets written around you, closer to a visual novel than to a chat. Images and voice exist for this mode: scenes you can see and characters you can hear.

The Chat mode is designed in [Stories](specs/stories.md) and [Simulation](specs/simulation.md); the Lore mode is not designed yet beyond this section. It is recorded so the MVP does not paint the product into a corner: stories, storage, and the provider contract are built knowing it is coming.

## Now: the MVP

The Chat mode, finished, text only, that someone can open at `racter.app`, connect a key, and play a story in, with a character who stays the same someone for a thousand messages. Not a plain chat with the person added later: a character without memory and personality is the text box the section above describes, and shipping that first would be shipping what Racter exists to replace. Done when all of this works:

- **The evaluation:** long scripted stories with probes, scored by a judge model, so that every part of the simulation is measured rather than argued, as [Evaluation](specs/evaluation.md) describes. The MVP ships with the harness built and tested, two approved transcripts, and a run of the full pipeline against the baseline on each, [harbour](../apps/eval/reports/2026-12-22-harbour-61352ea8.md) and [heron](../apps/eval/reports/2026-12-22-heron-1fb78b66.md), on four cheap roleplay models. The full pipeline answered 114 of 136 questions with an exact answer right, against 86 for the baseline: far ahead on DeepSeek and GLM, 54 against 26, and level on Muse and Mistral, 60 against 60, which answer well from the baseline's notes alone. Each transcript alone is too small to count that as a difference. The run follows the fixes for a stored fact losing to recent memories ([#58](https://github.com/gustavohrm/racter/issues/58)) and for a summary that never fits stopping memory ([#57](https://github.com/gustavohrm/racter/issues/57)). The baseline also gained eight answers over the run before, with nothing of its own changed, so the noise between runs is as large as what those fixes added. One known miss remains: asked who ran the Heron before her, the character's own searches never reach the stored answer, which ranks first when the search names the old owner, so the full pipeline named him once in four models against three for the baseline. The runs before these fixes, on five models for [harbour](../apps/eval/reports/2026-12-21-harbour-ffb4147d.md) and [heron](../apps/eval/reports/2026-12-21-heron-c75cdfd3.md), also had Cydonia, which answers few right either way; Dolphin was dropped because its summaries never fit. The judged half of both runs is unscored, since the judge is not calibrated yet. [The first harbour run](../apps/eval/reports/2026-12-20-harbour-7b367e5e.md), on three models, came before the recall and fact-history changes. The rest of the transcripts, the ablations, and the open questions in [Simulation](specs/simulation.md#open-questions) are settled after it, one run at a time, and until then the simulation plays on the starting values Simulation records. Measuring everything before the release would hold it behind days of reading 300-message transcripts, while the run that matters most, whether the whole design beats what other apps do, still comes first.
- **Models:** a place that says what each model remembered in Racter's tests, how far a dollar goes, and what it did in the player's own stories, refusals included, with three to start from, as [Providers](specs/providers.md#what-racter-knows-about-a-model) describes.
- **Stories:** characters, personas, and stories, created, played, listed, resumed, and deleted, as [Stories](specs/stories.md) describes.
- **Drafting:** the model writes any long text with the user, from a character out of one sentence to the player's next message, as [Stories](specs/stories.md#drafting) describes.
- **The person simulation:** the reply pipeline, memory, personality, and emotions, as [Simulation](specs/simulation.md) describes.
- **OpenRouter:** connecting a key, the model list with prices, and streamed replies, as [Providers](specs/providers.md) describes. One OpenRouter key reaches most models.
- **Export and import:** stories as a file, for backups and for moving between browsers, as [Stories](specs/stories.md#export-and-import) describes. A cleared browser takes every story with it, and somebody who loses a month of one to that does not come back for a second.
- **The final address:** `racter.app`, from the first deployment. A browser keeps stories per address, so moving later would leave every player's stories behind at the old one.
- **The age gate and the disclaimer**, as [Content](specs/content.md) describes, before any of the rest is reachable.
- **The visual identity** in the app: the logo, the icons, and the theme the [brand guidelines](guidelines/brand.md) record.

English only. Every interface string still goes through `@codenhub/i18n`, as [Architecture](architecture.md#interface-languages) records, so translating later is filling in dictionaries.

## Next: before the first stable release

The MVP is a preview. These land before anything is called stable:

- **More to know about a model:** the same scenes written by each tested model, to read side by side, since how a model writes is a matter of taste and no score settles it, and a test of which scenes a model refuses, so that is known before a story runs into it.
- **Direct providers:** OpenAI, Anthropic, and Google, behind the same contract as OpenRouter.
- **Humour, and the rest of the person:** the modules [Simulation](specs/simulation.md) does not cover yet, each with its own spec, and each measured by the evaluation.
- **A judge that agrees with people:** calibration asks a person and the judge which reply does better at what each probe checks, and needs them to agree on 80% of pairs. The first try reached 59%, on a story its reader did not enjoy: on most pairs they split, the judge followed the check and the reader followed taste in length and humour. Readers who enjoy the story, more than one of them, or checks that leave less room for taste come first, along with enough transcripts for a lead like the first run's to count.
- **A fact's history in the details panel:** a fact keeps its earlier values, which Recall already finds and shows the character, as [Simulation](specs/simulation.md#memory) describes; the details panel still shows only the current one.
- **The Lore mode:** one to many, with a universe, a cast, and a story written around the user.
- **Images:** pictures of scenes and characters, inline in the story, with the user's image provider and key.
- **Voice:** characters read aloud on request, with the user's speech provider and key, and voice settings that stick.
- **Translations:** the interface in more languages than English. Which ones is decided then.
- **A check with adult content:** a transcript with violence and sex between adults, played on models that run without a content filter, to confirm that the steps behind each reply keep working. A step that refuses outright shows on screen as memory falling behind; one that answers in the expected shape while leaving out or softening what happened would lose it with nothing on screen.
- **Desktop app:** a desktop host for the same app, built with Tauri, which can also sign in with a subscription instead of an API key where the provider's terms allow a third-party app to. Web pages cannot use those sign-in flows, which is why it waits for a desktop host, and [Architecture](architecture.md#signing-in-with-a-subscription) records why a Claude plan is not promised.

## Planned, not the focus: accounts, sync, and paid use

A hosted option for people who do not want to bring a key, or who play on more than one device. It may land in the MVP or after it, and nothing in the MVP waits for it. [Architecture](architecture.md#accounts-sync-and-paid-use) holds the rules it is built to.

- **An account is optional, for good.** Racter with your own key and no account stays free and complete, and no feature moves behind an account that does not need one.
- **Sync:** the same stories on more than one device, encrypted in the browser so that Racter cannot read them. It works with your own key or with paid use.
- **Paid use:** Racter's key instead of yours, billed to a card by what you use.

Two answers come before any of the paid part is built, both in writing, because either can end it:

- **From the payment processor:** whether it accepts Racter. Stripe's [list of restricted businesses](https://stripe.com/legal/restricted-businesses) names adult content, generated content included, and Racter is for adults and filters nothing. That OpenRouter takes payments through Stripe does not settle it: a processor judges each business by what it sells, and OpenRouter sells access to models, not a roleplay app.
- **From OpenRouter:** whether paid use breaks its [terms](https://openrouter.ai/terms), which forbid reselling access to its API and expect customers to build products on it, without saying where one becomes the other. If it does, paid use needs direct agreements with the providers.

## Later: maybe

Ideas worth keeping, with no promise attached:

- **Character library:** ready-made characters, universes, and scenarios, and sharing them as files.
- **Getting past provider refusals:** presets or prompts that make a model refuse less. Racter ships none in the MVP and makes no promise either way; worth a look once the core works.
- **Reply style per story:** a setting for how long replies run and how much humour they carry, changed whenever the player's mood does. The evaluation measures the simulation, not one reader's taste, so style is the player's to set rather than something tuned into the pipeline.
- **Branching** a story from any message.
- **A site** for Racter, separate from the app.
- **Offline use** through a service worker, for the parts that do not need a model, which is most of reading.

## Ruled out

- **Racter holding a user's own key, or standing between it and its provider.** A server there would see every key and every story and give the user nothing for it, as [Architecture](architecture.md#hosting) records. Paid use is the one request that passes through Racter, because the key it uses is Racter's.
- **A paid tier of the app itself.** Everything Racter does with your own key is free. What paid use charges for is the model and the service around it, never a feature held back.
- **Local models, for now.** Ollama, LM Studio, and the like need the user to run a model server and open it to requests from a web page, on hardware that runs a decent model. Reconsidered with the desktop app, which can reach a local server without the browser in the way.
- **Content filtering by Racter.** The user's provider sets the rules, as [Content](specs/content.md#your-provider-your-rules) records.
