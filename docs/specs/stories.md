---
status: APPROVED
last_updated: 2026-12-30
scope: Characters, personas, scenarios, timelines, authored stories, casts, notes, the screens that create and play them, what the model is sent, what Racter stores and where, and how they are exported.
---

# Stories

[Modalities](modalities.md) describes how to start a Chat, author a Story and branch a Timeline. This specification owns the people and setup they use, the Chat controls, and the records that let someone resume on another day or in another browser.

A **character** is who the model plays, saved once and used in many Scenarios and Timelines. A **persona** is who you play, saved the same way. Character definitions are reusable. Memory, emotions, and opinions belong to a Timeline, so Mara can fall for you in one Timeline and despise you in another without either state leaking across runs.

## Characters

A character holds:

| Field            | Required | What it is                                                                                                                                                                                                   |
| ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Name             | Yes      | What the character is called.                                                                                                                                                                                |
| Description      | Yes      | Free text: who they are, their past, how they come across. What the author writes.                                                                                                                           |
| Personality      | Yes      | The structured profile [Simulation](simulation.md#personality) reads: traits, values, fears, wants, voice, limits, reactions to stress, how they forgive, and temperament.                                   |
| Picture          | No       | Shown in lists and beside the character's messages.                                                                                                                                                          |
| Color            | No       | The hue, in whole degrees from 0 to 359, that tints their initial and the light behind their Timelines. Left out, the initial's color comes from the name, and the light from the picture when there is one. |
| Default scenario | No       | Where and when a new Timeline starts, and what is going on. A new Timeline copies it and can change it.                                                                                                      |
| Opening message  | No       | What the character says first. A new Timeline copies it and can change it.                                                                                                                                   |
| Example dialogue | No       | A few sample exchanges that show how they talk.                                                                                                                                                              |

- A character can start from an idea: a sentence from the author, from which the model writes the name, the description, the scenario, the opening message, and the example dialogue, and then the personality. What the author has already filled in stays as it is, and the personality is drafted once the author accepts the rest. [Drafting](#drafting) has the rest. A new persona can start from an idea in the same way.
- The personality is drafted by the model from the description when the character is saved, and shown for the author to correct. Writing a character stays writing a description; the structure is there for the model, and the author has the last word on it. Creating a character for AI play needs a connected key to draft the personality. Without one, the character editor points to Settings. Writing a name or dialogue in a Passage needs no character record. It uses the [preferred model](providers.md#models). With none chosen yet, the editor asks for one first and keeps that choice as the default. Rejected: a model of Racter's choosing, which would bill the user for a model they never picked.
- Editing a character reaches every Timeline that uses it, from the next reply. What happened inside a Timeline is that Timeline's memory, so an edit fixes who the character is without rewriting anyone's history.
- When [no saved setup or outline depends on the character](#scenarios), deleting a character removes every Timeline where it is the whole cast, after one confirmation that names the character and says how many Timelines go with it. It cannot be undone. If the character shares any Timeline with others, refuse the entire deletion and list the affected runs. Setting everyone else aside for a private Chat still counts as a shared cast.

Rejected: **a copy of the character in each Timeline**, which the first version of this spec had. Reusing a character meant typing it again, a typo fixed in one Timeline stayed in the others, and a cast and a character library need characters that exist on their own.

## Personas

A persona holds a name, a description, an optional picture, and an optional color, as a character does. You can keep several, and one is the default for new Timelines. The first persona saved is the default for Chat. Any other can be made the default when it is saved. Personas are managed on their own screen.

- Choose a persona at Chat setup. A Story Timeline can start without one and ask when the reader first requests a Chat reply. Once selected for a run, the persona does not change. Who you are is part of what happened; to change details, edit the persona.
- Editing a persona reaches every Timeline that uses it, from the next reply.
- A persona that a Timeline uses cannot be deleted. The confirmation lists those Timelines. Losing a persona must never delete a Timeline.

## Scenarios

A Scenario holds a title, premise, setting, default cast, how the cast know one another, side characters, suggested persona, opening conditions and reusable [Notes](#directions). A character’s default scenario text and opening are starting suggestions. They fill in the setup when that character is picked first. Changing the first character never overwrites text the player has changed.

Starting a Timeline copies the chosen setup. Editing a Scenario changes future starts. The snapshot keeps the starting text and references the people by id, so correcting the spelling of a character’s name still reaches their next reply. A Scenario contains no memories or conversation history.

Check references from Scenarios and Story outlines before offering to delete a character or persona. If any remain, list those setups and plans with links to change the selection first. A character deletion must never take an authored plan with it.

## Timelines

A Timeline owns the played history, the authored outline snapshot it started from when applicable, and each character’s state. It remains playable if its Story, Scenario or source Timeline is later deleted. The [event history](#events-and-pinned-memories) gives the order of play even when a time skip jumps years. Each kept event advances `updatedAt`, so the last Timeline played appears first. Opening a Timeline to reread it leaves that order alone.

## Stories

A Story can use the same [cast](#casts-and-side-characters) and setup as Chat. Both are optional for authored prose. Require a speaker for an Open chat reply. Its [outline](modalities.md#writing-a-story) owns planned material. The [current scene](modalities.md#scenes) determines what the player can do. A Story never owns a character’s feelings about the player. Starting a Story Timeline stores immutable outline and Scenario snapshots with that run. Editing or deleting the reusable Story changes future starts only.

## Casts and side characters

A Chat starts with one or more active characters. **The cast** has at most 8 characters, no two with the same name as each other or as the persona, since names are how the model tells them apart. A character can be added at any time, from the Timeline tab, with a line on how the others know them. None can be removed, because the others remember them. One who has left for good, or died, is set aside: they never speak until the user brings them back.

**How they know each other:** with two or more characters, a text that says what anyone can see of each and what they are to one another, such as "Ana and Mara are sisters who have not spoken since the funeral". On request the model drafts it from the descriptions for the author to correct. It is all a character is told about the others, so nothing in it can be a secret, and the draft is asked to leave secrets out.

**Side characters** are whoever turns up without being one of the characters: the barman, a sister on the phone. They are a text of a line or so each, written when the Timeline starts or at any point from the Timeline tab, in a Timeline of one character or of several. They have no mind of their own: whoever is speaking voices them, they never speak first, and they remember nothing. Every character reads the text, so nothing in it can be a secret, and the page says so. Somebody who starts to matter, with a memory, secrets, or opinions, becomes a character and joins the cast. They start with no memories, so what they already know goes in their description, and their line goes from the side characters.

Rejected: **characters marked as main or side in each Timeline.** A cast character who only listens costs nothing until they speak, and the scene already decides who speaks. A second kind of character would add a cheaper memory and thought system with no user benefit.

## Playing a Timeline

- Opening a Timeline resumes the current scene. Its beginning shows the title, starting premise and cast portraits when present. Chat messages appear oldest first. Character replies read as prose, and the player’s messages have their own shape. With several characters, each message names and pictures its speaker and says who heard it when someone missed it.
- What can be done to a message shows when the message is pointed at or focused, or tapped on a touch screen, and always on the latest reply.
- Text typed and not sent is kept when the user leaves the Timeline and comes back, until the page closes. It is not stored.
- Messages and authored text use the same safe Markdown rendering. Text between single asterisks, such as `*closes the door*`, is an action or narration, and shows as one. A message is text a model wrote, so only what is safe to show is shown, as [Security](../guidelines/security.md#foreign-script) requires:
  - Raw HTML in a message is dropped, never rendered.
  - A link opens in a new tab, with `rel="noopener noreferrer"`, and an address with a scheme the renderer does not know, such as `javascript:`, is removed, so the link shows as its text.
  - An image is never loaded, since fetching it would send the user's address to whoever the model named. It shows as its description.
- The composer sends with Enter on a device with a keyboard, and Shift+Enter starts a new line. On a touch screen, Enter starts a new line and the Send button sends, because there is no Shift to reach for on a phone keyboard. Enter does not send while a text is being composed with an input method.
- The model's name stands under the message box and opens the list of models right there, so changing the model takes no trip to the details panel. The Timeline tab opens the same list, as [Providers](providers.md#models) describes.
- Sending a message runs the reply pipeline [Simulation](simulation.md#a-reply) describes, and streams the character's reply as [Providers](providers.md#replies) describes, including stopping a reply and retrying a failed one. While the steps before the reply run, the Timeline shows which character is thinking.
- With two or more characters, several can answer in a row, as [Simulation](simulation.md#who-speaks) describes:
  - The user can write at any moment, and sending cuts in. Stop ends the round.
  - Continue, beside Send, lets the characters go on without the user writing.
  - Pressing a character's picture above the message box has that one answer next.
  - How much they talk among themselves is set per Timeline: one answer each time, a few, or a lot. The page a Timeline starts from says that each message costs a reply.
- Any message can be edited or deleted, who heard it corrected, and the latest reply regenerated, which replaces it, by the same character or by another. Deleting always asks first, since it cannot be undone. The characters' memory is then rebuilt from that message on, as [Simulation](simulation.md#memory) describes, so they remember the Timeline as it now reads. Rebuilding runs a reflection for each reply after the change, which costs requests on a change far back in a long Timeline, so a change with replies after it first says how many replies will be reflected again, and a delete with none after it says only that the message goes. Who heard a message is corrected while editing it, and a message that somebody in the Timeline missed says who heard it. Rejected: **a button for it under every message**, an ear nobody could read, for a correction that is rarely needed.
- The Timeline's details panel, closed by default, has four tabs, because one list of everything put the scene and the mood, which change with each reply, a long scroll away from the facts. With two or more characters, it shows one at a time, picked at its top, and opens on the one who spoke last:
  - **Now:** the mood, the relationship with each person, the grudges, the scene, and the open intentions. A grudge says what it began after, and pressing that shows the message in the Timeline. While one is held or softened, the panel says what it does and that time alone does not end it.
  - **Memory:** facts, beliefs, episodes and the summary. Show [pinned memories](#events-and-pinned-memories) first, then the rest newest first, with a search by words once there are more than a dozen.
  - **Thoughts:** the character's last appraisal, what was recalled for it, and the Notes it followed.
  - **Timeline:** the Notes, the cast, how they know each other, how much they talk among themselves, the side characters, the model the Timeline plays on, the scenario, and the persona.
- Each automatic entry of the character's memory and state, as [Simulation](simulation.md#what-the-user-sees) describes, has its correction and, where it can be removed, its delete. The panel says that an entry is used from the next reply on, and that a correction does not change a reply already written.
- When a reflection did not finish, the Timeline says that the character's memory is behind and offers to catch up, which costs requests. When the embedding model cannot be loaded, it says that recall falls back to matching words, as [Simulation](simulation.md#recall) describes. When the model could not update the summary of the Timeline so far, it says so, and that the summary is tried again in a few replies, as [Simulation](simulation.md#memory) describes.

## Directions

A Note is the user-facing name for a direction about how a Timeline or Story should be played. It is written in the user's own words and never seen by the characters. Examples include "when her brother comes up, she gets sad", "shorter replies, more banter", and "nobody mentions the war yet". A Note steers replies without writing the character's lines.

- It can be reusable on a Scenario, tied to a Story or scene, or local to one Timeline. It can apply to everyone or one character, and it stays in force until the user removes it or applies it to the next reply only. The scope is shown where the note is edited.
- One for the next reply only goes with the first reply that is kept, or with the first from the character it is for, so a reply that failed does not use it up and one that was stopped halfway does. Writing that reply again plays by it once more: the user asked for another take, not for less.
- **Add note** is beside the composer and in Timeline details. It shows the target and duration before saving. The same editor in a Scenario, Story or scene shows where the Note will apply. At most 20 Notes can be active together across all scopes, each up to 500 characters, because each goes with every applicable reply. Check the combined set when authoring and when adding a Note during play. If the set would overflow, show which scopes contribute and let the user shorten the list. Never silently omit a Note.
- **Changing one** offers two things. **Replace** is the default: the old text is gone, as if it had never been there, for one that was wrong or worded badly. **Keep how it was** is for one that was right and stopped being: "she gets sad when her brother comes up" becomes "she has moved on and can talk about him", and the simulation is told both, the old one as no longer true, so she plays as somebody who got over it. Removing one offers the same. Kept versions are listed under the Note, or as no longer true when it was removed, and each can be deleted. A Note keeps its last 20 versions, and its owner keeps the last 20 removed Notes. One for the next reply only has nothing to keep.
- The editor uses an example to distinguish the tools. “Her brother died” belongs in the Timeline. “When someone mentions her brother, let her fall quiet” is a Note. A continuing Note stays in force even if the character would otherwise move on.
- Scenario Notes become local copies at the start. Story Notes apply while following the plan, and scene Notes only in that scene. Timeline Notes stay with the run. Show inherited scope before editing, and apply changes during play only to this Timeline. Consumption of a one-reply Note belongs to the run, so a replay gets its own use. A Note edit never rewrites an event.

Rejected: **an editable system prompt.** Racter sends several prompts for each reply, and most of them ask for an answer in a fixed shape that memory is built from, so an edit that reads well can stop a character from remembering, with nothing on screen that says why. Notes reach the same steps and cannot break them. Rejected: **a separate setting for reply style**, which would be a Note with fewer words to choose from. Rejected: **always keeping what a Note said before**, which would leave every typo and dropped idea in the prompt.

## Events and pinned memories

Every kept message is one Event. A Passage, a chosen option and a Time skip each contribute an Event when reached. A Choice outcome carries the audience selected by the author. An Event records its audience, which is empty for an aside known only to the reader. A shared cast description is never the place for such an aside. A character can learn of it later through a new disclosure. The [simulation](simulation.md#who-knows-what) limits what reaches each character.

In **Memory**, choose **Remember this** on a fact or episode to pin it for the selected character. Mark the entry **Pinned** and show it first in its existing list, with Edit, Unpin and Remove. Show each entry once. Keeping the pin on the entry lets the player correct a detail in the same place they found it. A separate list of instructions would duplicate [Notes](#directions) and obscure who knows the fact.

- **From an Event**, Remember this opens the proposed memory and its witnesses, including the speaker. Choose who should remember it and review the text before saving. Pin the corresponding episode for each selected witness, creating it if needed. To tell someone else, record a disclosure or correct the audience first.
- **From Memory**, the player can also enter a fact directly and choose who knows it. Each character has an independent pin. Editing a pinned entry keeps it pinned. **Unpin** leaves the entry in Memory and restores ordinary recall and updates. **Remove** deletes the memory. Neither changes the Event.
- Before changing or deleting a source Event, show each affected pin and its character. Let the player keep, edit or remove each one. Kept or edited memories stand on their own if the source disappears. Cancelling leaves the Event and pins untouched.

Editing or deleting history affects only that Timeline. The [rebuild rules](simulation.md#memory) apply from the affected Event. To choose another route without losing the one already played, branch at the choice.

## Drafting

Knowing what a scene or a person should be is one skill, and describing it well is another, and good replies depend on the second. So the model can write every long text in the app: a character's description, scenario, opening message, example dialogue, and each part of the personality; a persona's description; a new Timeline's scenario, opening message, how its cast know each other, and its side characters; and the player's own messages, the next one and those already sent. It can also write a whole character or persona from an idea.

- **From what:** a wand beside the field starts it, in a Timeline right next to Send. An empty field offers Draft, which writes from the rest of the form. A field with text in it offers Improve, which takes that text as the author's notes, keeps every fact in them, and writes in the language they are in.
- **Where:** in one dialog, the same for a single message and for a whole character. It shows what the draft answers, when it answers something, then the draft as it arrives, then what can be done with it. The first draft starts at once for a field. Creating a person from an idea asks for that idea first. Reusing an exchange shows the selected material before sending it. The dialog opens on whatever it is given to write and to know, so another place to draft adds no other way of drafting.
- **After it:** a change in the author's own words, Shorter, Longer, or Another take writes a new version from the one in view, and the versions stay side by side to compare. What the author had written is the first of them. The field changes only on Use, which puts the version in view there, and that text is edited in the field like any other. Stop keeps the text received so far. A draft that fails says why, with every version still there.
- **Closing it:** Discard forgets the versions. Closing it any other way keeps them, and the draft being written, until the author leaves the page or changes the text they were written from, because the author paid for them and a press beside the dialog is easily an accident. The button then says Back to draft.
- **Use** fills the field. The player still presses Send and the author still presses Save. Requesting the draft sends the brief to the provider and can cost money.
- **The player's message** is drafted from what the player can see: the descriptions of the persona and the cast, the scenario, the side characters, and the last 30 messages, each cut to its last 2,000 characters. It follows the way the player's earlier messages are written. What the characters remember, feel, and think is left out, because a draft that used it would give it away. A message already sent is drafted from what came before it, never from what followed, and saving it rewrites memory as any edit does.
- **Which model:** use the Timeline’s model when set, otherwise the [model preference](providers.md#models). With none chosen yet, the dialog asks for one, as the personality does. Rejected: a model for drafts alone, a second choice to explain before the first draft.
- A draft is one request, billed by the provider like a reply. The interface says so before the first request.
- The prompts ask for no kind of content and against none, as [Content](content.md#your-provider-your-rules) says of every prompt.

Rejected: **writing in the field itself**, which the first version of this spec chose so that the text is read where it will be used. It had no answer for a draft of several fields at once, it kept one version, so a worse second draft replaced a better first one, and every kind of field needed its own bar of choices. The dialog costs that place: it covers the page, so it shows what is being answered. Rejected: **editing the text in the dialog**, a second place to write in beside the field that Use fills.

## Screens

- **Home** offers New chat and New story and shows the latest Timelines across both, with the most recent one enlarged and quoting where it stopped. Each shows its title, cast when present and last activity. Opening it resumes there. Chats, Stories and Scenarios are views of this library. Keep the existing five navigation places with Home, Characters, Personas, Models and Settings, so the phone never needs seven bottom tabs. The tabs leave during play. The wide sidebar includes search, both starts and the eight most recent Timelines. Mark the current destination. Ctrl+K or Command+K finds a Timeline, Story, Scenario, character or screen.
- **Chats** lists standalone Timelines. An empty view shows the steps for connecting a key, making a character and starting a Chat, marking those done. It never blocks New story.
- **Stories** lists authored outlines with their Timelines. Show Resume when there is a run, Start again for a fresh Timeline and Edit story for the outline. Never use a single unlabeled start button for both resuming and restarting.
- **Scenarios** lists saved setups by title. Show the cast and premise with New chat, New story and Edit. A new start leaves existing runs alone.
- **Characters** shows portraits. Each page has New chat, linked Scenarios and Timelines, the personality and Edit. The editor asks for name and description first. Opening details stay folded until used.
- **Personas:** every persona, with how many Timelines it plays in, to create, edit, delete, and choose the default.
- **Models:** the tested models first, then every other, with a page for each, as [Providers](providers.md#what-racter-knows-about-a-model) describes.
- **Settings:** the provider key, as [Providers](providers.md#keys) describes, a link to the account's credits at the provider, the light or dark theme as a picture of each, the default persona with a way to the others, and the notice about where everything is stored, which also says whether the browser agreed to keep it, with [export and import](#export-and-import) in it.

A record that cannot be read is left out of its list, and the screen that would list it says how many there are. Stories, Chats, Scenarios, Characters, Personas, and Models each handle their own records. A Timeline that cannot be read can still be deleted with a confirmation. Rejected: deleting an unreadable Character or Persona automatically, since a Timeline may still use one and deleting it would break that Timeline for good.

Each screen and each Timeline has its own path, so reloading or going back lands where the user was, as [Architecture](../architecture.md#routing) records.

## What the model sees

For each Chat reply, the simulation draws from the character who is speaking, the persona and the names of the rest of the cast, whom it MUST NOT play, how the cast know one another, the side characters, the public setup from the Timeline’s snapshot, applicable Notes, the character's own memory, and only the Events that character witnessed. Future routes, unchosen options and other characters’ private knowledge stay out of their requests. Which of these each step of the reply receives, and in what order, is [Simulation](simulation.md#a-reply)'s.

## What is stored

Everything stays in the browser that created it. Racter has no server and no account, so nothing is synced or recoverable anywhere else, and the only backup is one the user [exports](#export-and-import). Accounts that sync are planned, optional, and unable to read what they sync, as [Architecture](../architecture.md#accounts-sync-and-paid-use) records.

| What        | Where          | Contains                                                                                                                                                                                  |
| ----------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Characters  | IndexedDB      | Every field above, the picture as an image of at most 512 pixels on its longer side, and when it was created and edited.                                                                  |
| Personas    | IndexedDB      | Name, description, picture, and whether it is the default.                                                                                                                                |
| Scenarios   | IndexedDB      | Title, premise, setting, default cast, opening conditions, reusable Notes, and when it was created and edited.                                                                            |
| Stories     | IndexedDB      | Title, Scenario reference, authored scenes, scene links, author Notes, and when it was created and edited.                                                                                |
| Timelines   | IndexedDB      | Story or Scenario reference, setup snapshot, parent branch, cast and persona, active scene, Timeline Notes, and when it was created and last played.                                      |
| Events      | IndexedDB      | Timeline, order, author or scene, audience, text, choice or time change, time recorded and next position. A message carries its speaker, listeners and consumed Notes on this same Event. |
| Model use   | IndexedDB      | Model, cost, refusal and time for each reply, draft or memory update. A reply or memory update names its Timeline by id. Drafts remain unattributed.                                      |
| Memory      | IndexedDB      | Each character's memory and state in each Timeline, including pin status, source Events and embeddings, as [Simulation](simulation.md#memory) describes.                                  |
| API key     | IndexedDB      | The provider's key and when it was added.                                                                                                                                                 |
| Preferences | `localStorage` | The preferred model for AI requests and the favorite models, as [Architecture](../architecture.md#storage) records.                                                                       |

A picture is scaled down in the browser before it is stored, because a phone photo is several megabytes and nobody needs that many pixels in a list.

Model use is what [the Models page](providers.md#what-racter-knows-about-a-model) counts from. It holds no text, and identifies a Timeline only by id, so a deleted Timeline takes its name with it. The counts and spending stay under "A deleted Timeline". Rejected: deleting them with the Timeline, which would make last month's spending shrink because a history was tidied away.

The only data that leaves the browser is a request to the user's provider, sent with the key. What the provider keeps, logs, or trains on is between the user and the provider, under the provider's terms.

The browser can delete all of it without asking Racter: clearing site data, a private window closing, or storage pressure on a phone. The interface says so in plain words in two places: always in Settings, with where the data lives and that there is no server to restore it from, and in one line at the first Chat or Story start. Racter asks the browser to keep its storage persistent (`navigator.storage.persist()`), which makes eviction less likely and is not a promise.

## Export and import

A Scenario, Story, or Timeline exists in one browser, and the browser may drop it. A file is the copy that does not depend on either.

- **One Timeline,** from its menu: the Timeline, its Events and memory, its immutable outline and Scenario snapshots when present, and the cast and persona it uses. The file is self-contained enough to resume after the original Story or Scenario is deleted.
- **One Story,** from its menu: the Story plan and a selected set of its Timelines, with the snapshots and people they use.
- **Everything,** from Settings: every Scenario, Story, Timeline, character, and persona, the preferences, and the record of what each model did.
- **Never the key.** A file is made to be moved and shared, and a key in it would be spent by whoever finds it. All exports say that the key is left out, and that the file is not encrypted: anyone who has it can read the histories in it.
- **A record that cannot be read is left out,** and the export says how many were, so that one damaged message never stands between a player and a copy of the rest. Rejected: refusing to export until everything can be read, since the player can do nothing about it, and a damaged browser is when a copy is needed most.
- **The file is plain JSON,** with the records as they are stored. Rejected: compressing it, which would save a few megabytes on a file nobody sends often, and could no longer be opened and read without Racter.
- The vectors that search by meaning uses are left out, and computed again when the Timeline opens, as [Simulation](simulation.md#recall) describes.
- **Importing** accepts these files, in Settings. The whole file is checked before anything is written, against a size limit and the same schemas as what is stored, and a file that fails says so and changes nothing. A picture must be held in the file itself: one at a web address would tell whoever owns the address when the file is opened. Check stable ids, cast membership, audience, references, scene kinds and link targets within the file. An incomplete draft can contain an explicitly unset destination, but an unknown id is invalid. No link in a file can attach to unrelated local history. A file from an older version of Racter is upgraded first, as [Architecture](../architecture.md#storage) describes.
- **The size limit is 100 MB,** about 150 Timelines of 300 messages each, and an export that would pass it makes no file: it says so, and to export the Timelines one at a time. Rejected: writing it anyway, which leaves the player with a backup that Racter refuses on the day it is needed.
- **An import never changes or deletes what is already there.** A record identical to one already stored is skipped, so importing the same file twice adds nothing. One that differs, such as an older copy of a Timeline played further since, comes in beside it as a copy, and the player deletes the one they do not want. An imported Timeline keeps the Scenario snapshot, cast, and persona it came with. Changing a referenced character alone does not turn a previously imported Timeline into another run. Remap copied ids throughout the import, including audiences, links, Notes and memory sources.
- **What a model did is never copied.** It happened once, so an import adds only what is not there, by its id. A copy would count the same spending twice.
- **The preferences and the default persona only fill in what is not chosen yet.** Rejected: taking them from the file, since the choice made in this browser is the later one.
- If the browser runs out of room, completed imports stay. Never expose a partial Timeline. Importing the file again brings in the rest.
- The notice about where everything is stored offers the export right there.

Rejected: an import that replaces what it finds, which turns restoring an old backup into losing the month since. Rejected: a file encrypted with a password, for now, since a forgotten password loses the backup at the moment it is needed.

## Upgrading conversations

The first format calls a played conversation a `Story` and stores its premise as `scenario` text. Upgrade browser data and older backups by the same mapping before applying [import rules](#export-and-import).

- Each old conversation becomes one standalone Chat Timeline. Preserve its identity, title, cast including anyone set aside, persona, model, talk setting, timestamps and order. The setup snapshot takes the saved premise, relationships and side characters. Do not invent an outline, populate the Scenario library with duplicates or guess that a first message was a reusable opening.
- Treat each old message as a Chat Event once, retaining its id, author, listeners, text, stop and refusal information, thoughts and consumed directions. Keep memory versions and corrections with the same character and source. Active and previous directions become Timeline Notes with their targets and durations intact. Preserve references from model use so costs never double. Leave keys, consent and preferences alone.
- Some past state was never recorded. For example, an old conversation can say who is present now without saying when they joined. Mark unavailable history at an earlier fork. Show the cast to confirm and omit undated guidance from the past rather than sending later information to a character. The original conversation keeps it all.
- Keep old conversation links usable. A new authored plan must never claim the address of a migrated run. Handle ids as references throughout, including after an import collision.

## Contract

The [storage contract](../architecture.md#contracts) covers every implementation. Its conformance suite checks the following behavior.

- What goes in comes back equal, and changing a returned object does not change what is stored.
- Timelines list most recently played first. Characters, personas, and Scenarios list by name.
- A Timeline’s Events list in play order. Break ties in old message timestamps by id. Reads never include another run’s Events or memory, and memory can be listed for just one character.
- Storing a record with an id already stored replaces it.
- Deleting a Timeline deletes the Timeline first and its Events and memory after, so a failure in between leaves records no Timeline points to, never a Timeline with parts missing, as [Architecture](../architecture.md#storage) records. The suite cannot provoke that failure, so it does not test it.
- Deleting a person referenced by an outline or saved Scenario is refused. Deleting a character who shares a Timeline with others is refused. Any other delete removes its dependent Timelines first, each as above, and the character last, so a failure in between leaves a character with fewer Timelines, never a Timeline whose character is gone. Deleting again finishes the job.
- Deleting a persona that a Timeline uses is refused.
- Rebuilding after an Event change invalidates derived memory from that point, preserves other Events and respects [pinned memories](simulation.md#pinned-memories).
- Every list leaves out what cannot be read, and the ids left out are listed on their own. Reading never changes or deletes them, and an unreadable Timeline can still be deleted.
- When a newer Racter wrote what is stored, every operation is refused and nothing changes, as [Architecture](../architecture.md#storage) describes. The suite can write neither a broken record nor a newer version through the contract, so the store's own tests cover this rule and the one before it.
- Deleting a Timeline, Story, Scenario, or character leaves the record of what its models did. Deleting a Story or Scenario never deletes existing Timelines or their snapshots. The library may offer a separate, explicit action to delete selected histories after warning that this cannot be undone.
- Getting or deleting what does not exist is not an error.
