---
status: APPROVED
last_updated: 2027-01-01
scope: What a character and a persona hold, how each is written, and what editing or deleting one does to the stories that use it.
---

# Characters and personas

A **character** is who the model plays, and a **persona** is who you play. Both are saved once and used in many stories. What happens in a story stays in it: memory, feelings, and opinions belong to the [story](stories.md), so Mara can fall for you in one and despise you in another, and neither knows of the other.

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

- A character can start from an idea: a sentence from the author, from which the model writes the name, the description, the scenario, the opening message, and the example dialogue, and then the personality. What the author has already filled in stays as it is, and the personality is drafted once the author accepts the rest. [Drafting](drafting.md) has the rest. A new persona can start from an idea in the same way.
- The personality is drafted by the model from the description when the character is saved, and shown for the author to correct. Writing a character stays writing a description; the structure is there for the model, and the author has the last word on it. Creating a character for AI play needs a connected key to draft the personality. Without one, the character editor points to Settings. It uses the [preferred model](providers.md#models). With none chosen yet, the editor asks for one first and keeps that choice as the default. Rejected: a model of Racter's choosing, which would bill the user for a model they never picked.
- Editing a character reaches every story that uses it, from the next reply. What happened inside a story is that story's memory, so an edit fixes who the character is without rewriting anyone's history.
- Deleting a character removes every story where it is the whole cast, after one confirmation that names the character and says how many stories go with it. It cannot be undone. If the character shares any story with others, the whole deletion is refused, and those stories are listed. Setting everyone else aside still counts as a shared cast.

Rejected: **a copy of the character in each story.** Reusing a character would mean typing it again, a typo fixed in one story would stay in the others, and a cast needs characters that exist on their own.

## Personas

A persona holds a name, a description, an optional picture, and an optional color, as a character does. You can keep several, and one is the default for new stories. The first persona saved is the default. Any other can be made the default when it is saved. Personas are managed on their own screen.

- A story's persona is chosen at the start and does not change. Only [a book](write.md#the-authors-own-character) can start without one, and be given one later. Who you are is part of what happened; to change details, edit the persona.
- Editing a persona reaches every story that uses it, from the next reply.
- A persona that a story uses cannot be deleted. The confirmation lists those stories. Losing a persona must never delete a story.
