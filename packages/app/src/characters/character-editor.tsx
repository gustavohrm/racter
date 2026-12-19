import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { ModelField } from "../models";
import { PicturePicker } from "../pictures";
import { useModelCatalog, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { RELATIONSHIP_LEVELS } from "../stories/schema";
import type { Character, Personality } from "../stories/schema";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { LONG_TEXT_MAX, NAME_MAX, PERSONALITY_TEXT_MAX } from "../ui/limits";
import { draftPersonality } from "./draft-personality";
import { describeStep, RELATIONSHIP_STEPS } from "./relationship-scale";

const TEXT_FIELDS = ["traits", "values", "fears", "wants", "voice", "limits", "underStress"] as const;

function emptyToUndefined(text: string): string | undefined {
  return text.trim() === "" ? undefined : text;
}

/**
 * The editor for one character, new or saved.
 *
 * @remarks
 * A new character is saved after its personality is drafted by the model and corrected by the author, so the
 * first action is drafting, and the personality fields appear with the draft. A saved character shows its
 * personality from the start and does not draft again.
 */
export function CharacterEditor({ character }: { character: Character | undefined }) {
  const t = useT();
  const navigate = useNavigate();
  const { storage, provider, ids, now, preferences } = useServices();
  const catalog = useModelCatalog();
  // The id is made once, so saving twice overwrites the same record instead of making a second character.
  const [newId] = useState(() => ids());

  const [name, setName] = useState(character?.name ?? "");
  const [description, setDescription] = useState(character?.description ?? "");
  const [scenario, setScenario] = useState(character?.scenario ?? "");
  const [openingMessage, setOpeningMessage] = useState(character?.openingMessage ?? "");
  const [exampleDialogue, setExampleDialogue] = useState(character?.exampleDialogue ?? "");
  const [picture, setPicture] = useState(character?.picture);
  const [personality, setPersonality] = useState<Personality | undefined>(character?.personality);

  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [needsKey, setNeedsKey] = useState(false);
  const [needsModel, setNeedsModel] = useState<"choose" | "gone" | undefined>(undefined);
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  const [drafted, setDrafted] = useState(false);

  function checkBasics(): boolean {
    if (!name.trim()) {
      setProblem(t("characters.nameRequired"));
      return false;
    }
    if (!description.trim()) {
      setProblem(t("characters.descriptionRequired"));
      return false;
    }
    return true;
  }

  async function draft(chosenId?: string) {
    setProblem(undefined);
    if (!checkBasics()) {
      return;
    }
    setDrafting(true);
    try {
      const key = await storage.keys.get("openrouter");
      setNeedsKey(!key);
      if (!key) {
        return;
      }
      const wanted = chosenId ?? modelId ?? (await preferences.getNextModelId());
      if (!wanted) {
        setNeedsModel("choose");
        return;
      }
      const model = (await catalog.load()).find((candidate) => candidate.id === wanted);
      if (!model) {
        setModelId(undefined);
        setNeedsModel("gone");
        return;
      }
      setNeedsModel(undefined);
      const result = await draftPersonality({
        provider,
        model,
        name: name.trim(),
        description,
        exampleDialogue: emptyToUndefined(exampleDialogue),
      });
      setPersonality(result);
      setDrafted(true);
    } catch (error) {
      setProblem(t("characters.draft.failed", { message: toAppError(error).message }));
    } finally {
      setDrafting(false);
    }
  }

  async function chooseModel(id: string) {
    setModelId(id);
    try {
      await preferences.setNextModelId(id);
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!personality) {
      await draft();
      return;
    }
    setProblem(undefined);
    if (!checkBasics()) {
      return;
    }
    setSaving(true);
    try {
      const moment = now();
      const id = character?.id ?? newId;
      await storage.characters.put({
        id,
        name: name.trim(),
        description,
        personality,
        picture,
        scenario: emptyToUndefined(scenario),
        openingMessage: emptyToUndefined(openingMessage),
        exampleDialogue: emptyToUndefined(exampleDialogue),
        createdAt: character?.createdAt ?? moment,
        updatedAt: moment,
      });
      void navigate(`/characters/${id}`, { replace: character === undefined });
    } catch (error) {
      setProblem(toAppError(error).message);
      setSaving(false);
    }
  }

  const title = character?.name ?? t("pages.newCharacter.title");

  return (
    <div className="stack">
      <title>{`${title} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{character ? character.name : t("pages.newCharacter.title")}</h1>

      {character ? <CharacterStories character={character} /> : null}

      <form className="stack" noValidate onSubmit={(event) => void save(event)}>
        <div className="field">
          <label className="label" htmlFor="character-name">
            {t("characters.nameLabel")}
          </label>
          <input
            id="character-name"
            className="ipt"
            value={name}
            maxLength={NAME_MAX}
            aria-required="true"
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </div>
        <TextArea
          id="character-description"
          label={t("characters.descriptionLabel")}
          hint={t("characters.descriptionHint")}
          value={description}
          rows={6}
          max={LONG_TEXT_MAX}
          required
          onChange={setDescription}
        />
        <PicturePicker value={picture} name={name} onChange={setPicture} />
        <TextArea
          id="character-scenario"
          label={t("characters.scenarioLabel")}
          hint={t("characters.scenarioHint")}
          value={scenario}
          rows={3}
          max={LONG_TEXT_MAX}
          onChange={setScenario}
        />
        <TextArea
          id="character-opening"
          label={t("characters.openingLabel")}
          hint={t("characters.openingHint")}
          value={openingMessage}
          rows={3}
          max={LONG_TEXT_MAX}
          onChange={setOpeningMessage}
        />
        <TextArea
          id="character-example"
          label={t("characters.exampleLabel")}
          hint={t("characters.exampleHint")}
          value={exampleDialogue}
          rows={4}
          max={LONG_TEXT_MAX}
          onChange={setExampleDialogue}
        />

        {personality ? (
          <PersonalityFields personality={personality} onChange={setPersonality} drafted={drafted} />
        ) : (
          <section className="stack tight" aria-labelledby="draft-heading">
            <h2 id="draft-heading" className="text-title-sm">
              {t("characters.personality.heading")}
            </h2>
            <p>{t("characters.draft.intro")}</p>
            {needsKey ? (
              <div role="alert" className="alert destructive stack tight">
                <p>{t("characters.draft.noKey")}</p>
                <div>
                  <Link className="btn sm" to="/settings" target="_blank" rel="noopener">
                    {t("characters.draft.settings")}
                  </Link>
                </div>
              </div>
            ) : null}
            {needsModel ? (
              <div className="stack tight">
                <p role="alert">
                  {needsModel === "gone" ? t("characters.draft.modelGone") : t("characters.draft.chooseModel")}
                </p>
                <ModelField value={modelId} onChange={(id) => void chooseModel(id)} />
              </div>
            ) : null}
            {drafting ? <output>{t("characters.draft.working")}</output> : null}
          </section>
        )}

        {problem ? <ErrorAlert message={problem} /> : null}

        <div className="cluster">
          {personality ? (
            <button type="submit" className="btn primary" disabled={saving}>
              {t("characters.save")}
            </button>
          ) : (
            <button type="submit" className="btn primary" disabled={drafting}>
              {t("characters.draft.button")}
            </button>
          )}
          <Link className="btn" to="/characters">
            {t("common.cancel")}
          </Link>
        </div>
      </form>

      {character ? <DeleteCharacter character={character} /> : null}
    </div>
  );
}

function TextArea({
  id,
  label,
  hint,
  value,
  rows,
  max,
  required,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  rows: number;
  max: number;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="textarea"
        rows={rows}
        value={value}
        maxLength={max}
        aria-required={required ? "true" : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function PersonalityFields({
  personality,
  drafted,
  onChange,
}: {
  personality: Personality;
  drafted: boolean;
  onChange: (personality: Personality) => void;
}) {
  const t = useT();

  return (
    <section className="stack" aria-labelledby="personality-heading">
      <h2 id="personality-heading" className="text-title-sm">
        {t("characters.personality.heading")}
      </h2>
      {drafted ? <output>{t("characters.draft.ready")}</output> : null}
      {TEXT_FIELDS.map((field) => (
        <TextArea
          key={field}
          id={`personality-${field}`}
          label={t(`characters.personality.${field}`)}
          value={personality[field]}
          rows={2}
          max={PERSONALITY_TEXT_MAX}
          onChange={(value) => {
            onChange({ ...personality, [field]: value });
          }}
        />
      ))}
      <TextArea
        id="personality-mood"
        label={t("characters.personality.mood")}
        value={personality.temperament.mood}
        rows={2}
        max={PERSONALITY_TEXT_MAX}
        onChange={(mood) => {
          onChange({ ...personality, temperament: { ...personality.temperament, mood } });
        }}
      />
      <fieldset className="stack tight">
        <legend className="label">{t("characters.relationship.heading")}</legend>
        <p className="hint">{t("characters.relationship.hint")}</p>
        {RELATIONSHIP_LEVELS.map((level) => (
          <div key={level} className="field">
            <label className="label" htmlFor={`relationship-${level}`}>
              {t(`characters.relationship.${level}`)}
            </label>
            <select
              id={`relationship-${level}`}
              className="select"
              value={personality.temperament.relationship[level]}
              onChange={(event) => {
                onChange({
                  ...personality,
                  temperament: {
                    ...personality.temperament,
                    relationship: { ...personality.temperament.relationship, [level]: Number(event.target.value) },
                  },
                });
              }}
            >
              {RELATIONSHIP_STEPS.map((step) => (
                <option key={step} value={step}>
                  {describeStep(level, step)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </fieldset>
    </section>
  );
}

function CharacterStories({ character }: { character: Character }) {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(
    async () => (await storage.stories.list()).filter((story) => story.characterId === character.id),
    [storage, character.id],
  );
  const [stories, reload] = useResource(load);

  return (
    <section className="stack tight" aria-labelledby="character-stories-heading">
      <div className="cluster between">
        <h2 id="character-stories-heading" className="text-title-sm">
          {t("characters.stories.heading")}
        </h2>
        <Link className="btn primary" to={`/stories/new?character=${encodeURIComponent(character.id)}`}>
          {t("characters.stories.new")}
        </Link>
      </div>
      {stories.status === "failed" ? <ErrorAlert message={stories.message} onRetry={reload} /> : null}
      {stories.status === "loading" ? <output>{t("common.loading")}</output> : null}
      {stories.status === "ready" && stories.value.length === 0 ? <p>{t("characters.stories.empty")}</p> : null}
      {stories.status === "ready" && stories.value.length > 0 ? (
        <ul className="stack tight" aria-label={t("characters.stories.list")}>
          {stories.value.map((story) => (
            <li key={story.id}>
              <Link className="card hoverable p-sm" to={`/stories/${story.id}`}>
                {story.title || character.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function DeleteCharacter({ character }: { character: Character }) {
  const t = useT();
  const navigate = useNavigate();
  const { storage } = useServices();
  const [problem, setProblem] = useState<string | undefined>(undefined);

  async function remove() {
    setProblem(undefined);
    try {
      const count = (await storage.stories.list()).filter((story) => story.characterId === character.id).length;
      const confirmed = await confirmDeletion({
        title: t("characters.delete.title", { name: character.name }),
        message: t("characters.delete.body", { count }),
        confirmLabel: t("characters.delete.confirm"),
      });
      if (!confirmed) {
        return;
      }
      await storage.characters.delete(character.id);
      void navigate("/characters", { replace: true });
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  return (
    <section className="stack tight">
      {problem ? <ErrorAlert message={problem} /> : null}
      <div>
        <button type="button" className="btn destructive" onClick={() => void remove()}>
          {t("characters.delete.button")}
        </button>
      </div>
    </section>
  );
}
