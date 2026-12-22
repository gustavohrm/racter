import { useCallback } from "react";
import { Link } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { Avatar } from "../ui/avatar";
import { ErrorAlert } from "../ui/error-alert";

const SUMMARY_LENGTH = 140;

function summarize(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SUMMARY_LENGTH ? `${flat.slice(0, SUMMARY_LENGTH).trimEnd()}…` : flat;
}

/** The characters, by name, each linking to its page, and a way to make a new one. */
export function CharactersPage() {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(() => storage.characters.list(), [storage]);
  const [characters, reload] = useResource(load);

  return (
    <div className="stack">
      <title>{`${t("pages.characters.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("pages.characters.title")}</h1>
      <div>
        <Link className="btn primary" to="/characters/new">
          {t("characters.new")}
        </Link>
      </div>

      {characters.status === "failed" ? <ErrorAlert message={characters.message} onRetry={reload} /> : null}
      {characters.status === "loading" ? <output>{t("common.loading")}</output> : null}
      {characters.status === "ready" && characters.value.length === 0 ? <p>{t("characters.empty")}</p> : null}
      {characters.status === "ready" && characters.value.length > 0 ? (
        <ul className="stack tight" aria-label={t("characters.list")}>
          {characters.value.map((character) => (
            <li key={character.id}>
              <Link className="card hoverable p-sm cluster flex-nowrap" to={`/characters/${character.id}`}>
                <Avatar picture={character.picture} name={character.name} />
                <span className="stack tight min-w-0">
                  <strong>{character.name}</strong>
                  <span className="text-body">{summarize(character.description)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
