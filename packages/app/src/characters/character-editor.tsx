import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { createCharacterTask, DraftArea, DraftFromIdea, MissingWriterNote, useWriter } from "../drafting";
import type { DraftBrief, MissingWriter } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { createUseMeter } from "../models/use-meter";
import type { UseMeter } from "../models/use-meter";
import { PicturePicker } from "../pictures";
import { useServices } from "../services";
import { LONG_TEXT_MAX, NAME_MAX, PERSONALITY_TEXT_MAX, RELATIONSHIP_LEVELS } from "../stories/schema";
import type { Character, Personality } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";
import { FormSection } from "../ui/form-section";
import { Glyph, HUES } from "../ui/glyph";
import { useGo } from "../ui/go";
import { Link } from "../ui/link";
import { PageHead } from "../ui/page-head";
import { draftPersonality } from "./draft-personality";
import { FACETS } from "./facets";
import type { Facet } from "./facets";
import { RelationshipDial } from "./relationship-dial";

/** What each part of a personality is called when the model is asked for it, as personality-prompt.ts explains them. */
const PART_NAMES: Readonly<Record<Facet | "mood", string>> = {
  traits: "Traits",
  values: "Values",
  fears: "Fears",
  wants: "Wants",
  voice: "Voice: how they speak",
  limits: "Limits: what they will not do",
  underStress: "Under stress: how they act under pressure",
  forgiveness: "How they forgive: what it takes, how long, and what they never forgive",
  mood: "Mood: how they feel when nothing is happening",
};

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
  const { storage, provider, ids, now } = useServices();
  const findWriter = useWriter();
  // The id is made once, so saving twice overwrites the same record instead of making a second character.
  const [newId] = useState(() => ids());

  const [name, setName] = useState(character?.name ?? "");
  const [description, setDescription] = useState(character?.description ?? "");
  const [scenario, setScenario] = useState(character?.scenario ?? "");
  const [openingMessage, setOpeningMessage] = useState(character?.openingMessage ?? "");
  const [exampleDialogue, setExampleDialogue] = useState(character?.exampleDialogue ?? "");
  const [picture, setPicture] = useState(character?.picture);
  const [hue, setHue] = useState(character?.hue);
  const [personality, setPersonality] = useState<Personality | undefined>(character?.personality);

  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [isDrafting, setIsDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState<MissingWriter | undefined>(undefined);
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  const [drafted, setDrafted] = useState(false);
  const [isSketched, setIsSketched] = useState(false);
  const own = useRef<AbortController | undefined>(undefined);

  useEffect(
    () => () => {
      own.current?.abort();
    },
    [],
  );

  /** The parts of the character that its author writes. */
  const written = { name, description, scenario, openingMessage, exampleDialogue };

  function checkBasics(basics: { name: string; description: string } = written): boolean {
    if (!basics.name.trim()) {
      setProblem(t("characters.nameRequired"));
      return false;
    }
    if (!basics.description.trim()) {
      setProblem(t("characters.descriptionRequired"));
      return false;
    }
    return true;
  }

  async function draft(basics = written, chosenId = modelId) {
    setProblem(undefined);
    if (!checkBasics(basics)) {
      return;
    }
    const controller = new AbortController();
    own.current = controller;
    const { signal } = controller;
    setMissing(undefined);
    setIsDrafting(true);
    let meter: UseMeter | undefined;
    try {
      const model = await findWriter(chosenId);
      if (typeof model === "string") {
        setMissing(model);
        return;
      }
      meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id });
      const result = await draftPersonality({
        provider: meter.provider,
        model,
        name: basics.name.trim(),
        description: basics.description,
        exampleDialogue: emptyToUndefined(basics.exampleDialogue),
        signal,
      });
      setPersonality(result);
      setDrafted(true);
    } catch (error) {
      if (!signal.aborted) {
        setProblem(t("characters.draft.failed", { message: toAppError(error).message }));
      }
    } finally {
      setIsDrafting(false);
      await meter?.settle("draft");
    }
  }

  /** Fills what is still empty with a character written from an idea, and drafts their personality from it. */
  function fill(sketch: Partial<typeof written>) {
    // What the author wrote stays, whatever the model made of it.
    const pick = (part: keyof typeof written) => (written[part].trim() ? written[part] : (sketch[part] ?? ""));
    const basics = {
      name: pick("name"),
      description: pick("description"),
      scenario: pick("scenario"),
      openingMessage: pick("openingMessage"),
      exampleDialogue: pick("exampleDialogue"),
    };
    setName(basics.name);
    setDescription(basics.description);
    setScenario(basics.scenario);
    setOpeningMessage(basics.openingMessage);
    setExampleDialogue(basics.exampleDialogue);
    setIsSketched(true);
    void draft(basics);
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
        hue,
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

  /** Who a scene, a first line, or an example is written for. */
  const who = [
    { label: "The character", text: [name, description].join("\n") },
    { label: "How the character talks", text: personality?.voice },
  ];
  const title = character ? t("characters.editTitle", { name: character.name }) : t("pages.newCharacter.title");

  return (
    <div className="page editor">
      <title>{`${title} · ${t("brand.name")}`}</title>
      <PageHead title={title} />

      <form className="editor-form" noValidate onSubmit={(event) => void save(event)}>
        <div className="editor-face">
          <PicturePicker value={picture} hue={hue} name={name} onChange={setPicture} onHueChange={setHue} />
        </div>

        <div className="editor-fields">
          {character || personality || isSketched ? null : (
            <section className="sheet form-part" aria-labelledby="character-idea">
              <div className="sheet-row idea-row">
                <Glyph icon="ic-phosphor-duotone-lightbulb" hue={HUES.warning} />
                <div className="sheet-text">
                  <h2 id="character-idea" className="sheet-name">
                    {t("characters.idea.heading")}
                  </h2>
                  <span className="sheet-note">{t("characters.idea.hint")}</span>
                </div>
                <DraftFromIdea
                  className="btn"
                  fieldId="character-name"
                  title={t("pages.newCharacter.title")}
                  use={t("characters.idea.use")}
                  idea={{
                    label: t("characters.idea.label"),
                    placeholder: t("characters.idea.placeholder"),
                    hint: Object.values(written).some((text) => text.trim()) ? t("drafting.keeps") : undefined,
                    start: t("characters.idea.start"),
                  }}
                  getTask={() =>
                    createCharacterTask({
                      written,
                      labels: {
                        name: t("characters.nameLabel"),
                        description: t("characters.descriptionLabel"),
                        scenario: t("characters.scenarioLabel"),
                        openingMessage: t("characters.openingLabel"),
                        exampleDialogue: t("characters.exampleLabel"),
                      },
                    })
                  }
                  isDisabled={isDrafting}
                  onUse={fill}
                >
                  {t("characters.idea.button")}
                </DraftFromIdea>
              </div>
            </section>
          )}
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
            <DraftArea
              id="character-description"
              label={t("characters.descriptionLabel")}
              hint={t("characters.descriptionHint")}
              value={description}
              rows={5}
              max={LONG_TEXT_MAX}
              isRequired
              placeholder={t("drafting.placeholder")}
              getBrief={() => ({
                kind: "character",
                facts: [
                  { label: "Name", text: name },
                  { label: "Example dialogue", text: exampleDialogue },
                ],
              })}
              onChange={setDescription}
            />
          </FormSection>

          <FormSection
            icon="ic-phosphor-duotone-book-open-text"
            hue={HUES.story}
            title={t("characters.start.heading")}
            hint={t("characters.start.hint")}
            isFoldable
            isOpen={
              isSketched || Boolean(character?.scenario ?? character?.openingMessage ?? character?.exampleDialogue)
            }
          >
            <DraftArea
              id="character-scenario"
              label={t("characters.scenarioLabel")}
              hint={t("characters.scenarioHint")}
              value={scenario}
              rows={2}
              max={LONG_TEXT_MAX}
              getBrief={() => ({
                kind: "scenario",
                facts: [...who, { label: "Opening message", text: openingMessage }],
              })}
              onChange={setScenario}
            />
            <DraftArea
              id="character-opening"
              label={t("characters.openingLabel")}
              hint={t("characters.openingHint")}
              value={openingMessage}
              rows={2}
              max={LONG_TEXT_MAX}
              getBrief={() => ({ kind: "opening", facts: [...who, { label: "Scenario", text: scenario }] })}
              onChange={setOpeningMessage}
            />
            <DraftArea
              id="character-example"
              label={t("characters.exampleLabel")}
              hint={t("characters.exampleHint")}
              value={exampleDialogue}
              rows={2}
              max={LONG_TEXT_MAX}
              getBrief={() => ({ kind: "example", facts: [...who] })}
              onChange={setExampleDialogue}
            />
          </FormSection>

          {personality ? (
            <PersonalityFields
              personality={personality}
              who={{ label: "The character", text: [name, description].join("\n") }}
              drafted={drafted}
              onChange={(change) => {
                setPersonality((current) => current && change(current));
              }}
            />
          ) : (
            <FormSection
              icon="ic-phosphor-duotone-fingerprint"
              hue={HUES.self}
              title={t("characters.personality.heading")}
              hint={t("characters.draft.intro")}
            >
              {missing ? (
                <MissingWriterNote
                  missing={missing}
                  onModel={(id) => {
                    setModelId(id);
                    void draft(written, id);
                  }}
                />
              ) : null}
              <ul className="draft-facets" data-working={isDrafting ? "" : undefined}>
                {FACETS.map(({ id, icon, hue }) => (
                  <li key={id} className="draft-facet">
                    <Glyph icon={icon} hue={hue} size="sm" />
                    {t(`characters.personality.${id}`)}
                  </li>
                ))}
              </ul>
              {isDrafting ? <output className="hint">{t("characters.draft.working")}</output> : null}
            </FormSection>
          )}

          {problem ? <ErrorAlert message={problem} /> : null}

          <div className="editor-bar">
            {personality ? (
              <button type="submit" className="btn primary" disabled={saving}>
                {t("characters.save")}
              </button>
            ) : (
              <button type="submit" className="btn primary" disabled={isDrafting} aria-busy={isDrafting}>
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
  who,
  drafted,
  onChange,
}: {
  personality: Personality;
  /** The character's name and description, which a part is drafted from. */
  who: DraftBrief["facts"][number];
  drafted: boolean;
  /** Called with what changes the personality, because several parts can be drafted at the same time. */
  onChange: (change: (personality: Personality) => Personality) => void;
}) {
  const t = useT();
  /** One part is drafted knowing the others, so it does not repeat or contradict them. */
  const briefFor = (part: Facet | "mood"): DraftBrief => ({
    kind: "personality",
    facts: [
      who,
      ...FACETS.filter(({ id }) => id !== part).map(({ id }) => ({ label: PART_NAMES[id], text: personality[id] })),
      { label: "The part to write", text: PART_NAMES[part] },
    ],
  });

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
            <DraftArea
              key={id}
              id={`personality-${id}`}
              label={t(`characters.personality.${id}`)}
              lead={<Glyph icon={icon} hue={hue} size="sm" />}
              isIcon
              getBrief={() => briefFor(id)}
              value={personality[id] ?? ""}
              max={PERSONALITY_TEXT_MAX}
              onChange={(value) => {
                onChange((current) => ({ ...current, [id]: value }));
              }}
            />
          ))}
          <DraftArea
            id="personality-mood"
            label={t("characters.personality.mood")}
            lead={<Glyph icon="ic-phosphor-duotone-mask-happy" hue={190} size="sm" />}
            isIcon
            getBrief={() => briefFor("mood")}
            value={personality.temperament.mood}
            max={PERSONALITY_TEXT_MAX}
            onChange={(mood) => {
              onChange((current) => ({ ...current, temperament: { ...current.temperament, mood } }));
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
                onChange((current) => ({
                  ...current,
                  temperament: {
                    ...current.temperament,
                    relationship: { ...current.temperament.relationship, [level]: value },
                  },
                }));
              }}
            />
          ))}
        </div>
      </FormSection>
    </>
  );
}
