import { useState } from "react";
import type { FormEvent } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { ModelField } from "../models";
import { PicturePicker } from "../pictures";
import { useModelCatalog, useServices } from "../services";
import { LONG_TEXT_MAX, NAME_MAX, PERSONALITY_TEXT_MAX, RELATIONSHIP_LEVELS } from "../stories/schema";
import type { Character, Personality } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";
import { FormSection } from "../ui/form-section";
import { Glyph, HUES } from "../ui/glyph";
import { useGo } from "../ui/go";
import { Link } from "../ui/link";
import { PageHead } from "../ui/page-head";
import { TextArea } from "../ui/text-area";
import { draftPersonality } from "./draft-personality";
import { FACETS } from "./facets";
import { RelationshipDial } from "./relationship-dial";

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
  const go = useGo();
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
      go(`/characters/${id}`, { replace: true });
    } catch (error) {
      setProblem(toAppError(error).message);
      setSaving(false);
    }
  }

  const title = character ? t("characters.editTitle", { name: character.name }) : t("pages.newCharacter.title");

  return (
    <div className="page editor">
      <title>{`${title} · ${t("brand.name")}`}</title>
      <PageHead title={title} />

      <form className="editor-form" noValidate onSubmit={(event) => void save(event)}>
        <div className="editor-face">
          <PicturePicker value={picture} name={name} onChange={setPicture} />
        </div>

        <div className="editor-fields">
          <FormSection
            icon="ic-phosphor-duotone-identification-card"
            hue={HUES.place}
            title={t("characters.who.heading")}
            hint={t("characters.who.hint")}
          >
            <div className="field">
              <label className="label" htmlFor="character-name">
                {t("characters.nameLabel")}
              </label>
              <input
                id="character-name"
                className="ipt"
                value={name}
                maxLength={NAME_MAX}
                autoComplete="off"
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
              rows={5}
              max={LONG_TEXT_MAX}
              isRequired
              onChange={setDescription}
            />
          </FormSection>

          <FormSection
            icon="ic-phosphor-duotone-book-open-text"
            hue={HUES.story}
            title={t("characters.start.heading")}
            hint={t("characters.start.hint")}
            isFoldable
            isOpen={Boolean(character?.scenario ?? character?.openingMessage ?? character?.exampleDialogue)}
          >
            <TextArea
              id="character-scenario"
              label={t("characters.scenarioLabel")}
              hint={t("characters.scenarioHint")}
              value={scenario}
              rows={2}
              max={LONG_TEXT_MAX}
              onChange={setScenario}
            />
            <TextArea
              id="character-opening"
              label={t("characters.openingLabel")}
              hint={t("characters.openingHint")}
              value={openingMessage}
              rows={2}
              max={LONG_TEXT_MAX}
              onChange={setOpeningMessage}
            />
            <TextArea
              id="character-example"
              label={t("characters.exampleLabel")}
              hint={t("characters.exampleHint")}
              value={exampleDialogue}
              rows={2}
              max={LONG_TEXT_MAX}
              onChange={setExampleDialogue}
            />
          </FormSection>

          {personality ? (
            <PersonalityFields personality={personality} onChange={setPersonality} drafted={drafted} />
          ) : (
            <FormSection
              icon="ic-phosphor-duotone-fingerprint"
              hue={HUES.self}
              title={t("characters.personality.heading")}
              hint={t("characters.draft.intro")}
            >
              {needsKey ? (
                <div role="alert" className="alert stack tight">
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
              <ul className="draft-facets" data-working={drafting ? "" : undefined}>
                {FACETS.map(({ id, icon, hue }) => (
                  <li key={id} className="draft-facet">
                    <Glyph icon={icon} hue={hue} size="sm" />
                    {t(`characters.personality.${id}`)}
                  </li>
                ))}
              </ul>
              {drafting ? <output className="hint">{t("characters.draft.working")}</output> : null}
            </FormSection>
          )}

          {problem ? <ErrorAlert message={problem} /> : null}

          <div className="editor-bar">
            {personality ? (
              <button type="submit" className="btn primary" disabled={saving}>
                {t("characters.save")}
              </button>
            ) : (
              <button type="submit" className="btn primary" disabled={drafting} aria-busy={drafting}>
                {t("characters.draft.button")}
              </button>
            )}
            <Link className="btn ghost" to={character ? `/characters/${character.id}` : "/characters"}>
              {t("common.cancel")}
            </Link>
          </div>
        </div>
      </form>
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
    <>
      <FormSection
        icon="ic-phosphor-duotone-fingerprint"
        hue={HUES.self}
        title={t("characters.personality.heading")}
        hint={drafted ? <output>{t("characters.draft.ready")}</output> : t("characters.personality.hint")}
      >
        <div className="editor-traits" data-drafted={drafted ? "" : undefined}>
          {FACETS.map(({ id, icon, hue }) => (
            <TextArea
              key={id}
              id={`personality-${id}`}
              label={t(`characters.personality.${id}`)}
              lead={<Glyph icon={icon} hue={hue} size="sm" />}
              value={personality[id]}
              max={PERSONALITY_TEXT_MAX}
              onChange={(value) => {
                onChange({ ...personality, [id]: value });
              }}
            />
          ))}
          <TextArea
            id="personality-mood"
            label={t("characters.personality.mood")}
            lead={<Glyph icon="ic-phosphor-duotone-mask-happy" hue={190} size="sm" />}
            value={personality.temperament.mood}
            max={PERSONALITY_TEXT_MAX}
            onChange={(mood) => {
              onChange({ ...personality, temperament: { ...personality.temperament, mood } });
            }}
          />
        </div>
      </FormSection>
      <FormSection
        icon="ic-phosphor-duotone-handshake"
        hue={HUES.key}
        title={t("characters.relationship.heading")}
        hint={t("characters.relationship.hint")}
      >
        <div className="dials">
          {RELATIONSHIP_LEVELS.map((level) => (
            <RelationshipDial
              key={level}
              id={`relationship-${level}`}
              level={level}
              value={personality.temperament.relationship[level]}
              onChange={(value) => {
                onChange({
                  ...personality,
                  temperament: {
                    ...personality.temperament,
                    relationship: { ...personality.temperament.relationship, [level]: value },
                  },
                });
              }}
            />
          ))}
        </div>
      </FormSection>
    </>
  );
}
