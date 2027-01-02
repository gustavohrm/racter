import { useCallback, useId, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router";

import { buildCastBrief, DraftArea } from "../drafting";
import { toAppError } from "../errors";
import { i18n, useT } from "../i18n";
import { ModelButton } from "../models";
import { requestPersistence, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { isSameName, listJoinable } from "../stories/cast";
import { CAST_MAX, DEFAULT_TALK, LONG_TEXT_MAX, MODEL_ID_MAX, TITLE_MAX } from "../stories/schema";
import type { Character, Persona, TalkLevel } from "../stories/schema";
import { nameCast } from "../stories/story-labels";
import { TalkChoice } from "../stories/talk-choice";
import { Ambient } from "../ui/ambient";
import { CastArt } from "../ui/art";
import { Avatar } from "../ui/avatar";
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
 * New story: pick who is in it, and everything else is already filled in, from the first one picked, the default
 * persona, and the last model used, for the player to change or leave.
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
  /** Who the story is with, in the order they were picked: the first brings the scene and the first line. */
  const [castIds, setCastIds] = useState(first ? [first.id] : []);
  const [chosenOpenerId, setChosenOpenerId] = useState<string | undefined>(undefined);
  const [relations, setRelations] = useState("");
  const [sideCharacters, setSideCharacters] = useState("");
  const [talk, setTalk] = useState<TalkLevel>(DEFAULT_TALK);
  const [personaId, setPersonaId] = useState(personas.find((persona) => persona.isDefault)?.id ?? "");
  const [newPersona, setNewPersona] = useState<NewPersona>({ name: "", description: "" });
  const [scenario, setScenario] = useState(first?.scenario ?? "");
  const [opening, setOpening] = useState(first?.openingMessage ?? "");
  const [title, setTitle] = useState("");
  const [modelId, setModelId] = useState(initialModelId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const openerName = useId();
  const cast = castIds.flatMap((id) => characters.find((candidate) => candidate.id === id) ?? []);
  const [lead] = cast;
  const isShared = cast.length > 1;
  const opener = cast.find(({ id }) => id === chosenOpenerId) ?? lead;
  const persona = personas.length === 0 ? newPersona : personas.find((candidate) => candidate.id === personaId);
  const joinable = listJoinable({
    cast: castIds,
    characters,
    persona: personas.find((candidate) => candidate.id === personaId),
  });
  const namesakes =
    cast.length < CAST_MAX
      ? characters.filter(({ id }) => !castIds.includes(id) && !joinable.some((one) => one.id === id))
      : [];
  /** Who a drafted scene or first line is about, seen from one of the cast. */
  const describePeople = (subject: Character | undefined) => [
    { label: "The character", text: subject && `${subject.name}\n${subject.description}` },
    { label: "How the character talks", text: subject?.personality.voice },
    ...cast
      .filter((member) => member !== subject)
      .map(({ name, description }) => ({ label: "Another character", text: `${name}\n${description}` })),
    { label: "How they know each other", text: isShared ? relations : undefined },
    { label: "Side characters", text: sideCharacters },
    { label: "The player's character", text: persona?.name.trim() && `${persona.name}\n${persona.description}` },
  ];

  function toggleCharacter(id: string) {
    const next = castIds.includes(id) ? castIds.filter((current) => current !== id) : [...castIds, id];
    setCastIds(next);
    const nextLead = characters.find((candidate) => candidate.id === next[0]);
    if (nextLead === lead) {
      return;
    }
    // Another first character brings their own scene, but never over what the author wrote.
    setScenario((current) => (current === (lead?.scenario ?? "") ? (nextLead?.scenario ?? "") : current));
    setOpening((current) => (current === (lead?.openingMessage ?? "") ? (nextLead?.openingMessage ?? "") : current));
  }

  function findProblem(): string | undefined {
    if (!lead) {
      return t("newStory.problem.character");
    }
    if (personas.length === 0 ? !newPersona.name.trim() : !personaId) {
      return personas.length === 0 ? t("newStory.problem.name") : t("newStory.problem.persona");
    }
    const namesake = persona && cast.find(({ name }) => isSameName(name, persona.name));
    if (namesake) {
      return t("newStory.problem.sameName", { name: namesake.name });
    }
    return modelId ? undefined : t("newStory.problem.model");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = findProblem();
    if (found || !modelId || !opener) {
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
        cast: castIds.map((characterId) => ({ characterId, joinedAfterId: null })),
        personaId: personas.length === 0 ? newPersonaId : personaId,
        title: title.trim(),
        scenario,
        ...(isShared ? { talk, ...(relations.trim() ? { relations: relations.trim() } : {}) } : {}),
        ...(sideCharacters.trim() ? { sideCharacters: sideCharacters.trim() } : {}),
        modelId,
        createdAt: moment,
        updatedAt: moment,
      });
      if (opening.trim()) {
        await storage.messages.put({
          id: messageId,
          storyId,
          parentId: null,
          author: opener.id,
          heardBy: castIds.filter((id) => id !== opener.id),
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
      {lead ? <Ambient key={lead.id} picture={lead.picture} hue={lead.hue} name={lead.name} /> : null}
      <CharacterWall characters={characters} value={castIds} joinable={joinable} onToggle={toggleCharacter} />
      {cast.length === CAST_MAX ? <p className="hint">{t("cast.full", { max: CAST_MAX })}</p> : null}
      {namesakes.length > 0 ? (
        <p className="hint">
          {t("newStory.namesakes", { names: i18n.formatList([...new Set(namesakes.map(({ name }) => name))]) })}
        </p>
      ) : null}

      {lead && opener ? (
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
              getBrief={() => ({
                kind: "scenario",
                facts: [...describePeople(lead), { label: "Opening message", text: opening }],
              })}
              onChange={setScenario}
            />
            <DraftArea
              id="story-opening"
              label={t("newStory.opening")}
              hint={t("newStory.openingHint", { name: opener.name })}
              value={opening}
              rows={4}
              max={LONG_TEXT_MAX}
              modelId={modelId}
              getBrief={() => ({
                kind: "opening",
                facts: [...describePeople(opener), { label: "Scenario", text: scenario }],
              })}
              onChange={setOpening}
            />
            {isShared && opening.trim() ? (
              <fieldset>
                <legend className="label">{t("newStory.opener")}</legend>
                <div className="chips">
                  {cast.map(({ id, name, picture, hue }) => (
                    <label key={id} className="chip">
                      <input
                        type="radio"
                        className="cover-input"
                        name={openerName}
                        value={id}
                        checked={id === opener.id}
                        onChange={() => {
                          setChosenOpenerId(id);
                        }}
                      />
                      <Avatar picture={picture} hue={hue} name={name} size="xs" />
                      <span className="wrap-anywhere">{name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            {isShared ? (
              <DraftArea
                id="story-relations"
                label={t("cast.relations.label")}
                hint={t("cast.relations.hint")}
                value={relations}
                rows={3}
                max={LONG_TEXT_MAX}
                modelId={modelId}
                getBrief={() => buildCastBrief({ kind: "relations", cast, persona, scenario })}
                onChange={setRelations}
              />
            ) : null}
            <DraftArea
              id="story-side"
              label={t("cast.side.label")}
              hint={t("cast.side.hint")}
              value={sideCharacters}
              rows={2}
              max={LONG_TEXT_MAX}
              modelId={modelId}
              getBrief={() => buildCastBrief({ kind: "side", cast, persona, scenario })}
              onChange={setSideCharacters}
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
            {isShared ? <TalkChoice value={talk} onChange={setTalk} /> : null}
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
                placeholder={nameCast({ cast: castIds.map((characterId) => ({ characterId })) }, characters)}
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
