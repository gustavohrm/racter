import { useCallback } from "react";
import type { ReactNode } from "react";
import { useParams } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Character } from "../stories/schema";
import { CastArt } from "../ui/art";
import { Empty } from "../ui/empty";
import { ErrorAlert } from "../ui/error-alert";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { CharacterEditor } from "./character-editor";
import { CharacterProfile } from "./character-profile";

/** The page about a character, at `/characters/:characterId`: who they are, their stories, and a new one. */
export function CharacterPage() {
  return <WithCharacter>{(character) => <CharacterProfile character={character} />}</WithCharacter>;
}

/** The editor: blank at `/characters/new`, and with a saved character at `/characters/:characterId/edit`. */
export function CharacterEditorPage() {
  const { characterId } = useParams();
  return characterId ? (
    <WithCharacter>{(character) => <CharacterEditor key={character.id} character={character} />}</WithCharacter>
  ) : (
    <CharacterEditor character={undefined} />
  );
}

/** Reads the character the address names, and says so when there is none. */
function WithCharacter({ children }: { children: (character: Character) => ReactNode }) {
  const t = useT();
  const { characterId = "" } = useParams();
  const { storage } = useServices();
  const load = useCallback(() => storage.characters.get(characterId), [storage, characterId]);
  const [character, reload] = useResource(load);

  if (character.status === "failed") {
    return (
      <div className="page">
        <ErrorAlert message={character.message} onRetry={reload} />
      </div>
    );
  }
  if (character.status === "loading") {
    return <Loading />;
  }
  if (!character.value) {
    return (
      <div className="page">
        <title>{`${t("characters.notFoundTitle")} · ${t("brand.name")}`}</title>
        <Empty art={<CastArt />} title={t("characters.notFoundTitle")} text={t("characters.notFound")}>
          <Link className="btn primary" to="/characters">
            {t("characters.backToList")}
          </Link>
        </Empty>
      </div>
    );
  }
  return children(character.value);
}
