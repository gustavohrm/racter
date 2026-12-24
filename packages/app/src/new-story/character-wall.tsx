import { useEffect, useRef } from "react";

import { useT } from "../i18n";
import type { Character } from "../stories/schema";
import { Link } from "../ui/link";
import { Portrait } from "../ui/portrait";

/** Who the story is with: a row of portraits, of which some are picked, and the way to make another. */
export function CharacterWall({
  characters,
  value,
  joinable,
  onToggle,
}: {
  characters: readonly Character[];
  /** Who is picked, by id. */
  value: readonly string[];
  /** Who can still be picked. */
  joinable: readonly Character[];
  onToggle: (characterId: string) => void;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);

  // On a phone the row scrolls, and the one the story is with may start out of sight.
  useEffect(() => {
    const card = row.current?.querySelector<HTMLElement>("input:checked")?.parentElement;
    if (row.current && card) {
      row.current.scrollLeft = card.offsetLeft - (row.current.clientWidth - card.clientWidth) / 2;
    }
  }, []);

  return (
    <fieldset className="cast">
      <legend className="visually-hidden">{t("newStory.characters")}</legend>
      <div ref={row} className="cast-row">
        {characters.map((character) => (
          <label key={character.id} className="cast-card">
            <input
              type="checkbox"
              className="cover-input"
              value={character.id}
              checked={value.includes(character.id)}
              disabled={!value.includes(character.id) && !joinable.includes(character)}
              onChange={() => {
                onToggle(character.id);
              }}
            />
            <span className="cast-frame">
              <Portrait picture={character.picture} hue={character.hue} name={character.name} />
            </span>
            <span className="cast-name">{character.name}</span>
          </label>
        ))}
        <Link className="cast-card cast-new" to="/characters/new">
          <span className="cast-frame">
            <i className="ic-phosphor-plus" aria-hidden="true" />
          </span>
          <span className="cast-name">{t("characters.new")}</span>
        </Link>
      </div>
    </fieldset>
  );
}
