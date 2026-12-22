import type { Character, Story } from "../stories/schema";
import { Portrait } from "../ui/portrait";

/** The first page of a story: whose it is, what it is called, and the scene it starts in. */
export function StoryOpening({
  story,
  character,
  name,
}: {
  story: Story;
  character: Character | undefined;
  name: string;
}) {
  return (
    <div className="opening">
      <div className="opening-frame">
        <Portrait picture={character?.picture} hue={character?.hue} name={name} characterId={character?.id} />
      </div>
      {/* The heading above the story already says it; this is how the page looks, not another heading. */}
      <p className="opening-title" aria-hidden="true">
        {story.title || name}
      </p>
      {story.scenario ? <p className="opening-scene">{story.scenario}</p> : null}
    </div>
  );
}
