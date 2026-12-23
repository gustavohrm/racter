import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router";

import { DraftArea } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { ModelButton } from "../models";
import { requestPersistence, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { LONG_TEXT_MAX, MODEL_ID_MAX, TITLE_MAX } from "../stories/schema";
import type { Character, Persona } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { CastArt } from "../ui/art";
import { Empty } from "../ui/empty";
import { ErrorAlert } from "../ui/error-alert";
import { useGo } from "../ui/go";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { CharacterWall } from "./character-wall";
import { PersonaChoice } from "./persona-choice";
import type { NewPersona } from "./persona-choice";

/** The model an address asks for, such as the one from a model's page, or `undefined` for none or for nonsense. */
function askedModelId(asked: string | null): string | undefined {
  return asked && asked.length <= MODEL_ID_MAX ? asked : undefined;
}

/**
 * New story: pick a character, and everything else is already filled in, from the character, the default persona,
 * and the last model used, for the player to change or leave.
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
    <div className="page setup">
      <title>{`${t("newStory.title")} · ${t("brand.name")}`}</title>
      <h1 className="page-title">{t("newStory.title")}</h1>

      {data.status === "failed" ? <ErrorAlert message={data.message} onRetry={reload} /> : null}
      {data.status === "loading" ? <Loading /> : null}
      {data.status === "ready" && data.value.characters.length === 0 ? (
        <Empty art={<CastArt />} text={t("newStory.noCharacters")}>
          <Link className="btn primary" to="/characters/new">
            {t("home.createCharacter")}
          </Link>
        </Empty>
      ) : null}
      {data.status === "ready" && data.value.characters.length > 0 ? (
        <NewStoryForm
          characters={data.value.characters}
          personas={data.value.personas}
          initialCharacterId={search.get("character") ?? undefined}
          initialModelId={askedModelId(search.get("model")) ?? data.value.modelId}
          isFirst={!data.value.hasStories}
        />
      ) : null}
    </div>
  );
}

function NewStoryForm({
  characters,
  personas,
  initialCharacterId,
  initialModelId,
  isFirst,
}: {
  characters: Character[];
  personas: Persona[];
  initialCharacterId: string | undefined;
  initialModelId: string | undefined;
  isFirst: boolean;
}) {
  const t = useT();
  const go = useGo();
  const { storage, ids, now, preferences } = useServices();
  // The ids are made once, so submitting twice overwrites the same records instead of making a second story.
  const [storyId] = useState(() => ids());
  const [messageId] = useState(() => ids());
  const [newPersonaId] = useState(() => ids());

  const first =
    characters.find((candidate) => candidate.id === initialCharacterId) ??
    (characters.length === 1 ? characters[0] : undefined);
  const [characterId, setCharacterId] = useState(first?.id ?? "");
  const [personaId, setPersonaId] = useState(personas.find((persona) => persona.isDefault)?.id ?? "");
  const [newPersona, setNewPersona] = useState<NewPersona>({ name: "", description: "" });
  const [scenario, setScenario] = useState(first?.scenario ?? "");
  const [opening, setOpening] = useState(first?.openingMessage ?? "");
  const [title, setTitle] = useState("");
  const [modelId, setModelId] = useState(initialModelId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const character = characters.find((candidate) => candidate.id === characterId);

  const persona = personas.length === 0 ? newPersona : personas.find((candidate) => candidate.id === personaId);
  /** Who a drafted scene or first line is about. */
  const cast = [
    { label: "The character", text: character && `${character.name}\n${character.description}` },
    { label: "How the character talks", text: character?.personality.voice },
    { label: "The player's character", text: persona?.name.trim() && `${persona.name}\n${persona.description}` },
  ];

  function chooseCharacter(id: string) {
    setCharacterId(id);
    const chosen = characters.find((candidate) => candidate.id === id);
    setScenario(chosen?.scenario ?? "");
    setOpening(chosen?.openingMessage ?? "");
  }

  function findProblem(): string | undefined {
    if (!characterId) {
      return t("newStory.problem.character");
    }
    if (personas.length === 0 ? !newPersona.name.trim() : !personaId) {
      return personas.length === 0 ? t("newStory.problem.name") : t("newStory.problem.persona");
    }
    return modelId ? undefined : t("newStory.problem.model");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = findProblem();
    if (found || !modelId) {
      setProblem(found);
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      const moment = now();
      if (personas.length === 0) {
        await storage.personas.put({
          id: newPersonaId,
          name: newPersona.name.trim(),
          description: newPersona.description,
          isDefault: true,
          createdAt: moment,
          updatedAt: moment,
        });
      }
      await storage.stories.put({
        id: storyId,
        cast: [{ characterId }],
        personaId: personas.length === 0 ? newPersonaId : personaId,
        title: title.trim(),
        scenario,
        modelId,
        createdAt: moment,
        updatedAt: moment,
      });
      if (opening.trim()) {
        await storage.messages.put({
          id: messageId,
          storyId,
          author: characterId,
          heardBy: [],
          text: opening,
          createdAt: moment,
        });
      }
      void requestPersistence();
      try {
        await preferences.setNextModelId(modelId);
      } catch {
        // The story is saved; only the next story's starting model is not remembered.
      }
      go(`/stories/${storyId}`);
    } catch (error) {
      setProblem(toAppError(error).message);
      setSaving(false);
    }
  }

  return (
    <form className="setup-form" noValidate onSubmit={(event) => void submit(event)}>
      {character ? (
        <Ambient key={character.id} picture={character.picture} hue={character.hue} name={character.name} />
      ) : null}
      <CharacterWall characters={characters} value={characterId} onChange={chooseCharacter} />

      {character ? (
        <div className="setup-body">
          <div className="setup-scene">
            <DraftArea
              id="story-scenario"
              label={t("newStory.scenario")}
              value={scenario}
              rows={4}
              max={LONG_TEXT_MAX}
              placeholder={t("drafting.placeholder")}
              modelId={modelId}
              getBrief={() => ({ kind: "scenario", facts: [...cast, { label: "Opening message", text: opening }] })}
              onChange={setScenario}
            />
            <DraftArea
              id="story-opening"
              label={t("newStory.opening")}
              hint={t("newStory.openingHint", { name: character.name })}
              value={opening}
              rows={4}
              max={LONG_TEXT_MAX}
              modelId={modelId}
              getBrief={() => ({ kind: "opening", facts: [...cast, { label: "Scenario", text: scenario }] })}
              onChange={setOpening}
            />
          </div>
          <div className="setup-side sheet">
            <PersonaChoice
              personas={personas}
              value={personaId}
              onChange={setPersonaId}
              created={newPersona}
              onCreate={setNewPersona}
              modelId={modelId}
            />
            <ModelButton look="field" value={modelId} onChange={setModelId} />
            <div className="field">
              <label className="label" htmlFor="story-title">
                {t("newStory.storyTitle")}
              </label>
              <input
                id="story-title"
                className="ipt"
                value={title}
                maxLength={TITLE_MAX}
                placeholder={character.name}
                autoComplete="off"
                aria-describedby="story-title-hint"
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
              <p id="story-title-hint" className="hint">
                {t("newStory.titleHint")}
              </p>
            </div>
          </div>
          <div className="setup-start stack tight">
            {problem ? <ErrorAlert message={problem} /> : null}
            <button type="submit" className="btn primary" disabled={saving}>
              {t("newStory.start")}
            </button>
            {isFirst ? <p className="hint">{t("newStory.kept")}</p> : null}
          </div>
        </div>
      ) : (
        <p className="first-lead">{t("newStory.chooseCharacter")}</p>
      )}
    </form>
  );
}
