import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { useT } from "../i18n";
import { useServices } from "../services";
import {
  addDirection,
  changeDirection,
  deleteEarlier,
  type DirectionInForce,
  isInForce,
  removeDirection,
} from "../stories/directions";
import type { Person } from "../stories/people";
import { DIRECTION_MAX, DIRECTIONS_MAX } from "../stories/schema";
import type { Direction, EarlierDirection } from "../stories/schema";
import { confirmDeletion } from "../ui/dialogs";
import { excerpt } from "../ui/excerpt";
import { IconButton } from "../ui/icon-button";
import { TextArea } from "../ui/text-area";
import { DetailsSection } from "./details-section";

/** The box a new direction is written in, for the button under the message box to focus when it is open already. */
export const NEW_DIRECTION_ID = "new-direction";

/** The most characters of a direction in the name of a button that acts on it. */
const LABEL_MAX = 40;

type DirectionsUpdate = (directions: readonly Direction[] | undefined) => Direction[];

export interface DirectionsProps {
  directions: readonly Direction[];
  /** Everyone in the story, for who a direction can be for. */
  cast: readonly Person[];
  isSaving: boolean;
  /** Whether a reply is being written, which a change to the story waits for. */
  isReplying: boolean;
  /** Whether a new one is being written. */
  isAdding: boolean;
  onAddingChange: (isAdding: boolean) => void;
  /** Changes the directions from the next reply on, and says whether that was kept. */
  onChange: (update: DirectionsUpdate) => Promise<boolean>;
}

