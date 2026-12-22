import { useCallback } from "react";
import { Link, useParams } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { CharacterEditor } from "./character-editor";

/**
 * A character's page: a blank editor at `/characters/new`, and at `/characters/:characterId` the editor
 * with the character's stories and the way to delete them.
 */
export function CharacterPage() {
  const { characterId } = useParams();
  return characterId ? <ExistingCharacter characterId={characterId} /> : <CharacterEditor character={undefined} />;
}

function ExistingCharacter({ characterId }: { characterId: string }) {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(() => storage.characters.get(characterId), [storage, characterId]);
  const [character, reload] = useResource(load);

  if (character.status === "failed") {
    return <ErrorAlert message={character.message} onRetry={reload} />;
  }
  if (character.status === "loading") {
    return <output>{t("common.loading")}</output>;
  }
  if (!character.value) {
    return (
      <div className="stack">
        <title>{`${t("characters.notFoundTitle")} · ${t("brand.name")}`}</title>
        <h1 className="text-title">{t("characters.notFoundTitle")}</h1>
        <p>{t("characters.notFound")}</p>
        <div>
          <Link className="btn" to="/characters">
            {t("characters.backToList")}
          </Link>
        </div>
      </div>
    );
  }
  return <CharacterEditor key={character.value.id} character={character.value} />;
}
