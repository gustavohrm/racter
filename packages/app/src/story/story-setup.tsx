import { useId, useState } from "react";
import type { ReactNode } from "react";

import { buildCastBrief, DraftArea } from "../drafting";
import { useT } from "../i18n";
import type { StoryChange } from "../simulation";
import { addMember, listActive, listJoinable, setMemberAside } from "../stories/cast";
import type { Person } from "../stories/people";
import { CAST_MAX, DEFAULT_TALK, LONG_TEXT_MAX } from "../stories/schema";
import type { Character, Persona, Story } from "../stories/schema";
import { TalkChoice } from "../stories/talk-choice";
import { Avatar } from "../ui/avatar";
import { Link } from "../ui/link";
import { SheetRow, State } from "../ui/sheet";
import { TextArea } from "../ui/text-area";
import { DetailsSection } from "./details-section";
import { Directions } from "./directions";

export interface StorySetupProps {
  story: Story;
  /** Every character there is, for who else can join. */
  characters: readonly Character[];
  persona: Persona | undefined;
  personOf: (id: string) => Person;
  /** The story's model and the way to change it. */
  model: ReactNode;
  /** Whether a reply is being written, which a change to the story waits for. */
  isReplying: boolean;
  /** Whether a new direction is being written. */
  isDirecting: boolean;
  onDirectingChange: (isDirecting: boolean) => void;
  /** Changes the story from the next reply on, and says whether that was kept. */
  onChange: (update: (story: Story) => StoryChange) => Promise<boolean>;
}

/** What a story is played with: its directions, its cast, how they know each other and talk, its model, its scene, and who the player is. */
export function StorySetup({
  story,
  characters,
  persona,
  personOf,
  model,
  isReplying,
  isDirecting,
  onDirectingChange,
  onChange,
}: StorySetupProps) {
  const t = useT();
  const [isSaving, setIsSaving] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const isShared = story.cast.length > 1;
  const activeCount = listActive(story.cast).length;
  const relations = story.relations ?? "";
  const sideCharacters = story.sideCharacters ?? "";
  const getBrief = (kind: "relations" | "side") => () =>
    buildCastBrief({
      kind,
      cast: story.cast.flatMap(({ characterId }) => characters.find(({ id }) => id === characterId) ?? []),
      persona,
      scenario: story.scenario,
    });

  async function change(update: (current: Story) => StoryChange): Promise<boolean> {
    setIsSaving(true);
    try {
      return await onChange(update);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <Directions
        directions={story.directions ?? []}
        cast={story.cast.map(({ characterId }) => personOf(characterId))}
        isSaving={isSaving}
        isReplying={isReplying}
        isAdding={isDirecting}
        onAddingChange={onDirectingChange}
        onChange={(update) => change((current) => ({ directions: update(current.directions) }))}
      />
      <DetailsSection title={t("cast.heading")} count={isShared ? story.cast.length : undefined}>
        <ul className="sheet">
          {story.cast.map(({ characterId, isSetAside = false }) => {
            const { name, picture, hue } = personOf(characterId);
            return (
              <li key={characterId}>
                <SheetRow
                  lead={<Avatar picture={picture} hue={hue} name={name} size="sm" />}
                  name={
                    <Link className="wrap-anywhere" to={`/characters/${characterId}`}>
                      {name}
                    </Link>
                  }
                  note={isSetAside ? <State kind="plain">{t("cast.aside.state")}</State> : undefined}
                >
                  {isShared ? (
                    <button
                      type="button"
                      className="btn ghost sm"
                      aria-label={t(isSetAside ? "cast.aside.bringName" : "cast.aside.setName", { name })}
                      // Somebody has to be there to answer.
                      disabled={isSaving || (!isSetAside && activeCount === 1)}
                      onClick={() =>
                        void change((current) => ({
                          cast: setMemberAside(current.cast, characterId, !isSetAside),
                        }))
                      }
                    >
                      {t(isSetAside ? "cast.aside.bring" : "cast.aside.set")}
                    </button>
                  ) : null}
                </SheetRow>
              </li>
            );
          })}
        </ul>
        {isShared ? <p className="hint">{t("cast.aside.hint")}</p> : null}
        {isAdding ? (
          <AddCharacter
            joinable={listJoinable({ cast: story.cast.map(({ characterId }) => characterId), characters, persona })}
            // A line of its own, so the break before it takes one of the characters left.
            lineMax={LONG_TEXT_MAX - (relations ? relations.length + 1 : 0)}
            isSaving={isSaving}
            onAdd={async (characterId, line) => {
              const isKept = await change((current) => ({
                cast: addMember(current.cast, characterId),
                ...(line ? { relations: [current.relations, line].filter(Boolean).join("\n") } : {}),
              }));
              if (isKept) {
                setIsAdding(false);
              }
            }}
            onCancel={() => {
              setIsAdding(false);
            }}
          />
        ) : story.cast.length < CAST_MAX ? (
          <div>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setIsAdding(true);
              }}
            >
              <i className="ic-phosphor-user-plus" aria-hidden="true" />
              {t("cast.add.button")}
            </button>
          </div>
        ) : (
          <p className="hint">{t("cast.full", { max: CAST_MAX })}</p>
        )}
      </DetailsSection>

      {isShared ? (
        <>
          <CastText
            // The text a new character brought, or the one just saved, is where the next change starts.
            key={relations}
            label={t("cast.relations.label")}
            hint={t("cast.relations.hint")}
            saved={relations}
            isSaving={isSaving}
            modelId={story.modelId}
            getBrief={getBrief("relations")}
            onSave={(text) => change(() => ({ relations: text }))}
          />
          <TalkChoice
            value={story.talk ?? DEFAULT_TALK}
            isDisabled={isSaving}
            onChange={(talk) => void change(() => ({ talk }))}
          />
        </>
      ) : null}
      <CastText
        key={`side ${sideCharacters}`}
        label={t("cast.side.label")}
        hint={t("cast.side.hint")}
        saved={sideCharacters}
        isSaving={isSaving}
        modelId={story.modelId}
        getBrief={getBrief("side")}
        onSave={(text) => change(() => ({ sideCharacters: text }))}
      />

      <div className="details-section">{model}</div>
      <DetailsSection title={t("story.details.scenario")}>
        <p className="sheet sheet-pad details-prose">{story.scenario || t("story.details.noScenario")}</p>
      </DetailsSection>
      {persona ? (
        <DetailsSection title={t("story.details.persona")}>
          <div className="sheet">
            <SheetRow
              lead={<Avatar picture={persona.picture} hue={persona.hue} name={persona.name} size="sm" />}
              name={persona.name}
              note={persona.description}
            />
          </div>
        </DetailsSection>
      ) : null}
    </>
  );
}

