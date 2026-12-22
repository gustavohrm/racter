import { useCallback } from "react";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ErrorAlert } from "../ui/error-alert";
import { excerpt } from "../ui/excerpt";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { Portrait } from "../ui/portrait";

const SUMMARY_MAX = 110;

/** The characters, by name, as a wall of portraits, each leading to their page, and a way to make a new one. */
export function CharactersPage() {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(() => storage.characters.list(), [storage]);
  const [characters, reload] = useResource(load);

  return (
    <div className="page">
      <title>{`${t("pages.characters.title")} · ${t("brand.name")}`}</title>
      <div className="page-head">
        <h1 className="page-title">{t("pages.characters.title")}</h1>
        <Link className="btn primary" to="/characters/new">
          {t("characters.new")}
        </Link>
      </div>

      {characters.status === "failed" ? <ErrorAlert message={characters.message} onRetry={reload} /> : null}
      {characters.status === "loading" ? <Loading /> : null}
      {characters.status === "ready" && characters.value.length === 0 ? (
        <p className="first-lead">{t("characters.empty")}</p>
      ) : null}
      {characters.status === "ready" && characters.value.length > 0 ? (
        <ul className="wall" aria-label={t("characters.list")}>
          {characters.value.map((character) => (
            <li key={character.id}>
              <Link className="wall-card" to={`/characters/${character.id}`}>
                <span className="wall-frame">
                  <Portrait picture={character.picture} name={character.name} characterId={character.id} />
                </span>
                <strong className="wall-name">{character.name}</strong>
                <span className="wall-text">{excerpt(character.description, SUMMARY_MAX)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
