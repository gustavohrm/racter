import { Portrait } from "./portrait";

/** More faces than this in one frame are too small to know. */
const FACES_MAX = 4;

/** The portraits of those in a story, sharing one frame: one fills it, and several stand side by side. */
export function PortraitGroup({
  people,
}: {
  people: readonly { id: string; picture: string | undefined; hue: number | undefined; name: string }[];
}) {
  const faces = people.slice(0, FACES_MAX);
  if (faces.length === 1) {
    const [{ id, picture, hue, name }] = faces as [(typeof faces)[number]];
    return <Portrait picture={picture} hue={hue} name={name} characterId={id} />;
  }
  return (
    <span className="portrait-group">
      {faces.map(({ id, picture, hue, name }) => (
        <Portrait key={id} picture={picture} hue={hue} name={name} />
      ))}
    </span>
  );
}
