import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { ModelField } from "../models";
import { requestPersistence, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { StorageNotice } from "../settings/storage-notice";
import { LONG_TEXT_MAX, TITLE_MAX } from "../stories/schema";
import type { Character, Persona } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";

/**
 * New story: pick a character, a persona, the scenario and opening message (from the character, editable),
 * a title, and the model. Saving creates the story and the character's first message, then opens the story.
 */
export function NewStoryPage() {
  const t = useT();
  const { storage, preferences } = useServices();
  const [search] = useSearchParams();
  const load = useCallback(async () => {
    const [characters, personas, stories, modelId] = await Promise.all([
      storage.characters.list(),
      storage.personas.list(),
      storage.stories.list(),
      preferences.getNextModelId(),
    ]);
    return { characters, personas, hasStories: stories.length > 0, modelId };
  }, [storage, preferences]);
  const [data, reload] = useResource(load);

  return (
    <div className="stack">
      <title>{`${t("newStory.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("newStory.title")}</h1>

      {data.status === "failed" ? <ErrorAlert message={data.message} onRetry={reload} /> : null}
      {data.status === "loading" ? <output>{t("common.loading")}</output> : null}
      {data.status === "ready" && data.value.characters.length === 0 ? (
        <div className="stack tight">
          <p>{t("newStory.noCharacters")}</p>
          <div>
            <Link className="btn primary" to="/characters/new">
              {t("home.createCharacter")}
            </Link>
          </div>
        </div>
      ) : null}
      {data.status === "ready" && data.value.characters.length > 0 && data.value.personas.length === 0 ? (
        <div className="stack tight">
          <p>{t("newStory.noPersonas")}</p>
          <div>
            <Link className="btn primary" to="/personas">
              {t("newStory.createPersona")}
            </Link>
          </div>
        </div>
      ) : null}
      {data.status === "ready" && data.value.characters.length > 0 && data.value.personas.length > 0 ? (
        <NewStoryForm
          characters={data.value.characters}
          personas={data.value.personas}
          initialCharacterId={search.get("character") ?? undefined}
          initialModelId={data.value.modelId}
        />
      ) : null}
      {data.status === "ready" && !data.value.hasStories ? <StorageNotice /> : null}
    </div>
  );
}

function NewStoryForm({
  characters,
  personas,
  initialCharacterId,
  initialModelId,
}: {
  characters: Character[];
  personas: Persona[];
  initialCharacterId: string | undefined;
  initialModelId: string | undefined;
}) {
  const t = useT();
  const navigate = useNavigate();
  const { storage, ids, now, preferences } = useServices();
  // Both ids are made once, so submitting twice overwrites the same records instead of making a second story.
  const [storyId] = useState(() => ids());
  const [messageId] = useState(() => ids());

  const first = characters.find((character) => character.id === initialCharacterId);
  const [characterId, setCharacterId] = useState(first?.id ?? "");
  const [personaId, setPersonaId] = useState(personas.find((persona) => persona.isDefault)?.id ?? "");
  const [scenario, setScenario] = useState(first?.scenario ?? "");
  const [opening, setOpening] = useState(first?.openingMessage ?? "");
  const [title, setTitle] = useState("");
  const [modelId, setModelId] = useState(initialModelId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  function chooseCharacter(id: string) {
    setCharacterId(id);
    const chosen = characters.find((character) => character.id === id);
    setScenario(chosen?.scenario ?? "");
    setOpening(chosen?.openingMessage ?? "");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!characterId) {
      setProblem(t("newStory.problem.character"));
      return;
    }
    if (!personaId) {
      setProblem(t("newStory.problem.persona"));
      return;
    }
    if (!modelId) {
      setProblem(t("newStory.problem.model"));
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      const moment = now();
      await storage.stories.put({
        id: storyId,
        characterId,
        personaId,
        title: title.trim(),
        scenario,
        modelId,
        createdAt: moment,
        updatedAt: moment,
      });
      if (opening.trim()) {
        await storage.messages.put({ id: messageId, storyId, author: "character", text: opening, createdAt: moment });
      }
      void requestPersistence();
      try {
        await preferences.setNextModelId(modelId);
      } catch {
        // The story is saved; only the next story's starting model is not remembered.
      }
      void navigate(`/stories/${storyId}`);
    } catch (error) {
      setProblem(toAppError(error).message);
      setSaving(false);
    }
  }

  return (
    <form className="stack" noValidate onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label className="label" htmlFor="story-character">
          {t("newStory.character")}
        </label>
        <select
          id="story-character"
          className="select"
          value={characterId}
          onChange={(event) => {
            chooseCharacter(event.target.value);
          }}
        >
          <option value="">{t("newStory.chooseCharacter")}</option>
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="story-persona">
          {t("newStory.persona")}
        </label>
        <select
          id="story-persona"
          className="select"
          value={personaId}
          onChange={(event) => {
            setPersonaId(event.target.value);
          }}
        >
          <option value="">{t("newStory.choosePersona")}</option>
          {personas.map((persona) => (
            <option key={persona.id} value={persona.id}>
              {persona.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="story-scenario">
          {t("newStory.scenario")}
        </label>
        <textarea
          id="story-scenario"
          className="textarea"
          rows={4}
          value={scenario}
          maxLength={LONG_TEXT_MAX}
          onChange={(event) => {
            setScenario(event.target.value);
          }}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="story-opening">
          {t("newStory.opening")}
        </label>
        <textarea
          id="story-opening"
          className="textarea"
          rows={4}
          value={opening}
          maxLength={LONG_TEXT_MAX}
          aria-describedby="story-opening-hint"
          onChange={(event) => {
            setOpening(event.target.value);
          }}
        />
        <p id="story-opening-hint" className="hint">
          {t("newStory.openingHint")}
        </p>
      </div>
      <div className="field">
        <label className="label" htmlFor="story-title">
          {t("newStory.storyTitle")}
        </label>
        <input
          id="story-title"
          className="ipt"
          value={title}
          maxLength={TITLE_MAX}
          aria-describedby="story-title-hint"
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <p id="story-title-hint" className="hint">
          {t("newStory.titleHint")}
        </p>
      </div>
      <ModelField value={modelId} onChange={setModelId} />

      {problem ? <ErrorAlert message={problem} /> : null}
      <div className="cluster">
        <button type="submit" className="btn primary" disabled={saving}>
          {t("newStory.start")}
        </button>
        <Link className="btn" to="/">
          {t("common.cancel")}
        </Link>
      </div>
    </form>
  );
}
