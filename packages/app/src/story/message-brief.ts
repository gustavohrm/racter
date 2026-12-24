import type { DraftBrief } from "../drafting";
import type { Person } from "../stories/people";
import { USER } from "../stories/schema";
import type { Character, Message, Persona, Story } from "../stories/schema";

/** The latest messages are what the next one answers; the rest of a long story would only cost more to send. */
const MESSAGES_SENT = 30;
/** The end of a very long message says what is being answered. */
const MESSAGE_SENT_MAX = 2000;

/**
 * What the player's next message is drafted from: who is there, the scene, and what was just said.
 *
 * @remarks It has nothing the player cannot see being said. What the characters remember and think stays theirs.
 */
export function buildMessageBrief({
  story,
  cast,
  persona,
  personOf,
  messages,
}: {
  story: Story;
  /** The characters who take part now. */
  cast: readonly Character[];
  persona: Persona | undefined;
  /** Who an id in the story stands for. */
  personOf: (id: string) => Person;
  messages: readonly Message[];
}): DraftBrief {
  const log = messages.slice(-MESSAGES_SENT).map(({ author, text }) => {
    const said = text.length > MESSAGE_SENT_MAX ? `…${text.slice(-MESSAGE_SENT_MAX)}` : text;
    return `${personOf(author).name}: ${said}`;
  });
  return {
    kind: "message",
    facts: [
      {
        label: "The player's character, who you write as",
        text: `${personOf(USER).name}\n${persona?.description ?? ""}`,
      },
      ...cast.map(({ name, description }) => ({ label: `${name}, who they talk to`, text: description })),
      { label: "How the story began", text: story.scenario },
      { label: "Side characters", text: story.sideCharacters },
      { label: "What was said last", text: log.join("\n\n") },
    ],
  };
}
