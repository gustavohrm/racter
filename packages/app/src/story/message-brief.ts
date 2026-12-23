import type { DraftBrief } from "../drafting";
import { USER } from "../stories/schema";
import type { Character, Message, Persona, Story } from "../stories/schema";

/** The latest messages are what the next one answers; the rest of a long story would only cost more to send. */
const MESSAGES_SENT = 30;
/** The end of a very long message says what is being answered. */
const MESSAGE_SENT_MAX = 2000;

/**
 * What the player's next message is drafted from: who is there, the scene, and what was just said.
 *
 * @remarks It has nothing the player cannot see being said. What the character remembers and thinks stays theirs.
 */
export function buildMessageBrief({
  story,
  character,
  persona,
  personaName,
  characterName,
  messages,
}: {
  story: Story;
  character: Character | undefined;
  persona: Persona | undefined;
  personaName: string;
  characterName: string;
  messages: readonly Message[];
}): DraftBrief {
  const log = messages.slice(-MESSAGES_SENT).map(({ author, text }) => {
    const said = text.length > MESSAGE_SENT_MAX ? `…${text.slice(-MESSAGE_SENT_MAX)}` : text;
    return `${author === USER ? personaName : characterName}: ${said}`;
  });
  return {
    kind: "message",
    facts: [
      { label: "The player's character, who you write as", text: `${personaName}\n${persona?.description ?? ""}` },
      { label: `${characterName}, who they talk to`, text: character?.description },
      { label: "How the story began", text: story.scenario },
      { label: "What was said last", text: log.join("\n\n") },
    ],
  };
}