/** A text about the people of the story, saved when the user says so. */
function CastText({
  label,
  hint,
  saved,
  isSaving,
  modelId,
  getBrief,
  onSave,
}: {
  label: string;
  hint: string;
  saved: string;
  isSaving: boolean;
  modelId: string;
  getBrief: () => ReturnType<typeof buildCastBrief>;
  onSave: (text: string) => Promise<boolean>;
}) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState(saved);
  return (
    <form
      className="details-section"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(text);
      }}
    >
      <DraftArea
        id={id}
        label={label}
        hint={hint}
        value={text}
        rows={3}
        max={LONG_TEXT_MAX}
        modelId={modelId}
        getBrief={getBrief}
        onChange={setText}
      />
      {text === saved ? null : (
        <div>
          <button type="submit" className="btn primary sm" disabled={isSaving}>
            {t("cast.relations.save")}
          </button>
        </div>
      )}
    </form>
  );
}

function AddCharacter({
  joinable,
  lineMax,
  isSaving,
  onAdd,
  onCancel,
}: {
  joinable: readonly Character[];
  /** The most characters the line on how the others know them can have. */
  lineMax: number;
  isSaving: boolean;
  onAdd: (characterId: string, line: string) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const id = useId();
  const [characterId, setCharacterId] = useState(joinable[0]?.id ?? "");
  const [line, setLine] = useState("");

  if (joinable.length === 0) {
    return (
      <div className="stack tight">
        <p className="hint">{t("cast.add.nobody")}</p>
        <div className="cluster">
          <Link className="btn sm" to="/characters/new">
            {t("home.createCharacter")}
          </Link>
          <button type="button" className="btn ghost sm" onClick={onCancel}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="stack tight"
      onSubmit={(event) => {
        event.preventDefault();
        void onAdd(characterId, line.trim());
      }}
    >
      <div className="field">
        <label className="label" htmlFor={`${id}-who`}>
          {t("cast.add.who")}
        </label>
        <select
          id={`${id}-who`}
          className="select"
          value={characterId}
          onChange={(event) => {
            setCharacterId(event.target.value);
          }}
        >
          {joinable.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
      </div>
      {lineMax > 0 ? (
        <TextArea
          id={`${id}-line`}
          label={t("cast.add.known")}
          hint={t("cast.add.knownHint")}
          value={line}
          max={lineMax}
          onChange={setLine}
        />
      ) : null}
      <div className="cluster">
        <button type="submit" className="btn primary sm" disabled={isSaving}>
          {t("cast.add.confirm")}
        </button>
        <button type="button" className="btn ghost sm" disabled={isSaving} onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
