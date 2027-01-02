---
status: APPROVED
last_updated: 2027-01-02
scope: How Racter is named, sounds, and looks, and why each choice was made.
---

# Brand

This guideline records Racter's brand decisions and how to apply them: the name, the voice, and the visual identity.

## Name

The product is called **Racter** (RAK-ter), with a capital R in prose and nowhere in all caps. Where a system needs another form it is `racter`: the repository (`gustavohrm/racter`), the Worker, and the private workspace scope (`@racter/app`, `@racter/web`, never published). It ships at `racter.app`, and `racter.chat` leads there.

### What it means

Racter was a program written in 1983–84 by William Chamberlain and Thomas Etter. Its name is short for "raconteur", it was credited with writing a book, _The Policeman's Beard Is Half Constructed_, and Etter called it an "artificially insane" raconteur ([Wikipedia](https://en.wikipedia.org/wiki/Racter)). It was the first machine that told stories with a straight face and no idea what it was saying, which is every model since, with better marketing. The name also sits inside "cha**racter**", the thing users build here.

### Why it was chosen

Chosen on 2026-12-05 after a naming pass, replacing Lore. It is two syllables and six letters, says its story in one sentence, and had no collision found in roleplay or companion apps. Its weaknesses, accepted with it:

- **Obscure.** Few people know the reference; the name has to work as a sound first and a story second.
- **Spelling by ear.** Someone who hears it once may type "Rakter" or "Racker".
- **Domain.** Every .com is gone, `racter.com` included, so the address is `racter.app`. It and `racter.chat` are registered for the project before the first deployment. The npm name `racter` is free and not needed, since nothing is published.
- **Near neighbours.** Parrotbox.ai runs a tribute chatbot of the original Racter on one page, and a dormant Java framework for Messenger bots on GitHub uses the name. No trademark search was done; this is a personal project, not a company.

### Rejected names

- **Lore**, the working name from the first commit, kept on 2026-12-03 without a naming pass. Dropped because the naming pass found an active AI roleplay app called Lore, on Google Play and the App Store, with a "Worlds" feature close to the universes Racter plans, beside LoreTalk, LoreBary, and Lore AI in the same category. "Lorebook" is also a feature name in other roleplay tools. No usable domain was free either.
- **Outis**, Greek for "nobody", Odysseus's name to the Cyclops: the closest runner-up. Every useful domain is taken, `outis.ai` is a companion-style AI product, and Outis is a popular roleplay character from the game _Limbus Company_.
- **Kokkuri**, **Planchette**, **Lorota**, **Small Hours**: free domains, but long, hard to spell from hearing, or plain ugly.
- **PARRY**, the 1972 chatbot with moods: no free domain, and an AI reply app already uses the name.

## Voice

