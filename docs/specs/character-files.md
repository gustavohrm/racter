---
status: APPROVED
last_updated: 2027-01-01
scope: Moving one character in and out: Racter's own file, character cards from other apps, what an import leaves out, and the characters that come with Racter.
---

# Character files

One character can be saved as a file and brought into another browser, and characters written for other roleplay apps can be brought in. Nobody has to start from a blank page either, because two come with Racter.

## Exporting a character

**Export**, on a character's page, makes a JSON file with every field of [the character](characters.md#characters), the personality and picture included. It holds no story, no memory, and no key.

Rejected: **writing character cards for other apps.** A card has no place for the personality, which is what Racter plays from, so the character would come out of it as somebody else.

## Importing one

**Import**, on the Characters page, takes a Racter character file or a [character card](https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md), version 2 or 3, as JSON or as the PNG picture it is usually shared in. Nothing is saved yet: the result opens in the character editor, filled in, for the author to read and save. A card's personality is then [drafted](characters.md#characters) from its description, as for any new character.

| On the card                                                                           | In Racter                         |
| ------------------------------------------------------------------------------------- | --------------------------------- |
| Name                                                                                  | Name.                             |
| Description and personality                                                           | Description, one after the other. |
| Scenario                                                                              | Default scenario.                 |
| First message                                                                         | Opening message.                  |
| Example messages                                                                      | Example dialogue.                 |
| The picture the card is in                                                            | Picture, scaled down.             |
| System prompt, instructions after the chat, lorebook, other greetings, other pictures | Left out.                         |

- **What was left out is said,** in the editor, with a way to copy it. A system prompt there would compete with [Racter's own steps](notes.md), and a lorebook is a kind of memory that Racter keeps in another way.
- **`{{char}}`** and its variants become the character's name. **`{{user}}`** stays as it is, and is read as the persona's name in each story, in this character or any other.
- **The file is not trusted.** It is at most 20 MB, checked before anything is shown, and a text longer than its field holds is cut with a notice. Nothing in it is run, and no address in it is fetched: a picture at a web address would tell its owner who opened the card. A card with both versions in it is read as version 3.
- **Importing the same character twice** makes two. Racter cannot know which one the author wants to keep.

Rejected: **`.charx` files**, a zip archive that few cards come in, and a format to unpack and defend against.

## Characters that come with Racter

Two characters come with Racter, both adults, with their personality written. One is easy to talk to from the first line, and the other has to be won over, so that what sets Racter apart shows within a few minutes. They are offered on Home and Characters while the library is empty: **Meet** one adds it, with a picture, an opening message, and a scene to start in.

From then on it is the player's own, to edit, export, or delete. A new version of Racter never changes it, and a deleted one does not come back. They are files in the format above, written and played by the maintainer before they ship.
