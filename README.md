# Racter

A roleplay app for LLMs that runs in your browser on your own API keys: your characters, your bill, your problem.

Build someone. Give them a past, a temper, a sense of humour, and opinions about you. Then talk to them, at 3 a.m., about the things you would never say to a real person, which is the whole point. They remember what you did, they hold grudges, and they never leave you on read. Fiction has standards, and they are lower than real life's.

Racter is free and has no server: your browser talks straight to your provider with your key, and your stories stay in your browser. Nobody at Racter can read your stories, because there is nobody at Racter and nowhere for the stories to go. A paid option for people without a key is planned, and [the rules it has to follow](docs/architecture.md#accounts-sync-and-paid-use) came first: your own key and no account stays free, complete, and none of our business.

The first version is built and not online yet; it will live at `racter.app`. Until then you can [host your own](docs/guides/self-hosting.md), on your computer, on a free Cloudflare account, or on a server. It plays stories with one character or a whole table of them, who remember you, interrupt each other, and hold it against you. The [roadmap](docs/roadmap.md) says what comes later: whole universes to put them in, with pictures and voices.

## How it works

- **Bring your own key.** OpenRouter first, then OpenAI, Anthropic, and Google directly. The provider bills you; Racter never touches the money. A slow-burn romance is billed per word, so it is, technically, a subscription.
- **Everything stays local.** Stories and keys live in your browser's storage. Clear your site data and they go with it, so export a story, or all of them, to a file now and then.
- **Your provider, your rules.** Racter adds no filter of its own. Whatever your provider allows is what you get, and what you generate is your responsibility. Adults only.

## Repository

- `packages/app` (`@racter/app`): the app itself. Interface, domain types, and the provider and storage contracts.
- `apps/web` (`@racter/web`): the browser host, built with Vite and served from a Cloudflare Worker.
- `docs/`: the guidelines, specifications, and references the code follows. [Architecture](docs/architecture.md) describes how they fit together.

## Development

```sh
nvm install
pnpm install
pnpm verify
```

`pnpm verify` runs every check CI runs. `pnpm --filter @racter/web dev` starts the app locally. [Tooling](docs/tooling.md) describes each command.

## Documentation

- [Contributing](CONTRIBUTING.md): setup, branches, commits, validation, pull requests, and releases.
- [Agent instructions](AGENTS.md): how AI agents work in this repository.
- [Documentation](docs/README.md): the guidelines, specifications, and references.
- [Security](SECURITY.md): how to report a vulnerability.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). The source is available, and not open source in the usual sense:

- **You can** read it, change it, host it for yourself or your friends, and share it, for any noncommercial purpose.
- **You cannot** sell it, charge for access to it, or run a business on it.
- **What you write is yours.** The license covers Racter, not your characters and stories. Sell the novel.

The name Racter and its logo are not part of the license: a changed version you share needs a name of its own. The Gloock font in `assets/fonts/` keeps its own license, the SIL Open Font License. [Contributing](CONTRIBUTING.md#license) records why this license, and what sending a change agrees to.