/** How the user steers the story: the directions in force, the ones that are over, and the way to add one. */
export function Directions({
  directions,
  cast,
  isSaving,
  isReplying,
  isAdding,
  onAddingChange,
  onChange,
}: DirectionsProps) {
  const t = useT();
  const { ids, now } = useServices();
  const inForce = directions.filter(isInForce);
  const over = directions.filter((direction) => !isInForce(direction));
  const isFull = inForce.length >= DIRECTIONS_MAX;
  const isWriting = isAdding && !isFull;
  const list = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const wasWriting = useRef(isWriting);

  useEffect(() => {
    if (!isWriting && wasWriting.current) {
      (addButton.current ?? list.current)?.focus();
    }
    wasWriting.current = isWriting;
  }, [isWriting]);

  async function deleteVersion(direction: Direction, version: EarlierDirection) {
    const confirmed = await confirmDeletion({
      title: t("directions.deleteEarlier.title"),
      message: `${version.text}\n\n${t("directions.deleteEarlier.body")}`,
      confirmLabel: t("common.delete"),
    });
    if (confirmed && (await onChange((current) => deleteEarlier(current, { id: direction.id, version })))) {
      list.current?.focus();
    }
  }

  async function remove({ id }: DirectionInForce, isKept: boolean) {
    const keptAt = isKept ? { keptAt: now() } : {};
    if (await onChange((current) => removeDirection(current, { id, ...keptAt }))) {
      list.current?.focus();
    }
  }

  const waiting = isSaving && isReplying ? <p className="hint">{t("directions.waiting")}</p> : null;

  return (
    <DetailsSection title={t("directions.heading")} count={inForce.length}>
      {/* The row that had focus goes with what is removed, so the list takes it. */}
      <div ref={list} tabIndex={-1} className="directions">
        <p className="hint">{t("directions.intro")}</p>
        {isWriting ? (
          <DirectionForm
            id={NEW_DIRECTION_ID}
            cast={cast}
            isSaving={isSaving}
            waiting={waiting}
            onSave={async (written) => {
              if (await onChange((current) => addDirection(current, { ...describe(written), id: ids() }))) {
                onAddingChange(false);
              }
            }}
            onCancel={() => {
              onAddingChange(false);
            }}
          />
        ) : isFull ? (
          <p className="hint">{t("directions.full", { max: DIRECTIONS_MAX })}</p>
        ) : (
          <div>
            <button
              ref={addButton}
              type="button"
              className="btn sm"
              onClick={() => {
                onAddingChange(true);
              }}
            >
              <i className="ic-phosphor-signpost" aria-hidden="true" />
              {t("directions.add")}
            </button>
          </div>
        )}
        {inForce.length > 0 ? (
          <ul className="memories is-list" aria-label={t("directions.heading")}>
            {inForce.map((direction) => (
              <DirectionRow
                key={direction.id}
                direction={direction}
                cast={cast}
                isSaving={isSaving}
                waiting={waiting}
                onSave={({ text, characterId, isKept }) =>
                  onChange((current) =>
                    current?.some(({ id }) => id === direction.id)
                      ? changeDirection(current, {
                          id: direction.id,
                          text,
                          characterId,
                          ...(isKept ? { keptAt: now() } : {}),
                        })
                      : // The reply this waited for used it up, and what was just written is for the next one.
                        addDirection(current, { ...describe({ text, characterId, isOnce: true }), id: ids() }),
                  )
                }
                onRemove={(isKept) => remove(direction, isKept)}
              >
                <EarlierList direction={direction} isSaving={isSaving} onDelete={deleteVersion} />
              </DirectionRow>
            ))}
          </ul>
        ) : null}
        {over.length > 0 ? (
          <>
            <h4 className="meters-title">{t("directions.over")}</h4>
            <ul className="memories is-list" aria-label={t("directions.over")}>
              {over.map((direction) => (
                <li key={direction.id} className="memory">
                  <EarlierList direction={direction} isSaving={isSaving} onDelete={deleteVersion} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </DetailsSection>
  );
}

interface Written {
  text: string;
  /** Who it is for, or `undefined` for everyone. */
  characterId: string | undefined;
  isOnce: boolean;
}

function describe({ text, characterId, isOnce }: Written) {
  return { text, ...(characterId === undefined ? {} : { characterId }), ...(isOnce ? { isOnce } : {}) };
}

function DirectionRow({
  direction,
  cast,
  isSaving,
  waiting,
  onSave,
  onRemove,
  children,
}: {
  direction: DirectionInForce;
  cast: readonly Person[];
  isSaving: boolean;
  waiting: ReactNode;
  onSave: (written: Written & { isKept: boolean }) => Promise<boolean>;
  onRemove: (isKept: boolean) => Promise<void>;
  /** What it said before. */
  children: ReactNode;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState<"edit" | "remove" | undefined>(undefined);
  const lastOpen = useRef(open);
  const editButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const label = excerpt(direction.text, LABEL_MAX);
  const person = cast.find((one) => one.id === direction.characterId);
  const notes = [
    cast.length > 1 ? (person ? t("directions.forOne", { name: person.name }) : t("directions.forAll")) : "",
    direction.isOnce ? t("directions.once") : "",
  ].filter(Boolean);

  useEffect(() => {
    if (!open && lastOpen.current) {
      (lastOpen.current === "edit" ? editButton : removeButton).current?.focus();
    }
    lastOpen.current = open;
  }, [open]);

  const close = () => {
    setOpen(undefined);
  };

  async function askToRemove() {
    if (!direction.isOnce) {
      setOpen("remove");
      return;
    }
    const confirmed = await confirmDeletion({
      title: t("directions.remove.title"),
      message: `${direction.text}\n\n${t("directions.remove.onceBody")}`,
      confirmLabel: t("directions.remove.confirm"),
    });
    if (confirmed) {
      await onRemove(false);
    }
  }

  if (open === "edit") {
    return (
      <li className="memory">
        <DirectionForm
          id={id}
          direction={direction}
          cast={cast}
          isSaving={isSaving}
          waiting={waiting}
          onSave={async (written) => {
            if (await onSave(written)) {
              close();
            }
          }}
          onCancel={close}
        />
      </li>
    );
  }
  return (
    <li className="memory">
      <p>{direction.text}</p>
      {notes.length > 0 ? <p className="hint">{notes.join(" ")}</p> : null}
      {children}
      {open === "remove" ? (
        <RemoveForm isSaving={isSaving} waiting={waiting} onRemove={onRemove} onCancel={close} />
      ) : (
        <div className="memory-actions">
          <IconButton
            ref={editButton}
            icon="ic-phosphor-pencil-simple"
            label={t("directions.editOne", { label })}
            tip={t("directions.edit")}
            disabled={isSaving}
            onClick={() => {
              setOpen("edit");
            }}
          />
          <IconButton
            ref={removeButton}
            icon="ic-phosphor-trash"
            label={t("directions.removeOne", { label })}
            tip={t("directions.remove.confirm")}
            disabled={isSaving}
            onClick={() => void askToRemove()}
          />
        </div>
      )}
    </li>
  );
}

/** What a direction said before, as no longer true. */
function EarlierList({
  direction,
  isSaving,
  onDelete,
}: {
  direction: Direction;
  isSaving: boolean;
  onDelete: (direction: Direction, version: EarlierDirection) => Promise<void>;
}) {
  const t = useT();
  const { earlier = [] } = direction;
  if (earlier.length === 0) {
    return null;
  }
  return (
    <>
      {isInForce(direction) ? <p className="direction-before">{t("directions.before")}</p> : null}
      <ul className="direction-earlier">
        {earlier.map((version) => (
          <li key={`${version.until} ${version.text}`}>
            <p>{version.text}</p>
            <IconButton
              icon="ic-phosphor-trash"
              label={t("directions.deleteEarlier.one", { label: excerpt(version.text, LABEL_MAX) })}
              tip={t("common.delete")}
              disabled={isSaving}
              onClick={() => void onDelete(direction, version)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function cancelOnEscape(onCancel: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // The details would close with it.
      event.stopPropagation();
      onCancel();
    }
  };
}

/** Where a direction is written, or changed when there is one. */
function DirectionForm({
  id,
  direction,
  cast,
  isSaving,
  waiting,
  onSave,
  onCancel,
}: {
  id: string;
  direction?: DirectionInForce;
  cast: readonly Person[];
  isSaving: boolean;
  waiting: ReactNode;
  onSave: (written: Written & { isKept: boolean }) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [text, setText] = useState(direction?.text ?? "");
  const [characterId, setCharacterId] = useState(direction?.characterId);
  const [isOnce, setIsOnce] = useState(direction?.isOnce ?? false);
  const [isKept, setIsKept] = useState(false);
  const written = text.trim();
  /** Whether there is an old text to keep: one for a single reply was never how things were. */
  const canKeep = direction !== undefined && !direction.isOnce && written !== "" && written !== direction.text;

  useEffect(() => {
    form.current?.querySelector("textarea")?.focus();
  }, []);

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape from any of its fields.
    <form
      ref={form}
      className="stack tight"
      onKeyDown={cancelOnEscape(onCancel)}
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({ text: written, characterId, isOnce, isKept: canKeep && isKept });
      }}
    >
      <TextArea
        id={id}
        label={t("directions.text")}
        hint={t("directions.textHint")}
        placeholder={t("directions.placeholder")}
        value={text}
        rows={3}
        max={DIRECTION_MAX}
        isRequired
        onChange={setText}
      />
      {cast.length > 1 ? (
        <div className="field">
          <label className="label" htmlFor={`${id}-who`}>
            {t("directions.who")}
          </label>
          <select
            id={`${id}-who`}
            className="select"
            value={characterId ?? ""}
            onChange={(event) => {
              setCharacterId(event.target.value || undefined);
            }}
          >
            <option value="">{t("directions.everyone")}</option>
            {cast.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {direction ? null : (
        <Choice
          label={t("directions.duration.label")}
          hint={isOnce ? undefined : t("directions.duration.hint")}
          isSecond={isOnce}
          options={[t("directions.duration.standing"), t("directions.duration.once")]}
          onChange={setIsOnce}
        />
      )}
      {canKeep ? (
        <Choice
          label={t("directions.keep.label")}
          hint={t("directions.keep.hint")}
          isSecond={isKept}
          options={[t("directions.keep.replace"), t("directions.keep.keep")]}
          onChange={setIsKept}
        />
      ) : null}
      {waiting}
      <div className="cluster">
        <button type="submit" className="btn primary sm" disabled={isSaving || !written}>
          {t(direction ? "directions.save" : "directions.confirm")}
        </button>
        <button type="button" className="btn ghost sm" disabled={isSaving} onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

function RemoveForm({
  isSaving,
  waiting,
  onRemove,
  onCancel,
}: {
  isSaving: boolean;
  waiting: ReactNode;
  onRemove: (isKept: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [isKept, setIsKept] = useState(false);

  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape from any of its fields.
    <form
      ref={form}
      className="stack tight"
      onKeyDown={cancelOnEscape(onCancel)}
      onSubmit={(event) => {
        event.preventDefault();
        void onRemove(isKept);
      }}
    >
      <Choice
        label={t("directions.remove.title")}
        hint={t("directions.remove.hint")}
        isSecond={isKept}
        options={[t("directions.remove.forget"), t("directions.keep.keep")]}
        onChange={setIsKept}
      />
      {waiting}
      <div className="cluster">
        <button type="submit" className="btn primary sm" disabled={isSaving}>
          {t("directions.remove.confirm")}
        </button>
        <button type="button" className="btn ghost sm" disabled={isSaving} onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** One of two things to pick, the first unless said otherwise. */
function Choice({
  label,
  hint,
  options,
  isSecond,
  onChange,
}: {
  label: string;
  hint?: string;
  options: readonly [string, string];
  isSecond: boolean;
  onChange: (isSecond: boolean) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className="label">{label}</legend>
      <div className="chips">
        {options.map((option, index) => (
          <label key={option} className="chip is-plain">
            <input
              type="radio"
              className="cover-input"
              name={id}
              checked={isSecond === (index === 1)}
              onChange={() => {
                onChange(index === 1);
              }}
            />
            {option}
          </label>
        ))}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </fieldset>
  );
}
