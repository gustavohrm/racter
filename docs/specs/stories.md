---
status: APPROVED
last_updated: 2026-12-24
scope: Characters, personas, stories and their casts, directions, the screens that create, play, list, and delete them, what the model is sent, what Racter stores and where, and how it is exported.
---

# Stories

Racter is you and one or more characters. Three things make it up:

- A **character** is who the model plays: a definition, saved once and used by as many stories as you like.
- A **persona** is who you play, saved the same way.
- A **story** is one run of a cast, one character or several, with a persona: the conversation, and everything each character comes to remember, feel, and believe in it, as [Simulation](simulation.md) describes.

A character is who someone is when a story starts; a story is what happened. That split is why memory, emotions, and opinions about you belong to the story, never to the character: Mara can fall for you in one story and despise you in another, and neither leaks into the other. Something that changes her inside one story, such as getting married, is that story's memory, not an edit to her definition.

There is one kind of story. A cast of one is a story with one character in it, and another can walk in at message two hundred. The universes, pictures, and voices the [roadmap](../roadmap.md) plans are added to this kind of story. Rejected: **two modes, one to one and one to many**, which asks somebody to choose before they know, strands a story in the mode it began in, and has everything built twice.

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
- The personality is drafted by the model from the description when the character is saved, and shown for the author to correct. Writing a character stays writing a description; the structure is there for the model, and the author has the last word on it. Drafting it needs a connected key, so creating a character does too, as playing does; without one, the editor points to Settings. It runs on the model a new story would start with, as [Providers](providers.md#models) describes; with none chosen yet, the editor asks for one first, and that choice is then the model the next new story starts with. Rejected: a model of Racter's choosing, which would bill the user for a model they never picked.
- Editing a character reaches every story that uses it, from the next reply. What happened inside a story is that story's memory, so an edit fixes who the character is without rewriting anyone's history.
- Deleting a character deletes every story where it is the whole cast, after one confirmation that names the character and says how many stories go with it. It cannot be undone. A character who shares a story with others cannot be deleted; the confirmation lists those stories instead, to delete them first, because losing one character must never delete the others' story.

Rejected: **a copy of the character in each story**, which the first version of this spec had. Reusing a character meant typing it again, a typo fixed in one story stayed in the others, and a cast and a character library need characters that exist on their own.

## Personas

A persona holds a name, a description, an optional picture, and an optional color, as a character does. You can keep several, and one is the default for new stories. The first persona saved is the default, since a story needs one and nobody has chosen yet; any other can be made the default when it is saved. Personas are managed on their own screen.

- A story's persona is chosen when it starts and does not change. Who you are is part of what happened; to change details, edit the persona.
- Editing a persona reaches every story that uses it, from the next reply.
- A persona that a story uses cannot be deleted. The confirmation lists those stories instead, to delete them first. Losing a persona must never delete a story.

## Stories

A story holds its cast, its persona, a title, a scenario, how the cast know each other, its side characters, its [directions](#directions), how much the characters talk among themselves, the model it plays on, its messages, and its memory.

- **Starting:** from a character, or from New story, which asks for one or more characters first. The persona is preselected with the default, and the scenario and opening message come prefilled from the first character picked, editable. With no persona yet, New story asks for a name and, optionally, a line about the player, and saves them as the first persona when the story starts, so nobody is sent to another screen halfway. The title is optional; left empty, it is the name of the character, or the names of the first few. The model is prefilled with the one the last story used, as [Providers](providers.md#models) describes.
- **How they know each other:** with two or more characters, a text that says what anyone can see of each and what they are to one another, such as "Ana and Mara are sisters who have not spoken since the funeral". The model drafts it from the descriptions for the author to correct. It is all a character is told about the others, so nothing in it can be a secret, and the draft is asked to leave secrets out.
- **Side characters** are whoever turns up without being one of the characters: the barman, a sister on the phone. They are a text of a line or so each, written when the story starts or at any point from the Story tab, in a story of one character or of several. They have no mind of their own: whoever is speaking voices them, they never speak first, and they remember nothing. Every character reads the text, so nothing in it can be a secret, and the page says so. Somebody who starts to matter, with a memory, secrets, or opinions, becomes a character and joins the cast. They start with no memories, so what they already know goes in their description, and their line goes from the side characters.
- **The cast** has at most 8 characters, no two with the same name as each other or as the persona, since names are how the model tells them apart. A character can be added at any time, from the Story tab, with a line on how the others know them. None can be removed, because the others remember them. One who has left for good, or died, is set aside: they never speak until the user brings them back.
- **The opening:** the opening message, when there is one, is the first message of the character it came from, or of another the user picks, and the user writes next. Without one, the user writes first or asks the character to open the scene.
- A story's `updatedAt` moves with every message, so the most recently played story is on top.

Rejected: **side characters in the scenario alone**, which is fixed once a story starts, so somebody who turns up later has nowhere to go. Rejected: **characters marked as main or side in each story.** A character of the cast who only listens costs nothing until they speak, and the scene already decides who speaks, so the mark would mean something only with a second, cheaper kind of character that has less memory and thought to build and keep working.

## Playing

- A story opens on its first page: the portraits of the cast, the title, and the scenario. After it, messages show oldest first, the user's and the character's set apart at a glance: the characters' as prose on the page, the user's in a shape of their own. With two or more characters, each message carries the name and picture of who speaks, and one that not everybody heard says who did.
- What can be done to a message shows when the message is pointed at or focused, or tapped on a touch screen, and always on the latest reply.
- Text typed and not sent is kept when the user leaves the story and comes back, until the page closes. It is not stored.
- Messages are Markdown. Text between single asterisks, such as `*closes the door*`, is an action or narration, and shows as one. A message is text a model wrote, so only what is safe to show is shown, as [Security](../guidelines/security.md#foreign-script) requires:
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
  - How much they talk among themselves is set per story: one answer each time, a few, or a lot. The page a story starts from says that each message costs a reply.
- Any message can be edited or deleted, who heard it corrected, and the latest reply regenerated, which replaces it, by the same character or by another. Deleting always asks first, since it cannot be undone. The characters' memory is then rebuilt from that message on, as [Simulation](simulation.md#memory) describes, so they remember the story as it now reads. Rebuilding runs a reflection for each reply after the change, which costs requests on a change far back in a long story, so a change with replies after it first says how many replies will be reflected again, and a delete with none after it says only that the message goes. Who heard a message is corrected while editing it, and a message that somebody in the story missed says who heard it. Rejected: **a button for it under every message**, an ear nobody could read, for a correction that is rarely needed.
- The story's details panel, closed by default, has four tabs, because one list of everything put the scene and the mood, which change with each reply, a long scroll away from the facts. With two or more characters, it shows one at a time, picked at its top, and opens on the one who spoke last:
  - **Now:** the mood, the relationship with each person, the grudges, the scene, and the open intentions. A grudge says what it began after, and pressing that shows the message in the story. While one is held or softened, the panel says what it does and that time alone does not end it.
  - **Memory:** the facts, the beliefs, the episodes, newest first, and the summary, with a search by words once there are more than a dozen.
  - **Thoughts:** the character's last appraisal, what was recalled for it, and the directions it followed.
  - **Story:** the directions, the cast, how they know each other, how much they talk among themselves, the side characters, the model the story plays on, the scenario, and the persona.
- Each entry of the character's memory and state, as [Simulation](simulation.md#what-the-user-sees) describes, has its correction and, where it can be removed, its delete. The panel says that an entry is used from the next reply on, and that a correction does not change a reply already written.
- When a reflection did not finish, the story says that the character's memory is behind and offers to catch up, which costs requests. When the embedding model cannot be loaded, it says that recall falls back to matching words, as [Simulation](simulation.md#recall) describes. When the model could not update the summary of the story so far, it says so, and that the summary is tried again in a few replies, as [Simulation](simulation.md#memory) describes.

## Directions

A direction is a note about how the story should be played, written in the user's own words and never seen by the characters: "when her brother comes up, she gets sad", "shorter replies, more banter", "nobody mentions the war yet". It is the way to steer a story without writing the character's lines, and it covers how replies are written as well as what characters do.

- It is for everyone or for one character, and stays in force until the user removes it, or for the next reply only, such as "have her leave now". Which of the two is set when it is added.
- One for the next reply only goes with the first reply that is kept, or with the first from the character it is for, so a reply that failed does not use it up and one that was stopped halfway does. Writing that reply again plays by it once more: the user asked for another take, not for less.
- It is added from a button under the message box or from the Story tab, at any point, and is used from the next reply on. A story holds at most 20 in force, of at most 500 characters each, since each is sent with every reply.
- **Changing one** offers two things. **Replace** is the default: the old text is gone, as if it had never been there, for one that was wrong or worded badly. **Keep how it was** is for one that was right and stopped being: "she gets sad when her brother comes up" becomes "she has moved on and can talk about him", and the simulation is told both, the old one as no longer true, so she plays as somebody who got over it. Removing one offers the same. Kept versions are listed under the direction, or as no longer true when it was removed, and each can be deleted. A direction keeps its last 20, and a story the last 20 it removed. One for the next reply only has nothing to keep.
- **A direction is not an event.** That her brother died belongs in the story, where she and whoever else was there remember it; a direction only says how she takes it. The editor says so. A direction also holds until it is changed: a character told to be sad does not get over it by herself, and one without that direction can.
- Directions belong to the story, so the same character plays free of them in another. They are not tied to a message, so editing or deleting one leaves them as they are.

Rejected: **an editable system prompt.** Racter sends several prompts for each reply, and most of them ask for an answer in a fixed shape that memory is built from, so an edit that reads well can stop a character from remembering, with nothing on screen that says why. Directions reach the same steps and cannot break them. Rejected: **a separate setting for reply style**, which would be a direction with fewer words to choose from. Rejected: **always keeping what a direction said before**, which would leave every typo and dropped idea in the prompt.

## Drafting

Knowing what a scene or a person should be is one skill, and describing it well is another, and good replies depend on the second. So the model can write every long text in the app: a character's description, scenario, opening message, example dialogue, and each part of the personality; a persona's description; a new story's scenario, opening message, how its cast know each other, and its side characters; and the player's own messages, the next one and those already sent. It can also write a whole character or persona from an idea.

- **From what:** a wand beside the field starts it, in a story right next to Send. An empty field offers Draft, which writes from the rest of the form. A field with text in it offers Improve, which takes that text as the author's notes, keeps every fact in them, and writes in the language they are in.
- **Where:** in one dialog, the same for a single message and for a whole character. It shows what the draft answers, when it answers something, then the draft as it arrives, then what can be done with it. The first draft starts at once, except for a character or a persona, which asks for the idea first. The dialog opens on whatever it is given to write and to know, so another place to draft adds no other way of drafting.
- **After it:** a change in the author's own words, Shorter, Longer, or Another take writes a new version from the one in view, and the versions stay side by side to compare. What the author had written is the first of them. The field changes only on Use, which puts the version in view there, and that text is edited in the field like any other. Stop keeps the text received so far. A draft that fails says why, with every version still there.
- **Closing it:** Discard forgets the versions. Closing it any other way keeps them, and the draft being written, until the author leaves the page or changes the text they were written from, because the author paid for them and a press beside the dialog is easily an accident. The button then says Back to draft.
- **Nothing is sent or saved by a draft.** The player presses Send, and the author presses Save.
- **The player's message** is drafted from what the player can see: the descriptions of the persona and the cast, the scenario, the side characters, and the last 30 messages, each cut to its last 2,000 characters. It follows the way the player's earlier messages are written. What the characters remember, feel, and think is left out, because a draft that used it would give it away. A message already sent is drafted from what came before it, never from what followed, and saving it rewrites memory as any edit does.
- **Which model:** in a story, the one the story plays on; anywhere else, the one the next new story starts with. With none chosen yet, the dialog asks for one, as the personality does. Rejected: a model for drafts alone, a second choice to explain before the first draft.
- A draft is one request, billed by the provider like a reply. The interface says so where a story starts.
- The prompts ask for no kind of content and against none, as [Content](content.md#your-provider-your-rules) says of every prompt.

Rejected: **writing in the field itself**, which the first version of this spec chose so that the text is read where it will be used. It had no answer for a draft of several fields at once, it kept one version, so a worse second draft replaced a better first one, and every kind of field needed its own bar of choices. The dialog costs that place: it covers the page, so it shows what is being answered. Rejected: **editing the text in the dialog**, a second place to write in beside the field that Use fills.

## Screens

- **Around every screen:** the five places, Stories, Characters, Personas, Models, and Settings. On a wide screen they are one list in a sidebar, under the name with the search and New story beside it, and over the eight stories played last, so changing stories is one press. The place the user is in is always marked, and a story that is not among those eight marks Stories; on a phone they are tabs at the bottom, which leave while a story plays. Ctrl+K, or Command+K on a Mac, opens a search that goes to any story, character, or screen.
- **Stories,** the first screen: stories, most recently played first, each with its title, the names and pictures of its cast, and when it was last played. The latest one is large and quotes the message it stopped at. Opening one resumes it where it stopped. Empty, it shows what comes before a first story, in order, with what is done marked: connecting a key, making a character, starting the story. Each story can be deleted from its menu, after a confirmation that says its messages and everything its characters remembered go with it, and that it cannot be undone.
- **Characters:** every character, as portraits. Each has a page of its own, with who they are, their stories, their personality, and New story, and an editor behind Edit. The editor asks for a name and a description first; how stories start is optional, and stays folded until it is opened or has something in it.
- **A story:** the conversation, with the details panel.
- **Personas:** every persona, with how many stories it plays in, to create, edit, and delete, and to choose the default.
- **Models:** the tested models first, then every other, with a page for each, as [Providers](providers.md#what-racter-knows-about-a-model) describes.
- **Settings:** the provider key, as [Providers](providers.md#keys) describes, a link to the account's credits at the provider, the light or dark theme as a picture of each, the default persona with a way to the others, and the notice about where everything is stored, which also says whether the browser agreed to keep it, with [export and import](#export-and-import) in it.

A record that cannot be read is left out of its list, and the screen that would list it says how many there are: Stories, Characters, Personas, and Models each for their own, and a story for its messages and memory. Stories offers to delete the ones it cannot read, after a confirmation, because a story owns everything under it and nothing depends on it. Rejected: the same offer for characters and personas, since a story may still use one, and deleting it would break that story for good.

Each screen and each story has its own path, so reloading or going back lands where the user was, as [Architecture](../architecture.md#routing) records.

## What the model sees

For each reply, the model is sent the character who is speaking, the persona and the names of the rest of the cast, whom it MUST NOT play, how the cast know each other, the side characters, the story's scenario and directions, the character's own memory, and the messages that character heard. Which of these each step of the reply receives, and in what order, is [Simulation](simulation.md#a-reply)'s.

## What is stored

Everything stays in the browser that created it. Racter has no server and no account, so nothing is synced or recoverable anywhere else, and the only backup is one the user [exports](#export-and-import). Accounts that sync are planned, optional, and unable to read what they sync, as [Architecture](../architecture.md#accounts-sync-and-paid-use) records.

| What        | Where          | Contains                                                                                                                                                                                                                                      |
| ----------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Characters  | IndexedDB      | Every field above, the picture as an image of at most 512 pixels on its longer side, and when it was created and edited.                                                                                                                      |
| Personas    | IndexedDB      | Name, description, picture, and whether it is the default.                                                                                                                                                                                    |
| Stories     | IndexedDB      | Title, scenario, the cast and persona it uses, how the cast know each other, the side characters, the directions with their kept versions, how much the characters talk among themselves, the model, and when it was created and last played. |
| Messages    | IndexedDB      | The story it belongs to, who wrote it, which characters heard it, its text, the directions it used up, and when.                                                                                                                              |
| Model use   | IndexedDB      | For each reply, draft, and memory update: the model, when, what it cost, the story's id, and whether it was refused.                                                                                                                          |
| Memory      | IndexedDB      | Each character's memory and state in each story, with their embeddings, as [Simulation](simulation.md#memory) describes.                                                                                                                      |
| API key     | IndexedDB      | The provider's key and when it was added.                                                                                                                                                                                                     |
| Preferences | `localStorage` | The model for the next new story and the favorite models, as [Architecture](../architecture.md#storage) records.                                                                                                                              |

A picture is scaled down in the browser before it is stored, because a phone photo is several megabytes and nobody needs that many pixels in a list.

Model use is what [the Models page](providers.md#what-racter-knows-about-a-model) counts from. It holds no text, and names a story only by its id, so a story that is deleted takes its name with it: the counts and the spending stay, under "A deleted story". Rejected: deleting them with the story, which would make last month's spending shrink because a story was tidied away.

The only data that leaves the browser is a request to the user's provider, sent with the key. What the provider keeps, logs, or trains on is between the user and the provider, under the provider's terms.

The browser can delete all of it without asking Racter: clearing site data, a private window closing, or storage pressure on a phone. The interface says so in plain words in two places: always in Settings, with where the data lives and that there is no server to restore it from, and in one line under Start on the first new story. Racter asks the browser to keep its storage persistent (`navigator.storage.persist()`), which makes eviction less likely and is not a promise.

Until 2026-12-22 the notice was also a card inside the first story, shown until it was dismissed. It stood between the player and the scene at the moment the story had to win them over, and said again what the page before it had just said.

## Export and import

A story exists in one browser, and the browser may drop it. A file is the copy that does not depend on either.

- **One story,** from its menu: the story, its messages and memory, and the cast and persona it uses, so it plays on in another browser as it was.
- **Everything,** from Settings: every character, persona, and story, the preferences, and the record of what each model did.
- **Never the key.** A file is made to be moved and shared, and a key in it would be spent by whoever finds it. Both exports say that the key is left out, and that the file is not encrypted: anyone who has it can read the stories in it.
- **A record that cannot be read is left out,** and the export says how many were, so that one damaged message never stands between a player and a copy of the rest. Rejected: refusing to export until everything can be read, since the player can do nothing about it, and a damaged browser is when a copy is needed most.
- **The file is plain JSON,** with the records as they are stored. Rejected: compressing it, which would save a few megabytes on a file nobody sends often, and could no longer be opened and read without Racter.
- The vectors that search by meaning uses are left out, and computed again when the story opens, as [Simulation](simulation.md#recall) describes.
- **Importing** takes either file, in Settings. The whole file is checked before anything is written, against a size limit and the same schemas as what is stored, and a file that fails says so and changes nothing. A picture must be held in the file itself: one at a web address would tell whoever owns the address when the story is opened. A file from an older version of Racter is upgraded first, as [Architecture](../architecture.md#storage) describes.
- **The size limit is 100 MB,** about 150 stories of 300 messages each, and an export that would pass it makes no file: it says so, and to export the stories one at a time. Rejected: writing it anyway, which leaves the player with a backup that Racter refuses on the day it is needed.
- **An import never changes or deletes what is already there.** A record identical to one already stored is skipped, so importing the same file twice adds nothing. One that differs, such as an older copy of a story played further since, comes in beside it as a copy, and the player deletes the one they do not want. An imported story keeps the cast and persona it came with, copied or not. A story whose character was only edited since is the same story, and is skipped.
- **What a model did is never copied.** It happened once, so an import adds only what is not there, by its id. A copy would count the same spending twice.
- **The preferences and the default persona only fill in what is not chosen yet.** Rejected: taking them from the file, since the choice made in this browser is the later one.
- When the browser runs out of room halfway, what came in stays, never a story in part, and importing the file again brings in the rest.
- The notice about where everything is stored offers the export right there.

Rejected: an import that replaces what it finds, which turns restoring an old backup into losing the month since. Rejected: a file encrypted with a password, for now, since a forgotten password loses the backup at the moment it is needed.

## Contract

The storage contract, designed with the first story feature as [Architecture](../architecture.md#contracts) records, is the interface to everything above, and its conformance suite tests these rules for every implementation:

- What goes in comes back equal, and changing a returned object does not change what is stored.
- Stories list most recently played first; characters and personas by name.
- A story's messages list oldest first, ties broken by id, and never include another story's. The same holds for its memory, which also lists for one character without the others'.
- Storing a record with an id already stored replaces it.
- Deleting a story deletes the story first and its messages and memory after, so a failure in between leaves records no story points to, never a story with parts missing, as [Architecture](../architecture.md#storage) records; the suite cannot provoke that failure, so it does not test it.
- Deleting a character who shares a story with others is refused. Any other deletes its stories first, each as above, and the character last, so a failure in between leaves a character with fewer stories, never a story whose character is gone. Deleting again finishes the job.
- Deleting a persona that a story uses is refused.
- Deleting a message deletes the memory versions written from it on, and leaves the story's other messages alone.
- Every list leaves out what cannot be read, and the ids left out are listed on their own. Reading never changes or deletes them, and a story that cannot be read can still be deleted.
- When a newer Racter wrote what is stored, every operation is refused and nothing changes, as [Architecture](../architecture.md#storage) describes. The suite can write neither a broken record nor a newer version through the contract, so the store's own tests cover this rule and the one before it.
- Deleting a story or a character leaves the record of what its models did.
- Getting or deleting what does not exist is not an error.
