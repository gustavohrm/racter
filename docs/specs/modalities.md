---
status: APPROVED
last_updated: 2026-12-30
scope: Starting a Chat or Story, writing and following scenes, branching a Timeline, reusing material and presenting the next action.
---

# Chat and Story

On Home, a person can start a chat with someone they like or write a story with scenes and choices. Both can lead to the same moment. Mara holds out a letter. The player can answer in their own words, choose what to do with the letter, or simply read what happens next. The person writing that scene decides which actions are available.

| What the user wants                      | Where to start                                  | What they get                                                            |
| ---------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| “I want to talk to Mara.”                | **New chat**                                    | An open conversation with one character or several.                      |
| “I want to write two endings.”           | **New story**                                   | A **Story**, the plan the author can edit and replay.                    |
| “I like that setup. Let me start fresh.” | **New chat** or **New story** on a **Scenario** | The same premise, people and opening conditions, with no played history. |
| “I want to pick up where I left off.”    | **Resume** on a **Timeline**                    | One run, including the choices made, conversations and memories so far.  |

Chat is also a scene a Story can use. Both paths create Timelines when played. Starting with one character never locks out another. Splitting by cast size would make adding a character a conversion. Keeping one conversation screen for everything would make an author type a message just to introduce a narrator or advance to an ending. Separate history formats would make it hard to keep Mara’s memories when stepping out of the plot to talk to her.

## Starting a Chat

