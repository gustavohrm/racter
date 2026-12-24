import type { Person } from "../stories/people";
import type { Story } from "../stories/schema";
import { Portrait } from "../ui/portrait";

/** The first page of a story: who is in it, what it is called, and the scene it starts in. */
export function StoryOpening({
  story,
  cast,
  heading,
}: {
  story: Story;
  cast: readonly Person[];
  /** The story's title, or the names that stand in for one. */
  heading: string;
}) {
  return (
    <div className="opening">
      <div className="opening-cast" data-count={cast.length}>
        {cast.map(({ id, picture, hue, name }) => (
          <div key={id} className="opening-frame">
            <Portrait picture={picture} hue={hue} name={name} characterId={cast.length === 1 ? id : undefined} />
          </div>
        ))}
      </div>
      {/* The heading above the story already says it; this is how the page looks, not another heading. */}
      <p className="opening-title" aria-hidden="true">
        {heading}
      </p>
      {story.scenario ? <p className="opening-scene">{story.scenario}</p> : null}
    </div>
  );
}
