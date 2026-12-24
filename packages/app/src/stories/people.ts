import { t } from "../i18n";
import { USER } from "./schema";
import type { Character, Persona } from "./schema";

/** Somebody in a story as the screen shows them, whether or not their record is still there. */
export interface Person {
  /** A character's id, or {@link USER}. */
  id: string;
  name: string;
  picture: string | undefined;
  hue: number | undefined;
}

/** Finds who an id in a story stands for: the player's persona, or a character. */
export function createPeople(
  persona: Persona | undefined,
  characters: ReadonlyMap<string, Character>,
): (id: string) => Person {
  return (id) => {
    const known = id === USER ? persona : characters.get(id);
    return {
      id,
      name: known?.name ?? (id === USER ? t("story.unknownPersona") : t("home.unknownCharacter")),
      picture: known?.picture,
      hue: known?.hue,
    };
  };
}
