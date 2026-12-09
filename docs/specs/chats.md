---
status: APPROVED
last_updated: 2026-12-09
scope: Creating, playing, listing, and deleting chats, what the model is sent for each reply, and what Racter stores and where.
---

# Chats

A chat is one story: a scenario, a character the model plays, a character the user plays, and every message between them. Chats are independent; nothing one character learns leaks into another chat, which is more discretion than most people manage.

## Creating a chat

A new chat asks for:

- **Scenario:** where and when the story starts, and what is going on. Free text.
- **The character:** a name and a persona, the description the model plays from: personality, background, how they talk.
- **The user's character:** a name and a persona, which can be as short as a role in the scenario.
- **Title:** optional. Left empty, it is the character's name.
- **Provider and model:** prefilled with the ones the last chat used, and switchable later, as [Providers](providers.md#models) describes.

All but the title are required. Once the chat is created, the user either writes the first message or asks the character to open the scene.

## Playing

- Messages show oldest first, the user's and the character's set apart at a glance.
- Messages are Markdown. Text between single asterisks, such as `*closes the door*`, is an action or narration, and shows as one.
- Sending a message streams the character's reply, as [Providers](providers.md#replies) describes, including stopping a reply and retrying a failed one.
- A chat's `updatedAt` moves with every message, so the chat list keeps the most recent story on top.

## The chat list

- Lists every chat, most recently played first, with its title, the character's name, and when it was last played.
- Opening a chat resumes it where it stopped.
- Deleting a chat deletes its messages with it, after a confirmation that names the chat. It cannot be undone; there is no trash, no archive, and no backup on a server, because there is no server.

## What the model sees

For each reply, Racter sends the model, in order:

1. A system message that sets up the roleplay: the scenario, the character's name and persona, which the model plays, and the user's character's name and persona, which it MUST NOT play.
2. The chat's messages, oldest first: the user's as `user`, the character's as `assistant`.

When the chat is longer than the model's context window, the oldest messages are left out of the prompt, never the system message. They stay in the chat; the model just stops seeing them, which is where its memory problems come from. Remembering the story beyond the window is [Context](context.md)'s job, planned after the first release.

## What is stored

Everything stays in the browser that created it. Racter has no server and no account, so nothing is synced, backed up, or recoverable anywhere else.

| What        | Where          | Contains                                                                                                |
| ----------- | -------------- | ------------------------------------------------------------------------------------------------------- |
| Chats       | IndexedDB      | Title, scenario, both characters, provider and model, and when it was created and last played.          |
| Messages    | IndexedDB      | The chat it belongs to, who wrote it, its text, and when.                                               |
| API keys    | IndexedDB      | The provider, the label, the key, and when it was added.                                                |
| Preferences | `localStorage` | The active key for each provider, the provider and model for the next new chat, and interface settings. |

The only data that leaves the browser is a request to the user's chosen provider: the prompt above, sent with the key. What the provider keeps, logs, or trains on is between the user and the provider, under the provider's terms.

The browser can delete all of it without asking Racter: clearing site data, a private window closing, or storage pressure on a phone. The interface says so where it matters, in plain words: on the first chat, and in Settings, next to the keys. Racter asks the browser to keep its storage persistent (`navigator.storage.persist()`), which makes eviction less likely and is not a promise.

Exporting and importing chats is planned, as the [roadmap](../roadmap.md) records. Until then, a chat lives exactly as long as the browser's storage does.

## Contract

The storage contract, designed with the first chat feature as [Architecture](../architecture.md#contracts) records, is the interface to everything above, and its conformance suite tests these rules for every implementation:

- What goes in comes back equal, and changing a returned object does not change what is stored.
- Chats list most recently played first; keys list oldest first.
- A chat's messages list oldest first, ties broken by id, and never include another chat's.
- Storing a record with an id already stored replaces it.
- Deleting a chat deletes its messages with it and leaves other chats alone. It deletes the messages first and the chat last, so a failure in between leaves messages no chat points to, never a chat with messages missing, as [Architecture](../architecture.md#storage) records; the suite cannot provoke that failure, so it does not test it.
- Getting or deleting what does not exist is not an error.