The [documentation guidelines](documentation.md#voice) set the default voice: playful in documents that teach, plain in documents read to check or decide. Racter throws that balance out on purpose. It is a personal project meant to be fun, it is a roleplay app, and everybody involved knows why people use roleplay apps. Where this section and the documentation guidelines differ on tone, this section wins. The literal zones below still hold, without exception.

Racter's voice is the friend who says the thing everyone in the room was thinking: dark, acid, direct, no filter, and funny. It knows what you are here for and says so out loud, then hands you the keys anyway. It does not moralise, does not lecture, does not add a wellness reminder, and does not apologise for the joke.

### Personality

| Scale                   | Position                                       | Why                                                                                                                                      | Misreading to avoid                                       |
| ----------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Serious ↔ playful       | Playful, pitch dark                            | Talking to a simulated person at 3 a.m. is absurd, a little sad, and very human. Saying so is the joke; pretending otherwise is the lie. | Shock with nothing behind it. A joke still needs a truth. |
| Sweet ↔ acid            | Acid, all the way                              | The user, their habits, the models, the bills, and Racter itself are all fair game. A roast lands because it is accurate.                | Contempt. A roast is affectionate; a sneer is not.        |
| Preachy ↔ unbothered    | Unbothered                                     | Racter warns once, plainly, where it must, and then trusts adults to be adults. It never moralises about what anyone does with it.       | Endorsing anything. Unbothered is not cheering.           |
| Restrained ↔ expressive | Expressive in the margins, silent in the story | The user's story is the content. The voice lives in empty states, loading lines, onboarding, and docs, never inside a character's reply. | An interface that talks over the story.                   |
| Technical ↔ plain       | Plain, exact                                   | Users bring their own keys and pay their own bills, so every sentence about money, keys, or data says exactly what happens.              | Jargon about tokens and context windows.                  |

### Where the voice goes

- **Everywhere it can.** The README, the site, onboarding, empty states, loading and waiting lines, tooltips, settings descriptions, specs, guidelines, references, code comments, and the bodies of commit messages and pull requests. In a document read to check or decide, the fact comes first and the joke rides behind it; it is still there.
- **Literal, no jokes:** anything about security, API keys, payment, the age gate, the content disclaimer, and legal text. Also commit subjects, headings people search for, identifiers, and code meant to be copied. A user deciding whether to trust Racter with a key gets facts and nothing else. The same goes for data loss at the moment it can happen, such as a delete confirmation; explaining in onboarding that the browser holds everything can carry a joke, after the fact.
- **Errors in the interface:** a dark headline, then the cause and the fix in plain words in the next sentence. The joke never replaces either. A user staring at an error at 2 a.m. gets one grin, then the answer.

### Principles

Each with the same sentence in Racter's voice and in a nearby wrong one.

**Say the quiet part.** Racter knows why people are here: the partner who always texts back, the thing they would never ask a real person for, the conversation they cannot have with anyone they know. It says it, and moves on without judging.

> Right: "Create a character. Make them patient, attractive, and into you. Fiction has standards, and they are lower than real life's."
>
> Wrong: "Create meaningful connections with AI companions who truly understand you."

> Right: "Say what you would never say to a real person. That is the whole point, and nobody here will screenshot it."
>
> Wrong: "Remember to be kind, even to AI!"

**Roast the situation everyone shares, never the story one person wrote.** Jokes are about what users in general do, never about what this user typed. Racter never quotes a user's chat back at them, never comments on what they asked for, and never guesses at it. The joke is "we all know", never "we saw that".

> Right: "No stories yet. Somewhere, a character is waiting for you with infinite patience and no opinion about your browser history."
>
> Wrong: "Back for more of that, huh?"

**Fact first, then the knife.** A reader who misses the joke, or reads through a translator, still gets everything.

> Right: "Your stories live only in this browser. Clear your site data and they are gone, which is more closure than most of your exes gave you."
>
> Wrong: "Your stories live in the void now. Spooky!"

**Deadpan, specific, short.** Understatement beats exclamation; a concrete detail beats a general one.

> Right: "Writing. Somewhere, a GPU is sweating so your character can pretend to blush."
>
> Wrong: "Hang tight! Our AI magic is working hard for you! ✨"

**Honest about money.** Racter is free; the models are not. Say who pays, and whom, every time it matters.

> Right: "Racter costs nothing. Your provider bills you per word, so a slow-burn romance is, technically, a subscription."
>
> Wrong: "Unlimited free roleplay!"

### Lines it does not cross

Dark is the point; these are what keep it funny instead of ugly:

- No jokes about identity: race, ethnicity, religion, gender, sexuality, disability, or bodies. The target is what people do, never what they are.
- No jokes about self-harm, suicide, abuse, or real tragedies, and none that make loneliness sound hopeless. Lonely is a punchline; despair is not.
- Nothing sexual involving minors, ever, in any form, including as a joke about what other people do.
- No real, named people.
- None of it inside the literal zones above.

### Words

- **Use:** character, chat, story, universe, scenario, key, provider, model, reply. The user's side is "you".
- **Avoid:** "AI magic", "assistant", "companion", "unleash", "seamless", "journey", "meaningful connection", emoji as punchlines, exclamation marks as excitement, and puns on the name Racter.
- **Simulation, not soul.** Racter simulates people, and it will get good at it. It never claims anyone is on the other side, and never implies the model feels anything. The dark joke works because the app is clear-eyed about what it is doing.

## Visual identity

Racter looks like a tool, not a haunted house. The interface is quiet: CodenHub's neutrals, Inter, and one light, which is never ours. The brand lives in three small places: the mark, one red, and a blinking cursor. Most roleplay apps look like a neon sign outside a place you would not admit to entering; the restraint is the point.

What has presence is the character. Portraits are large, the words are set as prose, and the controls stay out of the way until they are pointed at.

### The light

A screen about a character, their page, a new story with them, and the story itself, takes its light from their picture: the picture blurred past recognition behind the top of the page. It is theirs, so every story has its own weather and the neutrals stay neutral. A character with no picture gets a plate with their initial, in a muted hue that is always the same for the same name, and the light comes from that. The author can choose the hue instead, and a chosen one is also the light when there is a picture.

While the model is at work the light breathes, slowly. It is the only thing on the screen that moves by itself besides the cursor, and both mean the same: something is being written.

Until 2026-12-22 this section said that nothing glows, which kept the app from looking like its category and also kept it from looking like anything. The rule it protected still holds: no light of the brand's own, no glow on a control, and none behind the mark, which [Misuse](#misuse) still forbids. Rejected: a colour extracted from the picture, which reduces a face to one swatch. A colour picked per character was rejected here too, as a setting nobody asked for, until the maintainer asked for it: an initial's colour is how a character with no picture is recognised, and the name alone gives no say in it.

### The idea

A Ouija planchette is a pointer that crawls across a board while everyone at the table swears they are not pushing it, and the message comes from nobody. A language model is the same trick without the candles: text arrives from nothing, one letter at a time, and someone is always pushing. The mark is a planchette whose lens holds a text cursor.

## Logo

### Mark

An upturned heart, the shape of a planchette, with a round lens cut through it and a red cursor standing in the lens. `scripts/logo.ts` builds it from three circles and two straight lines on a 64-unit grid:

- **Body:** two circles of radius 15, 11 units either side of the centre line, joined by tangent lines to a tip at the top.
- **Lens:** a circle of radius 9 on the centre line, cut out of the body.
- **Cursor:** a bar 3 units wide and 12 tall, centred in the lens, in the lamp red.

The small mark, for 24 px and below, has a larger lens and a cursor 5 units wide, so at 16 px the lens stays open and the cursor stays a bar.

### Wordmark

"Racter" in Gloock Regular, outlined, with tracking of +10/1000 em and the font's own kerning (Ra 0, ac −25, ct −30, te −55, er −25) with no adjustment of ours. Gloock is a high-contrast serif with sharp wedges, closer to a book's title page than to an app store, which suits a product about someone who is not there. `scripts/wordmark-outlines.svg` holds the outlines, so no file needs the font installed.

### Lockup

The mark sits left of the wordmark, 1.2 times the height of the R, centred on it, with half the R's height between them. Use the lockup where the name is not already on screen, and the mark alone everywhere else.

### App icon and favicon

The light mark on an ink plate with rounded corners, the Coden family's app icon. The favicon is the icon with the small mark. Where the system cuts the corners itself, on an iPhone and for Android's maskable icon, the plate fills the square, and the mark stays inside the circle four fifths as wide that Android never cuts.

### Clear space and minimum size

Keep a quarter of the mark's height clear around it. The regular mark goes down to 24 px; below that, use the small one. The lockup goes down to 20 px tall.

### Misuse

- Do not recolour the body. It is ink or paper; only the cursor is red.
- Do not draw the cursor in any colour but the lamp, except in the single-colour versions.
- Do not turn the mark point down. Point down it is a heart, and Racter is not a dating app, whatever the users do with it.
- Do not set the wordmark in another face, or type it live in Gloock.
- Do not add effects: glows, gradients, smoke, or candles. The shadow under the pointer in [the age gate's drawing](#drawings) is the one exception.

### Versions

`dark` and `light` name the artwork's own colour, so dark artwork goes on a light ground.

| Version      | Body  | Cursor    | For                            |
| ------------ | ----- | --------- | ------------------------------ |
| `dark`       | Ink   | Lamp deep | Light grounds.                 |
| `light`      | Paper | Lamp      | Dark grounds.                  |
| `mono-dark`  | Ink   | Ink       | Single-colour printing, light. |
| `mono-light` | Paper | Paper     | Single-colour printing, dark.  |

## Colours

| Name      | Value                | Hex       | Role                                              |
| --------- | -------------------- | --------- | ------------------------------------------------- |
| Lamp      | `oklch(64% 0.21 27)` | `#f1453f` | The brand red on dark grounds.                    |
| Lamp deep | `oklch(54% 0.2 27)`  | `#c92324` | The brand red on light grounds.                   |
| Ink       | CodenHub neutral 950 | `#0a0a0a` | The dark ground, and the body of the dark mark.   |
| Paper     | CodenHub neutral 50  | `#fafafa` | The light ground, and the body of the light mark. |

The lamp is the red of the dim lamps Victorian séances were held under: enough light to see the planchette move, not enough to see who moved it. In the app it is `--color-lamp`, the lamp on a dark theme and lamp deep on a light one.

Contrast of the pairs in use:

| Pair                     | Ratio  |
| ------------------------ | ------ |
| Lamp on ink              | 5.34:1 |
| Lamp on neutral 900      | 4.83:1 |
| Lamp deep on paper       | 5.37:1 |
| Lamp deep on neutral 100 | 5.14:1 |
| White on lamp deep       | 5.60:1 |

Lamp on paper (3.55:1) and white on lamp (3.71:1) fall short of 4.5:1 and carry no text.

### Red is not danger

Actions keep CodenHub's neutral primary: near-black buttons on light, near-white on dark. The lamp marks the brand and the model at work, never a button and never an error. Destructive actions and errors use CodenHub's `destructive` family, so a red cursor is never read as a warning, and a warning never passes for decoration.

### Why not green

Direction A first came with an acid green, "ectoplasm". Vista, a sibling Coden app, already owns a near-identical green (`#c5f03b`), and two apps from one family should not be told apart by a few degrees of hue. Symbolon owns teal; Coden and Haku are monochrome. Red was free, and it was in the séance all along.

## Typefaces

| Face   | Where                           | Licence | Source                                 |
| ------ | ------------------------------- | ------- | -------------------------------------- |
| Inter  | The whole interface.            | OFL 1.1 | `@fontsource-variable/inter`, bundled. |
| Gloock | The wordmark only, as outlines. | OFL 1.1 | `assets/fonts/gloock/`                 |

Inter is the Coden family's interface face and stays readable at chat sizes for hours, which is how long people stay. Messages use it too: a serif for story text was considered and left for later.

## Iconography

Phosphor, through `@codenhub/icons`. Controls and navigation use the regular weight in the text colour.

Where an icon says what a group, a row, or a part of a character is about, it is duotone and stands on a tile of its own hue: `Glyph` draws it, and `HUES` and `characters/facets.ts` hold the hues. A subject keeps its hue on every screen, so fears are violet on the character's page and in the editor. Icons and tiles are never red.

Until 2026-12-22 every icon was in the text colour, which left Settings and the age gate as pages of paragraphs that had to be read to know what they were about. Rejected: tiles on navigation and buttons, where the colour would compete with the choice that is marked.

Another product's logo appears only where Racter connects to it or lists what it makes, in that product's own shape and colour: OpenRouter's in Settings, and the maker's beside each model. A logo drawn in black takes the text colour, which a dark theme would otherwise swallow.

## Surfaces

What belongs together lies on one sheet, a step off the page with a thin edge, and each of its rows reads the same way: a picture, a name, a short value or one sentence, and the control at the end. A screen says a thing with a value, a state, or a picture before it says it with a sentence, and a paragraph with a button under it is the last choice. `ui/sheet.tsx` and `ui/form-section.tsx` draw them.

Nothing in the interface casts a shadow. A picture, a sheet, or the box a message is written in has a thin edge, and what floats over the page, such as a menu, a stronger one. The only shadow is in [the age gate's drawing](#drawings).

## Drawings

Empty screens and first steps are drawn with the app's own pieces: the mark, the plates a character without a picture gets, a message, and the cursor. They are plain shapes that repeat what the text beside them says, so assistive technology skips them. `ui/art.tsx` holds them.

The age gate has the only large one: a letterboard with the mark lying on it as its pointer, which is [the idea](#the-idea) drawn once, where Racter introduces itself. The pointer glides into place once and stays there, and it is the one place the mark has a shadow, because there it is an object on a board and not a logo. No candles, no smoke.

## Graphic element

The cursor. While a reply streams, a lamp-red bar blinks at the end of the text, the same bar as in the mark: the planchette is moving. It is the only place the brand appears inside a story.

## Motion

Quiet and short: motion says where something came from or that something is happening, and nothing else moves.

- The streaming cursor blinks about once a second.
- One screen replaces another in under half a second, and the portrait that was pressed travels to its place on the next one, so the character stays the same someone. The sidebar does not move.
- A message arrives from below, a menu grows from its button, the thumb of a row of tabs slides to its choice, and the details come in from their side.
- The search opens at once, because it is opened too often to be waited for.

With reduced motion requested, the cursor stays solid, the light stays still, and nothing slides.

## Rejected directions

- **Redacted:** models forget, and forgetting looks like blacked-out text, so Racter was the case file. Light-first, black bars, and one red. It made the brand about the model's weakness, and it read as an office, the last place anyone goes to escape.
- **Pulp:** every chat as a lurid paperback, with mustard and blood red on newsprint and a cover-price roundel. The loudest of the three, and loud is what the rest of the category already is.

## Files

`pnpm assets` writes every generated file from `scripts/logo.ts` and `scripts/wordmark-outlines.svg`, and `scripts/assets.test.ts` fails while a committed file differs from what it would write. Every SVG is solid fills, with no text, stroke, transform, or style. `scripts/icon-png.ts` draws the PNGs, for the systems that take no SVG, from the same geometry.

| File                                       | What                                                        |
| ------------------------------------------ | ----------------------------------------------------------- |
| `assets/logo/logo-<version>.svg`           | The lockup, in each version.                                |
| `assets/logo/mark-<version>.svg`           | The regular mark, in each version.                          |
| `assets/logo/mark-small-<version>.svg`     | The small mark, in each version.                            |
| `assets/icon/app-icon.svg`                 | The app icon, with the regular mark.                        |
| `assets/icon/app-icon-small.svg`           | The app icon, with the small mark.                          |
| `assets/favicon/favicon.svg`               | The favicon: the small app icon.                            |
| `apps/web/src/public/favicon.svg`          | The same favicon, served by the web host.                   |
| `apps/web/src/public/icon-*.png`           | The app icon for an installed Racter, and the maskable one. |
| `apps/web/src/public/apple-touch-icon.png` | The app icon for an iPhone or iPad.                         |
| `assets/fonts/gloock/`                     | Gloock and its licence, the source of the outlines.         |
| `packages/app/src/brand/lockup.tsx`        | The lockup inline in the app; the test checks its paths.    |
