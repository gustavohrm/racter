import { Avatar } from "./avatar";

/** More faces than this overlap into a row that says no more than their names do. */
const FACES_MAX = 4;

/** The faces of those in a story, one over the edge of the next. One alone can turn into its portrait. */
export function AvatarGroup({
  people,
}: {
  people: readonly { id: string; picture: string | undefined; hue: number | undefined; name: string }[];
}) {
  return (
    <span className="avatar-group">
      {people.slice(0, FACES_MAX).map(({ id, picture, hue, name }) => (
        <Avatar
          key={id}
          picture={picture}
          hue={hue}
          name={name}
          size="sm"
          characterId={people.length === 1 ? id : undefined}
        />
      ))}
    </span>
  );
}
