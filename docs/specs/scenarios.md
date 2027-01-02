---
status: APPROVED
last_updated: 2027-01-01
scope: Saved setups for starting a story: what one holds, what starting from it copies, and how one is made from a story.
---

# Scenarios

A Scenario is a setup worth starting from more than once. It holds a title, premise, setting, default cast, how the cast know one another, side characters, suggested persona, opening, and reusable [Notes](notes.md). A character's default scenario text and opening message are starting suggestions. They fill in the setup when that character is the first one picked. Changing the first character never overwrites text the player has changed.

Starting a story copies the chosen setup. Editing or deleting a Scenario changes future starts and no story already begun. The copy keeps the starting text and refers to the people by id, so correcting the spelling of a character's name still reaches their next reply. A Scenario contains no memories and nothing that was said.

**Save as scenario**, in a story's menu, starts a draft from that story's setup. It shows what will carry over, particularly anything that everybody in a new cast will see. A conversation, a pinned memory, or a Note for one character is never copied into a premise automatically.

Scenarios are listed where a story starts, by title, with the cast and premise of each, to start from, edit, or delete. With none saved, nothing about them shows there. One is edited on its own page, `/scenarios/:scenarioId`.

A character that a Scenario names cannot be deleted until the Scenario names somebody else, and the refusal lists those Scenarios. The same holds for a persona. Otherwise, a setup somebody saved would open with a hole in it.
