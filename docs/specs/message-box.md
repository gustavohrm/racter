---
status: APPROVED
last_updated: 2027-01-01
scope: What the box under a story does: Act, Tell, and Direct, who hears what is written there, and the narrator.
---

# The message box

The box under a story does one of three things: speak as somebody, add narration, or ask for something to happen. All three stay visible, and it remembers the one used last in each story, since few people would find two of them behind a menu.

|            | What the player writes                             | What goes into the story     |
| ---------- | -------------------------------------------------- | ---------------------------- |
| **Act**    | "You kept it. All this time."                      | That line, as the persona's. |
| **Tell**   | "The lamp goes out."                               | That sentence, as narration. |
| **Direct** | "the letter changes hands without anyone noticing" | What the AI writes from it.  |

The AI never writes the persona's words, actions, or thoughts in Chat or Play. In a book, [the author decides](write.md#the-authors-own-character) whether it may.

## Act

Act speaks as the persona, and is all a chat needs: the characters answer and then [go on among themselves](simulation.md#who-speaks), so the player never has to steer anyone into speaking to them.

Another name can be picked beside the box, from the characters on hand. What is written is then that character's line, word for word. They remember having said it, and [Reflect](simulation.md#a-reply) works out what it did to them, since no appraisal came before it. The box goes back to the persona after one line, so that the next message is not said by the wrong person.

## Tell

Tell adds narration, word for word. Everyone on hand witnesses it, and the characters answer it as they would a line. Who witnessed it can be changed before sending and after, down to nobody, for something only the reader should know: "Downstairs, someone is already cutting the rope." A passage nobody witnessed is in no character's requests and starts no round.

## Direct

Direct asks for one thing to happen now, and the AI writes it. A [Note](notes.md) steers every reply until it is removed.

- It is in force for the round it starts. [Turn](simulation.md#who-speaks) picks who can bring it about: one of the characters, or [the narrator](#the-narrator) for what no character does, such as a storm. Each step reads it where it reads the Notes, and it carries the same weight.
- The bounds on feelings hold, as [for a Note](simulation.md#directions). "She forgives him" starts to mend a grudge and does not erase it.
- What the player typed is kept with the first message it produced, and can be read there. It is never shown as part of the story, and no character remembers having been told.
- Another version of that message follows it again. If the round fails before a message, the text is back in the box.

## The narrator

The narrator writes short passages of what anyone present could see or hear: the weather turning, a stranger coming in, a door. It is not a character. It has no memory and no feelings, and runs no step but the writing.

It is sent the premise, the side characters, the latest messages that everyone on hand heard, and the Notes that apply to everyone. It is never sent what a character thinks, hides, or heard alone, so it has no secret to give away. It never writes a line, a decision, or a feeling for a character or the persona.

- In Chat, it writes only when Direct calls for it.
- In [Play](play.md#narration), Turn can also pick it, as it picks a character.
- In [Write](write.md#writing-a-scene) there is none, because the writer narrates.

Rejected: **letting a character's reply carry the narration**, the only way when the narrator is missing. Mara's message would then describe a room she has left, in her voice. Rejected: **giving the narrator the whole story**, which would let it hint at better things and would put every secret in front of the one voice that speaks to everybody.

## What is stored

A message records whose voice it is, the persona's, a character's, or the narrator's, and whether the player or the model wrote it. The first message a direction produced holds the direction's text.
