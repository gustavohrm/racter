---
status: APPROVED
last_updated: 2027-01-01
scope: Play, a story as a visual novel: how it reads, narration, choices and going back to them, and what stays hidden from the player.
---

# Play

In Play the story is a visual novel with the player in it. Each character decides for themselves, exactly as in [a reply](simulation.md#a-reply), and every character's lines are written from that character's mind alone. What Play adds is narration, choices, and keeping what people hide out of sight.

## How it reads

A line shows its speaker's picture and name. Narration stands between lines, without a picture. The story scrolls, as in Chat, so what was said is always a scroll away. A round has the same limit as [in Chat](simulation.md#who-speaks), and narration counts toward it.

Rejected: **one line at a time on a full page**, as most visual novels do. Without pictures of scenes it is a mostly empty page with a button on it.

## Narration

[The narrator](message-box.md#the-narrator) sets the scene and carries what no character does. Turn picks it where it would pick a character, never twice in a row, and never as the whole answer to something the player said to somebody. Because of it, Turn also runs in a story with one character.

## Choices

At a moment that calls for a decision, the page offers 2 to 4 things the persona could do, such as burning the letter or delivering it, and the box stays there for the player's own answer. Nothing is offered when nothing is at stake.

- **When:** once the round ends, one small request judges whether the moment calls for a decision, and writes the options when it does. It can be set to offer them when it matters, which is the default, after every round, or never. **What could I do?** beside the box asks for them at any time.
- **From what:** the persona's description, the latest messages the persona witnessed, and the Notes that apply to everyone. It is not sent what the characters think or hide, so an option can never give away that Mara is lying.
- **Each is one action or line,** of at most 200 characters, and what would follow is never described. Options that lead to the same thing are one option, and the instruction asks for ones that differ in what they risk.
- **Picking one** puts it into the story as the persona's message, word for word, and a round starts. The player can write instead, which clears them. If the request fails, no choices show and the story goes on.

**Going back.** The options stay on the message they came after. One that was picked is marked, and pressing it goes to the branch it led to. Pressing another starts a [branch](branches.md#branches) from there, so what happened the first time is still there. That is how small decisions come to matter: each branch has its own memories and feelings from there on.

Two branches never meet again. Rejected: **choices mapped out in advance**, which can guarantee where a choice leads and let two routes meet, and asks the author to write every route before anyone can play one. With them go conditions, inventories, hidden variables, and a graph editor. Rejected: **marking a choice as important**, which tells the player what to think of it.

## What stays hidden

What a character feels and thinks is off until the player turns on **Show what characters feel and think**, in the Story tab. Until then:

- Details shows a character's picture, description, and how the others know them, without the Now, Memory, and Thoughts tabs.
- A reply [does not say what it changed](branches.md#versions-of-a-reply), and [As seen by](past.md) leaves thoughts out.
- The [co-writer](co-writer.md#secrets) asks first.
- Remembering something [from a message](pinned-memories.md) still works, since the player read the message.

Notices that need an answer, such as memory being behind, show either way, without saying what the memory holds.

## What is stored

The options are stored on the message they came after, and a message that came from one names it. How often to offer them, and whether thoughts show, are settings of the branch.