**New chat** opens the character picker. **New chat** on a character already has that person selected. Show who the player is and which model will answer beside **Start chat**. Use the default persona and [model preference](providers.md#models) when available. Ask for the first persona’s name and optional description in place. If a character, key or model is missing, show the missing step and keep the setup on return.

A player can start immediately with those selections. **Use scenario** fills the [setup](stories.md#scenarios) from one they saved. Keep the optional title, premise, opening, cast details and Notes folded until needed. Make it clear when a change is just for this start. An empty Chat title uses the first few cast names. Explain that each additional reply costs another set of requests where the player chooses how much the cast talks.

Starting creates a fresh Timeline. If there is an opening, show it as the chosen character’s first line and wait for the player. Otherwise the player can type or ask a character to open. Only an explicit request starts generation. [Playing a Timeline](stories.md#playing-a-timeline) describes the message controls. No outline, format picker or Timeline naming step interrupts this path.

## Writing a Story

**New story** opens an editable first scene. Start by writing prose or choose **Use scenario**. A title can be entered in place. The outline sits beside the text on a wide screen. On a phone, **Outline** opens the list and returns to the same paragraph when closed. Keep **Save** and **Start story** within reach. Show unsaved changes, keep the draft on a failed save and warn before leaving with changes.

**Add scene** after the current scene offers the five actions below in plain words. A new scene follows the current one and keeps the previous destination as its own next scene where applicable. When adding a choice, write an option and choose **New scene** or an existing destination by title. Show each route indented under its option. If both lead to the same ending, show the shared ending once and a link to it on the other route. The author need never draw a graph.

The first scene is the entry point. Links use stable scene identities, so renaming or moving a scene in the list cannot change an outcome. Show incoming links before removal and the resulting route before changing a link. Allow an unfinished outline to be saved. Before starting, point to the first missing entry, blank passage, empty choice, missing destination or route with no way to finish or chat freely. Link straight to the field to fix. A loop with an exit is safe because each transition takes a player action.

**Start story** creates a Timeline. **Resume** continues one. **Start again** makes another from the beginning with fresh memory. Show previous runs by name, last scene and last activity under the Story. A selected option advances that run. It never silently creates another run.

A Timeline keeps immutable Story outline and Scenario snapshots from the moment it starts. Editing a Story or Scenario affects new Timelines. An existing Timeline remains playable against its saved outline, even when the author changes or deletes a later scene. The Story page says which revision a run uses and offers **Start again with the latest outline** as a deliberate action. This costs storage, but it keeps an old ending and an exported run recoverable.

## Scenes

| Add scene     | What the author supplies                                                                                              | What the reader sees and does                                                                                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Passage**   | Narration, dialogue or prose, who witnessed it and the next scene.                                                    | Read a continuous column of text, then **Continue**. No reply is expected.                                                                                                                                                               |
| **Choice**    | A prompt, labeled options, each linked to a destination, and the audience for the outcome.                            | Pick a labeled option. Record only the selected outcome in the Timeline. The audience defaults to people present and can be reader-only or a chosen subset. To allow free input, the author links **Do something else** to an Open chat. |
| **Open chat** | Who is present, any scene Notes and an optional next scene.                                                           | Type freely. With several characters, **Continue chat** lets the cast speak again. **Resume story** follows the named next scene when there is one. Without a return point, the conversation can continue indefinitely.                  |
| **Time skip** | A time such as “Three months later”, the new place, who is there, optional account of the interval and a destination. | See the time and place between scenes and read what changed. **Continue** advances. A model mentioning next winter cannot move the clock or change the route.                                                                            |
| **End**       | An ending, optionally with closing words.                                                                             | Read the ending, return to the library, start again or branch at an earlier point. Reopening preserves the ending.                                                                                                                       |

For a private passage or Choice outcome, the author chooses the audience beside the text. Show the names before saving, including a reader-only option. A Choice records the action the reader chose and its audience as an Event before moving to the destination. Unchosen options and destination titles stay out of character knowledge. A time skip sets the new context for those present. It never simulates months of conversations, forgives a grudge by itself or informs an absent character of the interval.

For example, write “The last train whistles.” Add **Burn the letter** leading to a Passage about ashes, and **Deliver it** leading to an Open chat with Mara. Link both routes to **Three months later** at the station. The player who delivers it can spend an hour talking to Mara and choose **Resume story** when ready. Both readers reach the same station. Only one has that conversation in their history. To guarantee a particular line after delivery, put it in a Passage on that route. A [Note](stories.md#directions) can steer an improvised line but cannot guarantee its wording.

## Branching a Timeline

**Branch from here** is on each kept message and reached scene, including a choice in the history. Show a short excerpt and where the branch will begin. A message, scene visit or passage includes that item. Branching at a choice offers the options again, before the previous answer. This is how someone who burned the letter can try delivering it. No one has to delete the first ending.

- **Continue the story** follows the authored route from that point. In a Chat it keeps the conversation and its return point. Offer it only where there is an authored route to follow.
- **Chat freely** opens the cast picker with the people present selected. Choose just Mara and confirm **Start chat**. The new Timeline appears in Chats with a link back to its origin. This is a standalone conversation. To improvise and return to the plot on the same run, use an Open chat with a return point in the outline.

Show the new run immediately with an editable suggested name. The original remains available where it was. The new Timeline owns an independent copy through the selected point. Keep the persona, model, event audiences, state, applicable Notes and each character’s memories as of that point. [Older conversations](stories.md#upgrading-conversations) may need the player to confirm the cast. Omit later additions and corrections. A one-reply Note consumed after the fork is still available in the branch. People left out are set aside. They cannot answer or hear the private chat, and bringing one back restores only their own knowledge. Story and scene Notes stop applying outside their scope. No historical generation or billing is repeated to make a branch. If memory was behind at the fork, it stays marked behind.

A link to a parent is for navigation. Removing the parent must leave the branch usable. If saving fails, keep the source open at the selected point with a way to retry. Never present a partial branch as a saved Timeline.

## Reusing what worked

- **Save as scenario** starts a fresh setup draft. **Improve scenario** proposes edits to a selected setup. Show what will carry over, particularly anything that everybody in a new cast will see. Never copy a private conversation, pinned memory or hidden Note into a public premise automatically.
- **Add to story** lets the player select an exchange, choose a new or existing Story and place it as a Passage. Show the text and audience for review. The exchange remains in its Timeline. A saved Passage becomes part of the plan. **Duplicate story** copies the plan without its played histories.
- Start any of these by hand. [Drafting](stories.md#drafting) can suggest an outline, passage, options, time skip or revised setup. Show selected source material before asking the model. Review the result, edit it and save explicitly. An AI reply alone never rewrites the plan.

Writing by hand, saving, starting, reading and branching an authored route require no key, model, persona or AI character. An author can write Mara’s dialogue as prose. Reading a Passage, choosing an option, advancing a Time skip and reaching an End make no provider requests, including for automatic memory.

Entering an Open chat preserves the reader’s place. Show any missing steps beside the composer. Let the reader use **Resume story** when available even if they never send a line. Ask for the missing Chat setup when the reader requests a reply. Drafting and automatic memory updates also need a provider and model. Explain the cost before generation. Keep the scene and choices through setup, including a provider sign-in redirect. Offer setup before typing when a connection is missing. Cancelling leaves the reader at the same scene. Connecting alone never sends a message or advances the plot.

## Presentation

The current scene determines the controls. Keep the reading position, speaker and available action together. Leave the composer out of fixed passages and let long options wrap in full. Preserve the reader’s place on reload. A slow reply shows who is thinking and a reachable Stop. Keep Resume story distinct from Continue chat, and let a reply finish or stop before leaving its scene. Never advance on a failed request or a double tap.

Every action works by keyboard and touch, including branching and reordering without dragging. Move focus to the new scene heading on advance, return it to the invoking control on cancellation, and announce errors where the user can recover. Keyboard focus alone never chooses an outcome. A phone keyboard cannot cover Send, Stop or the editor’s save action.

A visual novel can later show a speaker, portrait and background for a passage. A kinetic reader could advance passages automatically, pausing for any input. A book can stay in prose until the same choice. Video could accompany a scene. None needs its own copy of a Timeline. Guessing a format from generated text risks changing the available actions mid-conversation.

## Scope

The first implementation is text only. Conditional scripting, inventory, hidden variables, model-selected transitions, a graph editor, publishing, collaboration, kinetic playback, visual staging, generated images, voice and video stay outside it. One authored link per outcome is enough to guarantee where a major choice goes.

## Acceptance examples

The user journeys below are observable in the interface. [Tests](tests.md) describes the coverage for the underlying contracts. Script the provider so tests can inspect exactly which Events entered a request.

1. From Home, pick one character, accept the defaults and send a message. Add a second character later. Neither action asks for an outline. A failed reply keeps the player’s text and retry produces one answer.
2. Start both ways from one Scenario. Improve its opening, discard the suggestion and then save an edit. Only a fresh start gets the new opening. Adding an exchange to a Story requires review and leaves its source conversation untouched.
3. Build the station example using the outline. Check both choices, the free-text route, return from Chat and a shared ending. Reload at the choice, during the conversation and at the ending. Reach each point once and never generate a reply on reload.
4. Branch before the answer and take the other route. Branch again from a private message and chat with Mara alone. Another character who returns later must have neither Mara’s private messages nor a memory, summary or tool result derived from them. Rename and delete the original. Both branches must still open.
5. Pin a fact for Mara with **Remember this** in Memory. Add an ongoing Note and a one-reply Note for her. Make Recall miss and Reflect disagree. The fact must still reach her next reply exactly once per applicable step. Fail, retry and regenerate the reply. Check when the one-reply Note is consumed and that another character receives none of Mara’s private guidance or facts.
6. Use Remember this on a private Event for Mara. Only witnesses can be selected. Edit the pinned episode and confirm it still appears once. Branch before and after the pin. Unpin in the later branch and verify the episode remains available to ordinary recall. The original stays pinned and the earlier branch has no pin. Delete the original source Event and check the options to keep, edit or remove the memory.
7. Upgrade an older library and import its backup twice. Compare messages, Notes, memory, pin state, audiences, spending and existing links. Interrupt a branch write, run out of storage during import and race two tabs choosing different outcomes. No partial Timeline or duplicate charge may appear.
8. With only a keyboard and then on a phone, create a choice with long labels, fix a broken destination, read the scene, branch and return. Check focus, readable wrapping, visible actions, preserved drafts and recovery after a failed save.

9. Pause an old tab’s save after its format check and start the upgrade in another tab. Release the save after the first copy, or while the upgrade waits for it. Repeat with a write outside the conversation lock and interrupt conversion before publication. After retry, every successful write must appear exactly once, a rejected save must report failure, and no tab may see a partial library. A new write from the old version must fail.

10. In a fresh browser, write and finish a two-ending Story and read an imported one without a cast, persona, model or key. Assert zero provider requests. In a mixed Story, reach an Open chat and resume the plot without generating. On replay, cancel setup and then complete sign-in. Recover the same visit each time. Send explicitly and check that only one reply starts.
11. Pause an old tab’s save after its format check and start the upgrade in another tab. Release the save after the first copy, or while the upgrade waits for it. Repeat with a write outside the conversation lock and interrupt conversion before publication. After retry, every successful write must appear exactly once, a rejected save must report failure, and no tab may see a partial library. A new write from the old version must fail.
12. In a fresh browser, write and finish a two-ending Story and read an imported one without a cast, persona, model or key. Assert zero provider requests. In a mixed Story, reach an Open chat and resume the plot without generating. On replay, cancel setup and then complete sign-in. Recover the same visit each time. Send explicitly and check that only one reply starts.
