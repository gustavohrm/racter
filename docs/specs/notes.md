---
status: APPROVED
last_updated: 2027-01-01
scope: Notes: what one is, who and how long it applies to, changing and removing one, and how many a story holds.
---

# Notes

A Note says how a story should be played. It is written in the user's own words and never seen by the characters. Examples include "when her brother comes up, she gets sad", "shorter replies, more banter", and "nobody mentions the war yet". A Note steers replies without writing the character's lines.

- It belongs to one branch of a story, or to a Scenario, whose Notes are copied into a story when it starts. It can apply to everyone or one character, and it stays in force until the user removes it or applies it to the next reply only. The scope is shown where the note is edited.
- One for the next reply only goes with the first reply that is kept, or with the first from the character it is for, so a reply that failed does not use it up and one that was stopped halfway does. Another version of that reply plays by it once more: the user asked for another take, not for less.
- **Add note** is beside the composer and in the details. It shows the target and duration before saving. At most 20 Notes can be active together, each up to 500 characters, because each goes with every applicable reply. At the limit, adding one asks the user to shorten the list. A Note is never left out in silence.
- **Changing one** offers two things. **Replace** is the default: the old text is gone, as if it had never been there, for one that was wrong or worded badly. **Keep how it was** is for one that was right and stopped being: "she gets sad when her brother comes up" becomes "she has moved on and can talk about him", and the character is played from both, the old one as no longer true, so she plays as somebody who got over it. Removing one offers the same. Kept versions are listed under the Note, or as no longer true when it was removed, and each can be deleted. A Note keeps its last 20 versions, and its owner keeps the last 20 removed Notes. One for the next reply only has nothing to keep.
- The editor uses an example to distinguish the tools. “Her brother died” belongs in the story. “When someone mentions her brother, let her fall quiet” is a Note. A continuing Note stays in force even if the character would otherwise move on.
- A Note says how to play from here on. Asking for one thing to happen now is [Direct](message-box.md#direct), in the message box.

The code and [Simulation](simulation.md#directions) call a Note a direction. What each step of a reply does with one is there.

Rejected: **an editable system prompt.** Racter sends several prompts for each reply, and most of them ask for an answer in a fixed shape that memory is built from, so an edit that reads well can stop a character from remembering, with nothing on screen that says why. Notes reach the same steps and cannot break them. Rejected: **a separate setting for reply style**, which would be a Note with fewer words to choose from. Rejected: **always keeping what a Note said before**, which would leave every typo and dropped idea in the prompt.
