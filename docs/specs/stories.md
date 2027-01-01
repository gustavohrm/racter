---
status: APPROVED
last_updated: 2027-01-01
scope: Characters, personas, scenarios, casts, and Notes, starting and playing a story, pinned memories, finding something in a story, what it cost, the screens, what is stored and where, backups, and export and import.
---

# Stories

A **character** is who the model plays, saved once and used in many stories. A **persona** is who you play, saved the same way. A **story** is what happens between them: everything said, and what each character remembers and feels because of it. Memory, emotions, and opinions belong to the story, so Mara can fall for you in one story and despise you in another, and neither knows of the other.

This specification owns the people, the setup, and the records that let someone resume on another day or in another browser. [Ways to tell a story](modalities.md) describes the three ways a story can go, and [Branches](branches.md) describes trying something another way without losing what was there.

## Characters

A character holds:

| Field            | Required | What it is                                                                                                                                                                                                 |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name             | Yes      | What the character is called.                                                                                                                                                                              |
| Description      | Yes      | Free text: who they are, their past, how they come across. What the author writes.                                                                                                                         |
| Personality      | Yes      | The structured profile [Simulation](simulation.md#personality) reads: traits, values, fears, wants, voice, limits, reactions to stress, how they forgive, and temperament.                                 |
| Picture          | No       | Shown in lists and beside the character's messages.                                                                                                                                                        |
| Color            | No       | The hue, in whole degrees from 0 to 359, that tints their initial and the light behind their stories. Left out, the initial's color comes from the name, and the light from the picture when there is one. |
| Default scenario | No       | Where and when a new story starts, and what is going on. A new story copies it and can change it.                                                                                                          |
| Opening message  | No       | What the character says first. A new story copies it and can change it.                                                                                                                                    |
| Example dialogue | No       | A few sample exchanges that show how they talk.                                                                                                                                                            |

- A character can start from an idea: a sentence from the author, from which the model writes the name, the description, the scenario, the opening message, and the example dialogue, and then the personality. What the author has already filled in stays as it is, and the personality is drafted once the author accepts the rest. [Drafting](#drafting) has the rest. A new persona can start from an idea in the same way.
- The personality is drafted by the model from the description when the character is saved, and shown for the author to correct. Writing a character stays writing a description; the structure is there for the model, and the author has the last word on it. Creating a character for AI play needs a connected key to draft the personality. Without one, the character editor points to Settings. It uses the [preferred model](providers.md#models). With none chosen yet, the editor asks for one first and keeps that choice as the default. Rejected: a model of Racter's choosing, which would bill the user for a model they never picked.
- Editing a character reaches every story that uses it, from the next reply. What happened inside a story is that story's memory, so an edit fixes who the character is without rewriting anyone's history.
- Deleting a character removes every story where it is the whole cast, in all of its branches, after one confirmation that names the character and says how many stories go with it. It cannot be undone. If the character shares any story with others, in any branch, refuse the entire deletion and list those stories. Setting everyone else aside still counts as a shared cast. A character that a [Scenario](#scenarios) names cannot be deleted until the Scenario names somebody else.

Rejected: **a copy of the character in each story**, which the first version of this spec had. Reusing a character meant typing it again, a typo fixed in one story stayed in the others, and a cast and a character library need characters that exist on their own.

## Personas

A persona holds a name, a description, an optional picture, and an optional color, as a character does. You can keep several, and one is the default for new stories. The first persona saved is the default. Any other can be made the default when it is saved. Personas are managed on their own screen.

- A story's persona is chosen at the start and does not change, in any of its branches. Who you are is part of what happened; to change details, edit the persona.
- Editing a persona reaches every story that uses it, from the next reply.
- A persona that a story uses cannot be deleted. The confirmation lists those stories. Losing a persona must never delete a story.

## Scenarios

A Scenario is a setup worth starting from more than once. It holds a title, premise, setting, default cast, how the cast know one another, side characters, suggested persona, opening, and reusable [Notes](#directions). A character's default scenario text and opening message are starting suggestions. They fill in the setup when that character is picked first. Changing the first character never overwrites text the player has changed.

Starting a story copies the chosen setup. Editing or deleting a Scenario changes future starts and no story already begun. The copy keeps the starting text and refers to the people by id, so correcting the spelling of a character's name still reaches their next reply. A Scenario contains no memories and nothing that was said.

**Save as scenario**, in a story's menu, starts a draft from that story's setup. Show what will carry over, particularly anything that everybody in a new cast will see. Never copy a conversation, a pinned memory, or a Note for one character into a premise automatically.

## Stories

A story has a title, a persona, the premise it started from, and one or more [branches](branches.md). Each branch has its own cast, Notes, model, and course of events, as [the table there](branches.md#branches) lists.

- Everything kept in a story is a **message**: a character's reply, the player's own line, a passage of narration, or a choice taken. A message records who wrote it and which characters heard it.
- **Starting one** takes a character, a persona, and a model. Each is filled in from the last choice or the default where there is one, so a player can start at once. What is missing is asked for in place, and the setup is kept on return, a provider sign-in included. The title, the premise, the opening, how the cast know each other, the side characters, and Notes stay folded until needed. An empty title uses the first few names of the cast. With several characters, say that each message costs a reply.
- If there is an opening, show it as the chosen character's first line and wait for the player. Otherwise the player can write first or ask a character to. Only an explicit request starts a reply.
- A story that is played moves to the front of the list. Opening it to reread leaves the order alone.

## Casts and side characters

A branch has a **cast** of one or more characters. It has at most 8, no two with the same name as each other or as the persona, since names are how the model tells them apart. A character can be added at any time, from the Story tab, with a line on how the others know them. None can be removed, because the others remember them. One who has left for good, or died, is set aside: they never speak until the user brings them back.

**How they know each other:** with two or more characters, a text that says what anyone can see of each and what they are to one another, such as "Ana and Mara are sisters who have not spoken since the funeral". On request the model drafts it from the descriptions for the author to correct. It is all a character is told about the others, so nothing in it can be a secret, and the draft is asked to leave secrets out.

**Side characters** are whoever turns up without being one of the characters: the barman, a sister on the phone. They are a text of a line or so each, written when the story starts or at any point from the Story tab, in a story of one character or of several. They have no mind of their own: whoever is speaking voices them, they never speak first, and they remember nothing. Every character reads the text, so nothing in it can be a secret, and the page says so. Somebody who starts to matter, with a memory, secrets, or opinions, becomes a character and joins the cast. They start with no memories, so what they already know goes in their description, and their line goes from the side characters.

Rejected: **characters marked as main or side in each story.** A cast character who only listens costs nothing until they speak, and the scene already decides who speaks. A second kind of character would add a cheaper memory and thought system with no benefit to the player. [A large cast](modalities.md#play) gives a minor character a way up instead, and raises the limit of 8 when it is built.

## Playing a story

- Opening a story resumes where it stopped, on the branch last open. Its beginning shows the title, the starting premise, and the cast. Messages appear oldest first. Character replies read as prose, and the player’s messages have their own shape. With several characters, each message names and pictures its speaker and says who heard it when someone missed it.
- What can be done to a message shows when the message is pointed at or focused, or tapped on a touch screen, and always on the latest reply.
- Text typed and not sent is kept when the user leaves the story and comes back, until the page closes. It is not stored.
- Everything in a story uses the same safe Markdown rendering. Text between single asterisks, such as `*closes the door*`, is an action or narration, and shows as one. A message is text a model wrote, so only what is safe to show is shown, as [Security](../guidelines/security.md#foreign-script) requires:
  - Raw HTML in a message is dropped, never rendered.
  - A link opens in a new tab, with `rel="noopener noreferrer"`, and an address with a scheme the renderer does not know, such as `javascript:`, is removed, so the link shows as its text.
  - An image is never loaded, since fetching it would send the user's address to whoever the model named. It shows as its description.
- The composer sends with Enter on a device with a keyboard, and Shift+Enter starts a new line. On a touch screen, Enter starts a new line and the Send button sends, because there is no Shift to reach for on a phone keyboard. Enter does not send while a text is being composed with an input method.
- The model's name stands under the message box and opens the list of models right there, so changing the model takes no trip to the details panel. The Story tab opens the same list, as [Providers](providers.md#models) describes.
- Sending a message runs the reply pipeline [Simulation](simulation.md#a-reply) describes, and streams the character's reply as [Providers](providers.md#replies) describes, including stopping a reply and retrying a failed one. While the steps before the reply run, the story shows which character is thinking.
- With two or more characters, several can answer in a row, as [Simulation](simulation.md#who-speaks) describes:
  - The user can write at any moment, and sending cuts in. Stop ends the round.
  - Continue, beside Send, lets the characters go on without the user writing.
  - Pressing a character's picture above the message box has that one answer next.
  - How much they talk among themselves is set per branch: one answer each time, a few, or a lot. The page a story starts from says that each message costs a reply.
- Any message can be edited or deleted, and who heard it corrected. When several branches hold it, [Changing a shared past](branches.md#changing-a-shared-past) applies. A reply can be [written again](branches.md#versions-of-a-reply), which keeps the one there was. Deleting always asks first, since it cannot be undone. The characters' memory is then rebuilt from that message on, as [Simulation](simulation.md#memory) describes, so they remember the story as it now reads. Rebuilding runs a reflection for each reply after the change, which costs requests on a change far back in a long story, so a change with replies after it first says how many replies will be reflected again, and a delete with none after it says only that the message goes. Who heard a message is corrected while editing it, and a message that somebody in the story missed says who heard it. Rejected: **a button for it under every message**, an ear nobody could read, for a correction that is rarely needed.
- The story's details panel, closed by default, has four tabs, because one list of everything put the scene and the mood, which change with each reply, a long scroll away from the facts. With two or more characters, it shows one at a time, picked at its top, and opens on the one who spoke last:
  - **Now:** the mood, the relationship with each person, the grudges, the scene, and the open intentions. A grudge says what it began after, and pressing that shows the message in the story. While one is held or softened, the panel says what it does and that time alone does not end it.
  - **Memory:** facts, beliefs, episodes and the summary. Show [pinned memories](#pinned-memories) first, then the rest newest first, with a search by words once there are more than a dozen.
  - **Thoughts:** the character's last appraisal, what was recalled for it, and the Notes it followed.
  - **Story:** the Notes, the cast, how they know each other, how much they talk among themselves, the side characters, the model, the premise, the persona, and [what the story has cost](#what-a-story-has-cost).
- Each automatic entry of the character's memory and state, as [Simulation](simulation.md#what-the-user-sees) describes, has its correction and, where it can be removed, its delete. The panel says that an entry is used from the next reply on, and that a correction does not change a reply already written.
- When a reflection did not finish, the story says that the character's memory is behind and offers to catch up, which costs requests. When the embedding model cannot be loaded, it says that recall falls back to matching words, as [Simulation](simulation.md#recall) describes. When the model could not update the summary of the story so far, it says so, and that the summary is tried again in a few replies, as [Simulation](simulation.md#memory) describes.

## Directions

A Note is the user-facing name for a direction about how a story should be played. It is written in the user's own words and never seen by the characters. Examples include "when her brother comes up, she gets sad", "shorter replies, more banter", and "nobody mentions the war yet". A Note steers replies without writing the character's lines.

- It belongs to one branch of a story, or to a Scenario, whose Notes are copied into a story when it starts. It can apply to everyone or one character, and it stays in force until the user removes it or applies it to the next reply only. The scope is shown where the note is edited.
- One for the next reply only goes with the first reply that is kept, or with the first from the character it is for, so a reply that failed does not use it up and one that was stopped halfway does. Another version of that reply plays by it once more: the user asked for another take, not for less.
- **Add note** is beside the composer and in the details. It shows the target and duration before saving. At most 20 Notes can be active together, each up to 500 characters, because each goes with every applicable reply. At the limit, adding one asks the user to shorten the list. Never silently omit a Note.
- **Changing one** offers two things. **Replace** is the default: the old text is gone, as if it had never been there, for one that was wrong or worded badly. **Keep how it was** is for one that was right and stopped being: "she gets sad when her brother comes up" becomes "she has moved on and can talk about him", and the simulation is told both, the old one as no longer true, so she plays as somebody who got over it. Removing one offers the same. Kept versions are listed under the Note, or as no longer true when it was removed, and each can be deleted. A Note keeps its last 20 versions, and its owner keeps the last 20 removed Notes. One for the next reply only has nothing to keep.
- The editor uses an example to distinguish the tools. “Her brother died” belongs in the story. “When someone mentions her brother, let her fall quiet” is a Note. A continuing Note stays in force even if the character would otherwise move on.
- A Note says how to play from here on. Asking for one thing to happen now is [Direct](modalities.md#the-message-box), in the message box.

Rejected: **an editable system prompt.** Racter sends several prompts for each reply, and most of them ask for an answer in a fixed shape that memory is built from, so an edit that reads well can stop a character from remembering, with nothing on screen that says why. Notes reach the same steps and cannot break them. Rejected: **a separate setting for reply style**, which would be a Note with fewer words to choose from. Rejected: **always keeping what a Note said before**, which would leave every typo and dropped idea in the prompt.

## Pinned memories

Some things a character must not forget, and only the player knows which. In **Memory**, choose **Remember this** on a fact or episode to pin it for the selected character. Mark the entry **Pinned** and show it first in its existing list, with Edit, Unpin, and Remove. Show each entry once. Keeping the pin on the entry lets the player correct a detail in the same place they found it. A separate list of instructions would duplicate [Notes](#directions) and obscure who knows the fact.

- **From a message**, Remember this opens the proposed memory and the characters who heard it, the speaker included. Choose who should remember it and review the text before saving. Pin the corresponding episode for each, creating it if needed. To tell someone else, have it said to them or correct who heard the message first.
- **From Memory**, the player can also enter a fact directly and choose who knows it. Each character has an independent pin. Editing a pinned entry keeps it pinned. **Unpin** leaves the entry in Memory and restores ordinary recall and updates. **Remove** deletes the memory. Neither changes the message it came from.
- **At most 20 per character** in a branch, the same as Notes, because every pin is sent and paid for with every reply of that character. At the limit, pinning asks the player to unpin one first. Nothing is dropped silently.
- Before changing or deleting a message behind a pin, show each affected pin and its character. Let the player keep, edit, or remove each one. Kept or edited memories stand on their own if the message goes. Cancelling leaves the message and the pins untouched.

## Finding something in a story

A thousand messages in, scrolling is no way to find the night the ferry sank. **Past**, in the panel beside the story, has a box that finds words in everything said, as one types, ignoring case and accents. Matches in the open branch come first, and the others follow under their branch's name. Choosing one opens that message. The search runs in the browser and costs nothing.

**As seen by** narrows the list to what one character heard or said, with their private thought beside their own lines. It answers what somebody can and cannot know, and why they said what they said.

## What a story has cost

The details show what the story has cost, in all its branches, and what the last 20 replies averaged with their memory included: "$1.84 so far, about $0.02 a reply lately". It adds up what the provider reported and never guesses. Where the provider reported no price, it says how many replies are not counted. Texts drafted with the AI belong to no story and are left out, which it says.

## Drafting

Knowing what a scene or a person should be is one skill, and describing it well is another, and good replies depend on the second. So the model can write every long text in the app: a character's description, scenario, opening message, example dialogue, and each part of the personality; a persona's description; a new story's scenario, opening message, how its cast know each other, and its side characters; and the player's own messages, the next one and those already sent. It can also write a whole character or persona from an idea.

- **From what:** a wand beside the field starts it, in a story right next to Send. An empty field offers Draft, which writes from the rest of the form. A field with text in it offers Improve, which takes that text as the author's notes, keeps every fact in them, and writes in the language they are in.
- **Where:** in one dialog, the same for a single message and for a whole character. It shows what the draft answers, when it answers something, then the draft as it arrives, then what can be done with it. The first draft starts at once for a field. Creating a person from an idea asks for that idea first. The dialog opens on whatever it is given to write and to know, so another place to draft adds no other way of drafting.
- **After it:** a change in the author's own words, Shorter, Longer, or Another take writes a new version from the one in view, and the versions stay side by side to compare. What the author had written is the first of them. The field changes only on Use, which puts the version in view there, and that text is edited in the field like any other. Stop keeps the text received so far. A draft that fails says why, with every version still there.
- **Closing it:** Discard forgets the versions. Closing it any other way keeps them, and the draft being written, until the author leaves the page or changes the text they were written from, because the author paid for them and a press beside the dialog is easily an accident. The button then says Back to draft.
- **Use** fills the field. The player still presses Send and the author still presses Save. Requesting the draft sends the brief to the provider and can cost money.
- **The player's message** is drafted from what the player can see: the descriptions of the persona and the cast, the scenario, the side characters, and the last 30 messages, each cut to its last 2,000 characters. It follows the way the player's earlier messages are written. What the characters remember, feel, and think is left out, because a draft that used it would give it away. A message already sent is drafted from what came before it, never from what followed, and saving it rewrites memory as any edit does.
- **Which model:** use the branch’s model in a story, otherwise the [model preference](providers.md#models). With none chosen yet, an AI action asks for one before it starts. Rejected: a model for drafts alone, a second choice to explain before the first draft.
- A draft is one request, billed by the provider like a reply. The interface says so before the first request.
- The prompts ask for no kind of content and against none, as [Content](content.md#your-provider-your-rules) says of every prompt.

Rejected: **writing in the field itself**, which the first version of this spec chose so that the text is read where it will be used. It had no answer for a draft of several fields at once, it kept one version, so a worse second draft replaced a better first one, and every kind of field needed its own bar of choices. The dialog costs that place: it covers the page, so it shows what is being answered. Rejected: **editing the text in the dialog**, a second place to write in beside the field that Use fills.

## Screens

- **Home** shows the latest stories, with the most recent one enlarged and quoting where it stopped. Each shows its title, cast, and last activity, and opening it resumes there. A story is listed once, however many branches it has. The five navigation places are Home, Characters, Personas, Models, and Settings, so the phone never needs more than five bottom tabs. The tabs leave during play. The wide sidebar includes search, **New story**, and the eight most recent stories. Mark the current destination. Ctrl+K or Command+K finds a story, character, or screen. An empty Home shows the steps for connecting a key, making a character, and starting a story, marking those done. Home also carries the [backup reminder](#keeping-stories-safe).
- **New story** offers the [three starts](modalities.md#three-starts) once there is more than one to offer. Until then it opens the setup for Chat.
- **Scenarios** are listed where a story starts, by title, with the cast and premise of each, to start from, edit, or delete.
- **Characters** shows portraits. Each page has New story, the stories they are in, the personality, and Edit. The editor asks for name and description first. Opening details stay folded until used.
- **Personas:** every persona, with how many stories it plays in, to create, edit, delete, and choose the default.
- **Models:** the tested models first, then every other, with a page for each, as [Providers](providers.md#what-racter-knows-about-a-model) describes.
- **Settings:** the provider key, as [Providers](providers.md#keys) describes, a link to the account's credits at the provider, the light or dark theme as a picture of each, the default persona with a way to the others, how often to be reminded of a backup, and the notice about where everything is stored, which also says whether the browser agreed to keep it, with [export and import](#export-and-import) in it.

A record that cannot be read is left out of its list, and the screen that would list it says how many there are. A story that cannot be read can still be deleted, with a confirmation. Rejected: deleting an unreadable character or persona automatically, since a story may still use one and deleting it would break that story for good.

Each screen, story, and branch has its own path, so reloading or going back lands where the user was, as [Architecture](../architecture.md#routing) records.

## What the model sees

For each reply, the simulation draws from the character who is speaking, the persona and the names of the rest of the cast, whom it MUST NOT play, how the cast know one another, the side characters, the story's premise, the Notes in force, the character's own memory, and only the messages of the open branch that character heard. Other branches, choices not taken, and what other characters keep to themselves stay out of their requests. Which of these each step of the reply receives, and in what order, is [Simulation](simulation.md#a-reply)'s.

## What is stored

Everything stays in the browser that created it. Racter has no server and no account, so nothing is synced or recoverable anywhere else, and the only backup is one the user [exports](#export-and-import). Accounts that sync are planned, optional, and unable to read what they sync, as [Architecture](../architecture.md#accounts-sync-and-paid-use) records.

| What        | Where          | Contains                                                                                                                                                                                                                                                  |
| ----------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Characters  | IndexedDB      | Every field above, the picture as an image of at most 512 pixels on its longer side, and when it was created and edited.                                                                                                                                  |
| Personas    | IndexedDB      | Name, description, picture, and whether it is the default.                                                                                                                                                                                                |
| Scenarios   | IndexedDB      | Every field [above](#scenarios), and when it was created and edited.                                                                                                                                                                                      |
| Stories     | IndexedDB      | Title, persona, the premise it started from, the branch last open, and when it was created and last played.                                                                                                                                               |
| Branches    | IndexedDB      | Story, name, latest message, split point, when it was last played, and its settings: cast with who is set aside and since when each is there, how they know each other, side characters, Notes, model, and how much the characters talk among themselves. |
| Messages    | IndexedDB      | Story, the branch it was written on, the message before it, the reply it is a version of, if any, speaker, listeners, text, time, the speaker's thoughts, and the Notes it used up.                                                                       |
| Memory      | IndexedDB      | Each character's memory and state in each story, including pins, the messages it came from, and embeddings, as [Simulation](simulation.md#memory) describes.                                                                                              |
| Model use   | IndexedDB      | Model, cost, refusal, and time for each reply, draft, or memory update. A reply or memory update names its story by id. A draft names none.                                                                                                               |
| API key     | IndexedDB      | The provider's key and when it was added.                                                                                                                                                                                                                 |
| Preferences | `localStorage` | The preferred model for AI requests, the favorite models, how often to be reminded of a backup, and when the last one was made, as [Architecture](../architecture.md#storage) records.                                                                    |

A picture is scaled down in the browser before it is stored, because a phone photo is several megabytes and nobody needs that many pixels in a list.

Model use is what [the Models page](providers.md#what-racter-knows-about-a-model) counts from. It holds no text, and identifies a story only by id, so a deleted story takes its name with it. The counts and spending stay under "A deleted story". Rejected: deleting them with the story, which would make last month's spending shrink because a history was tidied away.

The only data that leaves the browser is a request to the user's provider, sent with the key. What the provider keeps, logs, or trains on is between the user and the provider, under the provider's terms.

The browser can delete all of it without asking Racter: clearing site data, a private window closing, or storage pressure on a phone. The interface says so in plain words in two places: always in Settings, with where the data lives and that there is no server to restore it from, and in one line when the first story starts. Racter asks the browser to keep its storage persistent (`navigator.storage.persist()`), which makes eviction less likely and is not a promise.

## Keeping stories safe

A story is lost for good when the browser drops it, and nothing warns of that beforehand. Three things lower the risk:

- **A backup reminder:** one line on Home when something was played since the last backup and that was over a week ago, or over a week since the first story when there was none. It offers **Download backup**, and **Later**, which waits another week. Settings can make it monthly or turn it off. Rejected: a reminder on a fixed day whether or not anything was played, which teaches people to dismiss it.
- **Installing:** Racter can be added to a phone's home screen or a computer's apps, as [Architecture](../architecture.md#installing) describes.
- **A notice in Safari:** Safari [deletes a site's data](https://webkit.org/tracking-prevention/) after seven days of use without a tap, click, or key press on that site. Apps on the Home Screen are exempt, and keep their data apart from Safari's. So on an iPhone or iPad, Racter says this before the first story, while there is nothing to move. Somebody with stories already is told to back up, install, and then import.

## Export and import

A story exists in one browser, and the browser may drop it. A file is the copy that does not depend on either.

- **One story,** from its menu: the story with all its branches, messages, and memory, and the cast and persona it uses.
- **Everything,** from Settings: every story, character, persona, and Scenario, the preferences, and the record of what each model did.
- **Never the key.** A file is made to be moved and shared, and a key in it would be spent by whoever finds it. All exports say that the key is left out, and that the file is not encrypted: anyone who has it can read the histories in it.
- **A record that cannot be read is left out,** and the export says how many were, so that one damaged message never stands between a player and a copy of the rest. Rejected: refusing to export until everything can be read, since the player can do nothing about it, and a damaged browser is when a copy is needed most.
- **The file is plain JSON,** with the records as they are stored. Rejected: compressing it, which would save a few megabytes on a file nobody sends often, and could no longer be opened and read without Racter.
- The vectors that search by meaning uses are left out, and computed again when the story opens, as [Simulation](simulation.md#recall) describes.
- **Importing** accepts these files, in Settings. The whole file is checked before anything is written, against a size limit and the same schemas as what is stored, and a file that fails says so and changes nothing. A picture must be held in the file itself: one at a web address would tell whoever owns the address when the file is opened. Check within the file that ids are unique, that every message, branch, and memory refers to one that is there, that no message comes before itself, and that speakers and listeners belong to the story. Nothing in a file can attach to a story already here. A file from before branches is read [as those stories are](branches.md#stories-from-before-branches).
- **The size limit is 100 MB,** about 150 stories of 300 messages each, and an export that would pass it makes no file: it says so, and to export the stories one at a time. Rejected: writing it anyway, which leaves the player with a backup that Racter refuses on the day it is needed.
- **An import never changes or deletes what is already there.** A record identical to one already stored is skipped, so importing the same file twice adds nothing. One that differs, such as an older copy of a story played further since, comes in beside it as a copy, and the player deletes the one they do not want. An imported story keeps the cast and persona it came with. Changing a character alone does not turn a story imported before into another one. Give a copy new ids throughout, in its branches, messages, listeners, Notes, and memory, and keep their order, since [a path is read in the order of its ids](branches.md#how-a-story-with-branches-is-read).
- **What a model did is never copied.** It happened once, so an import adds only what is not there, by its id. A copy would count the same spending twice.
- **The preferences and the default persona only fill in what is not chosen yet.** Rejected: taking them from the file, since the choice made in this browser is the later one.
- If the browser runs out of room, completed imports stay. Never show a partial story. Importing the file again brings in the rest.
- The notice about where everything is stored offers the export right there.

Rejected: an import that replaces what it finds, which turns restoring an old backup into losing the month since. Rejected: a file encrypted with a password, for now, since a forgotten password loses the backup at the moment it is needed.

## Contract

The [storage contract](../architecture.md#contracts) covers every implementation. Its conformance suite checks the following behavior.

- What goes in comes back equal, and changing a returned object does not change what is stored.
- Stories list most recently played first. Characters, personas, and Scenarios list by name.
- A branch's messages list in the order of its path, and its memory holds only what was written along that path. Reads never include another branch's messages or memory, or another story's, and memory can be listed for just one character.
- Storing a record with an id already stored replaces it.
- Deleting a story deletes the story first and its branches, messages, and memory after, so a failure in between leaves records no story points to, never a story with parts missing, as [Architecture](../architecture.md#storage) records. The suite cannot provoke that failure, so it does not test it.
- Deleting a branch deletes the messages and memory no other branch uses, and nothing else. Deleting a story's last branch is refused.
- Deleting a character who shares a story with others is refused, and so is deleting one a Scenario names. Any other delete removes its stories first, each as above, and the character last, so a failure in between leaves a character with fewer stories, never a story whose character is gone. Deleting again finishes the job.
- Deleting a persona that a story uses is refused.
- Changing or deleting a message discards the memory written after it on every path through it, keeps every other message, and respects [pinned memories](simulation.md#pinned-memories).
- Every list leaves out what cannot be read, and the ids left out are listed on their own. Reading never changes or deletes them, and an unreadable story can still be deleted.
- When a newer Racter wrote what is stored, every operation is refused and nothing changes, as [Architecture](../architecture.md#storage) describes. The suite can write neither a broken record nor a newer version through the contract, so the store's own tests cover this rule and the one before it.
- Deleting a story, Scenario, or character leaves the record of what its models did. Deleting a Scenario never deletes a story.
- Getting or deleting what does not exist is not an error.
