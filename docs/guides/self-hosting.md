---
status: IMPLEMENTED
last_updated: 2026-12-31
scope: Running your own copy of Racter, on your computer, on Cloudflare, or on a server, and keeping its stories safe.
---

# Hosting your own Racter

Racter is a folder of files. There is no server to run, no database, and no account to create: whatever can hand out files over HTTPS can host it, and the browser does the rest. This is also why it costs nothing to keep online, which is the correct price for a hobby.

Each person who opens your copy brings their own OpenRouter key and gets their own stories, kept in their own browser. You cannot read them, they cannot spend your credit, and two people on the same copy never see each other's characters.

## What you need

- [Git](https://git-scm.com), and Node.js and pnpm at the versions `package.json` names under `engines`. With [nvm](https://github.com/nvm-sh/nvm), `nvm install` reads the Node.js version from `.nvmrc`.
- An [OpenRouter](https://openrouter.ai) account with some credit, to play. Hosting needs none.
- For anything beyond your own computer, an address with HTTPS. [Why HTTPS](#why-https) says what breaks without it.

```sh
git clone https://github.com/gustavohrm/racter.git
cd racter
pnpm install
```

The first build downloads the small model that searches a character's memory, about 23 MB, and checks it against a known hash. After that it is served from your copy, so nobody's browser asks anyone else for it.

## On your own computer

```sh
pnpm --filter @racter/web preview:worker
```

This builds Racter and serves it the way Cloudflare would. Open the address it prints using the name `localhost`, such as `http://localhost:8787`, and keep using that one: to a browser, `127.0.0.1` is a different place with different stories.

## On Cloudflare

The shortest way to an address you can open from your phone. It needs a free Cloudflare account.

```sh
pnpm --filter @racter/web deploy:own
```

The first run opens a browser to sign in. Racter then lives at `https://racter-own.<your subdomain>.workers.dev`, which the command prints. To use a domain you have on Cloudflare, add it to the `racter-own` Worker under Settings, Domains & Routes. Do it before you start playing, since [stories stay at the address they began at](#keeping-your-stories).

`deploy`, without `:own`, is for the public `racter.app` and fails on any other account.

## On your own server

Point a domain at the server, install [Caddy](https://caddyserver.com), which gets the HTTPS certificate by itself, and run this from the repository's folder:

```sh
pnpm --filter @racter/web build
RACTER_ADDRESS=racter.example.com caddy run --config apps/web/Caddyfile
```

To keep the files elsewhere, copy `apps/web/dist` there and name the folder in `RACTER_FILES`.

Another web server works too, if it does these three things:

- **Serves `apps/web/dist` from the root of the domain.** A folder such as `example.com/racter/` does not work, because the app asks for its files from the root.
- **Answers an unknown path with `index.html`.** Without that, reloading a story shows the server's "not found" page.
- **Sends the headers in [`apps/web/Caddyfile`](../../apps/web/Caddyfile).** They stop the page from running anyone else's script and from sending anything to a place other than OpenRouter. The app runs without them, so nothing tells you that they are missing, and the key in each browser is what they protect.

## Why HTTPS

Browsers keep some features for pages they can trust: those on HTTPS, and those on `localhost`. Opened as `http://192.168.1.20`, Racter shows up and looks fine, but:

- **Connect OpenRouter fails.** Pasting a key still works, over a connection anyone on the network could tamper with.
- **Two tabs can overwrite each other.** The locks that keep them in turn are missing.
- **The browser cannot be asked to keep your stories** when it runs low on space.

For a copy only your own devices reach, a private network that provides certificates, such as [Tailscale](https://tailscale.com/kb/1242/tailscale-serve), is enough.

## Keeping your stories

Stories live in the browser, under the exact address you opened. That has consequences worth knowing before month three of a slow burn:

- **Another address, browser, or device starts empty.** To move, export everything in Settings, open the new place, and import the file there. The key is never in the file, so connect again.
- **Clearing the site's data deletes everything.** An export is the only copy.
- **Safari deletes a site's data after seven days of using Safari without a tap, click, or key press on that site.** On an iPhone or iPad, add Racter to the Home Screen and play from there: [WebKit exempts those](https://webkit.org/tracking-prevention/). The Home Screen copy keeps its own stories, so add it before you start.
- **An exported file is not encrypted.** Whoever has it can read it.

## Updating

Export everything first. Then, from the repository's folder:

```sh
git pull
pnpm install
```

Build or deploy again the way you did the first time, at the same address, and the stories are still there. Close other Racter tabs before opening the new version.

## Sharing it

Send people the address, or this page. Two things to tell them:

- **They are trusting you.** You cannot see their stories or keys through the copy as it is, but whoever hosts a page can change what it does. Someone who would rather trust nobody can host their own.
- **It is for adults,** and [the license](../../LICENSE) allows noncommercial use only: share it freely, and do not charge for it. A version you have changed needs a name other than Racter.

Something broken? [Open an issue](https://github.com/gustavohrm/racter/issues), without your key or anything from a story you would not want public.
