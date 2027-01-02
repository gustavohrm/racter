---
status: APPROVED
last_updated: 2027-01-02
scope: What a story is, the three ways to tell one, starting and playing it, the panel beside it, what it cost, the screens, what the model sees, what is stored and where, and the storage contract.
---

# Stories

A **story** is what happens between a [persona](characters.md#personas) and one or more [characters](characters.md#characters): everything said, and what each character remembers and feels because of it. This document owns the story itself: the ways to tell one, starting it, the page it is played on, and the records that let someone resume on another day or in another browser.

## What a story holds

A story has a title, a persona, the premise it started from, and one or more [branches](branches.md). Each branch has its own cast, Notes, model, and course of events, as [the table there](branches.md#branches) lists.

Everything kept in a story is a **message**: a character's reply, the player's own line, a passage of narration, a scene of a book, or a choice taken. A message records whose voice it is and which characters heard it.

## Three ways to tell one

Somebody can talk with Mara for a year, write a book about her, or play through a night in which she hands them a letter and waits to see what they do. All three are the same story underneath, so a chat can become a book without starting again.

| Way                   | What it is for                                                           | What the page reads like                                                                      | Who writes                                                                                      |
| --------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Chat**              | Talking with one character or several, for as long as it stays fun.      | One message per character, and the player's own.                                              | Each character writes their own message. The player is their persona.                           |
| **[Write](write.md)** | A book: a beginning, chapters, and an end, or a serial that never stops. | Prose in chapters.                                                                            | One writer turns what the characters decide into prose, under the author's direction.           |
| **[Play](play.md)**   | A visual novel with the player in it.                                    | Lines by character, with narration between them and choices at the moments that call for one. | Each character decides for themselves. The player picks a choice or answers in their own words. |

- All three share their characters, memory, branches, [Notes](notes.md), and [pinned memories](pinned-memories.md).
- The way is picked when a story starts and changed in the Story tab. It belongs to the open branch, so a chat can go on in one branch and become a book in another. Changing it changes how what comes next is written, and rewrites nothing: messages keep the form they were written in.
- No way limits how long a story gets, and none needs an ending.

Rejected: **an outline written by hand, with linked scenes, as what a story is.** It serves an author who plans every route, and leaves out the one who wants to write a book with the AI. It also makes a plan and its playthrough two kinds of record, which a chat cannot grow into. Rejected: **a separate kind of story for each way**, which makes turning a chat into a book a conversion, with memories to carry across. Rejected: **a switch that is always on screen**, which takes room in every story for something changed once, if ever.

## Starting a story

- Starting a story takes a way to tell it, a character, a persona, and a model. In Write the persona is optional. Each is filled in from the last choice or the default where there is one, so a player can start at once. What is missing is asked for in place, and the setup is kept on return, a provider sign-in included. The title, the premise, the opening, how the cast know each other, the side characters, and Notes stay folded until needed. An empty title uses the first few names of the cast. With several characters, say that each message costs a reply.
- If there is an opening, show it as the chosen character's first line and wait for the player. Otherwise the player can write first or ask a character to. Only an explicit request starts a reply.
- A story that is played moves to the front of the list. Opening it to reread leaves the order alone.

## Playing a story

- Opening a story resumes where it stopped, on the branch last open. Its beginning shows the title, the starting premise, and the cast. Messages appear oldest first. Character replies read as prose, and the player’s messages have their own shape. With several characters, each message names and pictures its speaker and says who heard it when someone missed it.
- What can be done to a message shows when the message is pointed at or focused, or tapped on a touch screen, and always on the latest reply.
- Text typed and not sent is kept when the user leaves the story and comes back, until the page closes. It is not stored.
- Everything in a story uses the same safe Markdown rendering. Text between single asterisks, such as `*closes the door*`, is an action or narration, and shows as one. A message is text a model wrote, so only what is safe to show is shown, as [Security](../guidelines/security.md#foreign-script) requires:
  - Raw HTML in a message is dropped, never rendered.
  - A link opens in a new tab, with `rel="noopener noreferrer"`, and an address with a scheme the renderer does not know, such as `javascript:`, is removed, so the link shows as its text.
  - An image is never loaded, since fetching it would send the user's address to whoever the model named. It shows as its description.
- The composer sends with Enter on a device with a keyboard, and Shift+Enter starts a new line. On a touch screen, Enter starts a new line and the Send button sends, because there is no Shift to reach for on a phone keyboard. Enter does not send while a text is being composed with an input method.
- The model's name stands under the message box and opens the list of models right there, so changing the model takes no trip to the details panel. The Story tab opens the same list, as [Providers](providers.md#models) describes. Beside the box stand [Act, Tell, and Direct](message-box.md).
- Sending a message runs the reply pipeline [Simulation](simulation.md#a-reply) describes, and streams the character's reply as [Providers](providers.md#replies) describes, including stopping a reply and retrying a failed one. While the steps before the reply run, the story shows which character is thinking.
- With two or more characters, several can answer in a row, as [Simulation](simulation.md#who-speaks) describes:
  - The user can write at any moment, and sending cuts in. Stop ends the round.
  - Continue, beside Send, lets the characters go on without the user writing.
  - Pressing a character's picture above the message box has that one answer next.
  - How much they talk among themselves is set per branch: one answer each time, a few, or a lot. The page a story starts from says that each message costs a reply.
- Any message can be edited or deleted, and who heard it corrected. When several branches hold it, [Changing a shared past](branches.md#changing-a-shared-past) applies. A reply can be [written again](branches.md#versions-of-a-reply), which keeps the one there was. Deleting always asks first, since it cannot be undone. The characters' memory is then rebuilt from that message on, as [Simulation](simulation.md#memory) describes, so they remember the story as it now reads. Rebuilding runs a reflection for each reply after the change, which costs requests on a change far back in a long story, so a change with replies after it first says how many replies will be reflected again, and a delete with none after it says only that the message goes. Who heard a message is corrected while editing it, and a message that somebody in the story missed says who heard it. Rejected: **a button for it under every message**, an ear nobody could read, for a correction that is rarely needed.

## The panel beside the story

One panel beside the story holds four things, one at a time: **Details**, the [co-writer](co-writer.md), [Past](past.md), and [Branches](branches.md#branches). It is closed by default. On a phone it fills the screen. One at a time is the cost of leaving the story readable next to it.

Details says what each character remembers and feels, and how the story is set up:

- With two or more characters, one shows at a time, picked at the top, and it opens on the one who spoke last. Four tabs keep the scene and the mood, which change with each reply, from being a long scroll away from the facts:
  - **Now:** the mood, the relationship with each person, the grudges, the scene, and the open intentions. A grudge says what it began after, and pressing that shows the message in the story. While one is held or softened, the panel says what it does and that time alone does not end it.
  - **Memory:** facts, beliefs, episodes and the summary. [Pinned memories](pinned-memories.md) come first, then the rest newest first, with a search by words once there are more than a dozen.
  - **Thoughts:** the character's last appraisal, what was recalled for it, and the Notes it followed.
  - **Story:** the Notes, the cast, how they know each other, how much they talk among themselves, the side characters, the model, the premise, the persona, and [what the story has cost](#what-a-story-has-cost).
- Each automatic entry of the character's memory and state, as [Simulation](simulation.md#what-the-user-sees) describes, has its correction and, where it can be removed, its delete. The panel says that an entry is used from the next reply on, and that a correction does not change a reply already written.
- When a reflection did not finish, the story says that the character's memory is behind and offers to catch up, which costs requests. When the embedding model cannot be loaded, it says that recall falls back to matching words, as [Simulation](simulation.md#recall) describes. When the model could not update the summary of the story so far, it says so, and that the summary is tried again in a few replies, as [Simulation](simulation.md#memory) describes.

## What a story has cost

The last thing in the Story tab is what the story has cost, in all its branches, and what the last 20 replies averaged with their memory included: "$2.77 so far", "About $0.08 a reply lately, memory included". It adds up what the provider reported and never guesses.

- **The total** is every charge for the story: replies, memory, and attempts that led to no reply, also those of messages and branches deleted since.
- **Lately** is the last 20 replies that have a price, with every memory update since the first of them, divided by the number of replies. Memory built again after a change far back falls in it too, so it can run high for a while. Under a cent it shows the first digit that counts, such as $0.004, because most replies cost less than a cent.
- **Where a price is missing**, it says how many replies are not counted in full. OpenRouter reports none for the request it was stopped in, so a stopped reply counts with the steps before it at most. A story that came in a file of its own brings no record of what its replies cost, and a copy of a story leaves their cost with the original, as [Backups](backups.md#export-and-import) describes. With no price at all it says "Not known", never $0.
- Texts drafted with the AI belong to no story and are left out, which it says.

## Screens

- **Home** shows the latest stories, with the most recent one enlarged and quoting where it stopped. Each shows its title, cast, and last activity, and opening it resumes there. A story is listed once, however many branches it has. The five navigation places are Home, Characters, Personas, Models, and Settings, so the phone never needs more than five bottom tabs. The tabs leave during play. The wide sidebar includes search, **New story**, and the eight most recent stories. The current destination is marked. Ctrl+K or Command+K finds a story, character, or screen. An empty Home shows the steps for connecting a key, making a character, and starting a story, marking those done. Home also carries the [backup reminder](backups.md#keeping-stories-safe).
- **New story** offers Chat, Write, and Play, each with a sentence on what it is for, and the [Scenarios](scenarios.md) saved so far. Choosing one opens its setup.
- **Characters** shows portraits. Each page has New story, the stories they are in, the personality, and Edit. The editor asks for name and description first. Opening details stay folded until used.
- **Personas:** every persona, with how many stories it plays in, to create, edit, delete, and choose the default.
- **Models:** the tested models first, then every other, with a page for each, as [Providers](providers.md#what-racter-knows-about-a-model) describes.
- **Settings:** the provider key, as [Providers](providers.md#keys) describes, a link to the account's credits at the provider, the light or dark theme as a picture of each, the default persona with a way to the others, how often to be reminded of a backup, and the notice about where everything is stored, which also says whether the browser agreed to keep it, with [export and import](backups.md#export-and-import) in it.

A record that cannot be read is left out of its list, and the screen that would list it says how many there are. A story that cannot be read can still be deleted, with a confirmation. Rejected: deleting an unreadable character or persona automatically, since a story may still use one and deleting it would break that story for good.

Each screen, story, and branch has its own path, so reloading or going back lands where the user was, as [Architecture](../architecture.md#routing) records.

## What the model sees

For each reply, a character's steps draw from the character who is speaking, the persona and the names of the rest of the cast, whom it MUST NOT play, how the cast know one another, the side characters, the story's premise, the Notes in force, the character's own memory, and only the messages of the open branch that character heard. Other branches, choices not taken, and what other characters keep to themselves stay out of their requests. The writer of a [book](write.md#writing-a-scene) and the [narrator](message-box.md#the-narrator) have rules of their own. Which of these each step of the reply receives, and in what order, is [Simulation](simulation.md#a-reply)'s.

## What is stored

Everything stays in the browser that created it. Racter has no server and no account, so nothing is synced or recoverable anywhere else, and the only backup is one the user [exports](backups.md#export-and-import).

| What                    | Where          | Contains                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Characters              | IndexedDB      | Every field of [a character](characters.md#characters), the picture as an image of at most 512 pixels on its longer side, and when it was created and edited.                                                                                                                                                                                                                                                                            |
| Personas                | IndexedDB      | Name, description, picture, and whether it is the default.                                                                                                                                                                                                                                                                                                                                                                               |
| Scenarios               | IndexedDB      | Every field of [a Scenario](scenarios.md), and when it was created and edited.                                                                                                                                                                                                                                                                                                                                                           |
| Stories                 | IndexedDB      | Title, persona, the premise it started from, the branch last open, and when it was created and last played.                                                                                                                                                                                                                                                                                                                              |
| Branches                | IndexedDB      | Story, name, latest message, split point, when it was last played, and its settings: how it is told, cast with who is set aside and since when each is there, how they know each other, side characters, Notes, the model and the second one, how much the characters talk among themselves, and, for a book, [the plan and how it reads](write.md#what-is-stored).                                                                      |
| Messages                | IndexedDB      | Story, the branch it was written on, the message before it, the reply it is a version of, if any, whose voice it is, whether the player or the model wrote it, listeners, text, time, the speaker's thoughts, and the Notes it used up. What [the message box](message-box.md#what-is-stored), [a scene](write.md#what-is-stored), [a choice](play.md#what-is-stored), and [a flashback](flashbacks.md#what-is-stored) add is with each. |
| Memory                  | IndexedDB      | Each character's memory and state in each story, including pins, the messages it came from, and embeddings, as [Simulation](simulation.md#memory) describes.                                                                                                                                                                                                                                                                             |
| The story's record      | IndexedDB      | What is true in a book, as [Write](write.md#the-storys-record) describes.                                                                                                                                                                                                                                                                                                                                                                |
| Talk with the co-writer | IndexedDB      | The questions, the answers, and the proposals, as [The co-writer](co-writer.md#what-is-stored) describes, and the [adaptations](exports.md#adaptations) it made.                                                                                                                                                                                                                                                                         |
| Model use               | IndexedDB      | Model, cost, refusal, and time for each reply, draft, or memory update. A reply or memory update names its story by id. A draft names none.                                                                                                                                                                                                                                                                                              |
| API key                 | IndexedDB      | The provider's key and when it was added.                                                                                                                                                                                                                                                                                                                                                                                                |
| Preferences             | `localStorage` | The preferred model for AI requests, the favorite models, how often to be reminded of a backup, and when the last one was made, as [Architecture](../architecture.md#storage) records.                                                                                                                                                                                                                                                   |

A picture is scaled down in the browser before it is stored, because a phone photo is several megabytes and nobody needs that many pixels in a list.

Model use is what [the Models page](providers.md#what-racter-knows-about-a-model) counts from. It holds no text, and identifies a story only by id, so a deleted story takes its name with it. The counts and spending stay under "A deleted story". Rejected: deleting them with the story, which would make last month's spending shrink because a history was tidied away.

The only data that leaves the browser is a request to the user's provider, sent with the key. What the provider keeps, logs, or trains on is between the user and the provider, under the provider's terms.

The browser can delete all of it without asking Racter: clearing site data, a private window closing, or storage pressure on a phone. The interface says so in plain words in two places: always in Settings, with where the data lives and that there is no server to restore it from, and in one line when the first story starts. Racter asks the browser to keep its storage persistent (`navigator.storage.persist()`), which makes eviction less likely and is not a promise.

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
- Changing or deleting a message discards the memory written after it on every path through it, keeps every other message, and respects [pinned memories](pinned-memories.md).
- Every list leaves out what cannot be read, and the ids left out are listed on their own. Reading never changes or deletes them, and an unreadable story can still be deleted.
- When a newer Racter wrote what is stored, every operation is refused and nothing changes, as [Architecture](../architecture.md#storage) describes. The suite can write neither a broken record nor a newer version through the contract, so the store's own tests cover this rule and the one before it.
- Deleting a story, Scenario, or character leaves the record of what its models did. Deleting a Scenario never deletes a story.
- Getting or deleting what does not exist is not an error.
