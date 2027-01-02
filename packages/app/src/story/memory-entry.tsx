import { Fragment, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { RelationshipMeter } from "../characters/relationship-meter";
import { describeStep } from "../characters/relationship-scale";
import { t as translate, useT } from "../i18n";
import { isPinned as isEntryPinned } from "../memory/pins";
import type { MemoryEntry } from "../memory/schema";
import { RELATIONSHIP_LEVELS, USER } from "../stories/schema";
import { IconButton } from "../ui/icon-button";
import { State } from "../ui/sheet";
import {
  fieldsOf,
  fromDraft,
  keyOf,
  levelsToward,
  optionsOf,
  toDraft,
  type Draft,
  type Field,
  type FieldName,
  type MemoryCircle,
} from "./memory-fields";

const FIELD_LABELS = {
  place: "story.details.fields.place",
  present: "story.details.fields.present",
  time: "story.details.fields.time",
  situation: "story.details.fields.situation",
  text: "story.details.fields.text",
  mood: "story.details.fields.mood",
  importance: "story.details.fields.importance",
  intensity: "story.details.fields.intensity",
  holder: "story.details.fields.holder",
  status: "story.details.fields.status",
  against: "story.details.fields.against",
  depth: "story.details.fields.depth",
  mends: "story.details.fields.mends",
  stage: "story.details.fields.stage",
  trust: "story.details.fields.trust",
  affection: "story.details.fields.affection",
  tension: "story.details.fields.tension",
} as const satisfies Record<FieldName, string>;

const STATUS_LABELS = {
  open: "story.details.statuses.open",
  kept: "story.details.statuses.kept",
  broken: "story.details.statuses.broken",
} as const;

const STATUS_KINDS = { open: "plain", kept: "good", broken: "warning" } as const;

const STAGE_KINDS = { open: "warning", softened: "plain", forgiven: "good" } as const;

export interface MemoryEntryRowProps {
  entry: MemoryEntry;
  /** Whose memory it is, and who else is in the story. */
  circle: MemoryCircle;
  /** A name for the entry in a button, so a screen reader knows which one it acts on. */
  label: string;
  /** Saves the change, and says whether it was kept, so a refused one stays open. */
  onSave: (entry: MemoryEntry) => Promise<boolean>;
  /** What was said just before a grudge began, and the way to it in the story. */
  origin?: { text: string; onShow: () => void };
  /** Takes the reader to the message it comes from, or is left out for one that comes from none. */
  onShowSource?: () => void;
  /** Pins the entry or takes the pin off, and is left out for one that cannot be pinned. */
  onPin?: (isPinned: boolean) => Promise<unknown>;
  /** Deletes the entry, or is left out for one that is not stored and so cannot be deleted. */
  onDelete?: () => Promise<void>;
}

/** One thing the character remembers, as the user can read it, change it, or delete it. */
export function MemoryEntryRow({
  entry,
  circle,
  label,
  origin,
  onShowSource,
  onSave,
  onPin,
  onDelete,
}: MemoryEntryRowProps) {
  const t = useT();
  const [draft, setDraft] = useState<Draft | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const pinButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const isPinning = useRef(false);
  const isPinned = isEntryPinned(entry);
  const prefix = useId();
  const isEditing = draft !== undefined;

  useEffect(() => {
    if (isEditing && !wasEditing.current) {
      form.current?.querySelector<HTMLElement>("textarea, input, select")?.focus();
    }
    if (!isEditing && wasEditing.current) {
      editButton.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  // The entry moves to its place in the list, and whoever pressed the button goes with it.
  useEffect(() => {
    if (isPinning.current) {
      isPinning.current = false;
      pinButton.current?.focus();
    }
  }, [isPinned]);

  async function save() {
    if (!draft) {
      return;
    }
    setIsSaving(true);
    try {
      if (await onSave(fromDraft(draft, entry, circle))) {
        setDraft(undefined);
      }
    } finally {
      setIsSaving(false);
    }
  }

  function optionLabel(name: FieldName, value: string): string {
    if (name === "holder") {
      return nameHolder(value, circle);
    }
    if (name === "status") {
      return t(STATUS_LABELS[value === "kept" ? "kept" : value === "broken" ? "broken" : "open"]);
    }
    if (name === "against") {
      return nameOther(value, circle);
    }
    if (name === "depth") {
      return t(`story.details.depths.${value === "slight" || value === "hurt" ? value : "betrayal"}`);
    }
    if (name === "stage") {
      return t(`story.details.stages.${value === "softened" || value === "forgiven" ? value : "open"}`);
    }
    if (name === "trust" || name === "affection" || name === "tension") {
      return describeStep(name, Number(value));
    }
    return value;
  }

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      setDraft(undefined);
    }
  }

  function renderField(field: Field) {
    const key = keyOf(field);
    const id = `${prefix}-${field.name}-${field.person ?? ""}`;
    const value = draft?.[key] ?? "";
    const set = (next: string) => {
      setDraft((current) => ({ ...current, [key]: next }));
    };
    return (
      <div key={key} className="field">
        <label className="label" htmlFor={id}>
          {t(FIELD_LABELS[field.name])}
        </label>
        {field.type === "select" ? (
          <select
            id={id}
            className="select"
            value={value}
            onKeyDown={cancelOnEscape}
            onChange={(event) => {
              set(event.target.value);
            }}
          >
            {optionsOf(field.name, circle).map((option) => (
              <option key={option} value={option}>
                {optionLabel(field.name, option)}
              </option>
            ))}
          </select>
        ) : field.type === "text" ? (
          <input
            id={id}
            className="ipt"
            value={value}
            maxLength={field.max}
            onKeyDown={cancelOnEscape}
            onChange={(event) => {
              set(event.target.value);
            }}
          />
        ) : (
          <textarea
            id={id}
            className="textarea"
            rows={field.type === "lines" ? 3 : 4}
            value={value}
            maxLength={field.max}
            onKeyDown={cancelOnEscape}
            onChange={(event) => {
              set(event.target.value);
            }}
          />
        )}
      </div>
    );
  }

  const fields = fieldsOf(entry.kind, circle);
  const isShared = circle.others.length > 1;

  return (
    <li className="memory" data-kind={entry.kind}>
      {isEditing ? (
        <form
          ref={form}
          className="stack tight"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {fields.filter(({ person }) => person === undefined || !isShared).map(renderField)}
          {entry.kind === "emotions" && isShared
            ? circle.others.map(({ id, name }) => (
                <fieldset key={id} className="stack tight">
                  <legend className="label">{t("story.details.toward", { name })}</legend>
                  {fields.filter(({ person }) => person === id).map(renderField)}
                </fieldset>
              ))
            : null}
          <div className="cluster">
            <button type="submit" className="btn primary sm" disabled={isSaving}>
              {t("story.details.save")}
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={isSaving}
              onClick={() => {
                setDraft(undefined);
              }}
            >
              {t("story.details.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <EntryText entry={entry} circle={circle} origin={origin} />
          {isPinned ? (
            <p className="memory-pin">
              <i className="ic-phosphor-fill-push-pin" aria-hidden="true" />
              {t("story.details.pinnedMark")}
            </p>
          ) : null}
          <div className="memory-actions">
            {onShowSource ? (
              <IconButton
                icon="ic-phosphor-chat-text"
                label={t("story.details.showSourceEntry", { label })}
                tip={t("story.details.showSource")}
                onClick={onShowSource}
              />
            ) : null}
            {onPin ? (
              <IconButton
                ref={pinButton}
                icon={isPinned ? "ic-phosphor-push-pin-slash" : "ic-phosphor-push-pin"}
                label={t(isPinned ? "story.details.unpinEntry" : "story.details.pinEntry", { label })}
                tip={t(isPinned ? "story.details.unpin" : "story.details.pin")}
                onClick={() => {
                  isPinning.current = true;
                  void onPin(!isPinned);
                }}
              />
            ) : null}
            <IconButton
              ref={editButton}
              icon="ic-phosphor-pencil-simple"
              label={t("story.details.editEntry", { label })}
              tip={t("story.details.edit")}
              onClick={() => {
                setDraft(toDraft(entry, circle));
              }}
            />
            {onDelete ? (
              <IconButton
                icon="ic-phosphor-trash"
                label={t("story.details.deleteEntry", { label })}
                tip={t("common.delete")}
                onClick={() => void onDelete()}
              />
            ) : null}
          </div>
        </>
      )}
    </li>
  );
}

/** Who a promise or a plan belongs to. With one character in the story, "you" and "the character" say it. */
function nameHolder(holder: string, { self, others }: MemoryCircle): string {
  if (holder === USER) {
    return translate("story.details.holders.user");
  }
  return others.length > 1
    ? ([self, ...others].find(({ id }) => id === holder)?.name ?? translate("home.unknownCharacter"))
    : translate("story.details.holders.character");
}

/** Who else in the story something is about, by name. */
function nameOther(person: string, { others }: MemoryCircle): string {
  return others.find(({ id }) => id === person)?.name ?? translate("home.unknownCharacter");
}

/** What an entry says, read-only. */
export function EntryText({
  entry,
  circle,
  origin,
  isNamed = circle.others.length > 1,
}: Pick<MemoryEntryRowProps, "entry" | "circle" | "origin"> & {
  /** Whether feelings say whom they are toward, which goes without saying in a story with nobody else. */
  isNamed?: boolean;
}) {
  const t = useT();
  switch (entry.kind) {
    case "scene":
      return (
        <div className="scene">
          <p className="scene-place">
            <i className="ic-phosphor-map-pin" aria-hidden="true" />
            {entry.place}
          </p>
          <p>{entry.situation}</p>
          {entry.time ? (
            <p className="scene-fact">
              <i className="ic-phosphor-clock" aria-hidden="true" />
              {entry.time}
            </p>
          ) : null}
          {entry.present.length > 0 ? (
            <p className="scene-fact">
              <i className="ic-phosphor-users" aria-hidden="true" />
              <span className="visually-hidden">{t("story.details.present")}: </span>
              {entry.present.join(", ")}
            </p>
          ) : null}
        </div>
      );
    case "emotions":
      return (
        <div className="mood">
          <p className="mood-text">{entry.mood}</p>
          {circle.others.map(({ id, name }) => (
            <Fragment key={id}>
              {isNamed ? <h4 className="meters-title">{t("story.details.toward", { name })}</h4> : null}
              <ul
                className="meters"
                aria-label={isNamed ? t("story.details.toward", { name }) : t("story.details.relationship")}
              >
                {RELATIONSHIP_LEVELS.map((level) => (
                  <RelationshipMeter key={level} level={level} value={levelsToward(entry, id, circle)[level]} />
                ))}
              </ul>
            </Fragment>
          ))}
        </div>
      );
    case "intention":
      return (
        <div className="intention">
          <p>{entry.text}</p>
          <p className="intention-meta">
            <State kind={STATUS_KINDS[entry.status]}>{t(STATUS_LABELS[entry.status])}</State>
            {nameHolder(entry.holder, circle)}
          </p>
        </div>
      );
    case "grudge":
      return (
        <div className="intention">
          <p>{entry.text}</p>
          <p className="intention-meta">
            <State kind={STAGE_KINDS[entry.status]}>{t(`story.details.stages.${entry.status}`)}</State>
            {t(`story.details.depthsBy.${entry.depth}`, { name: nameOther(entry.person, circle) })}
          </p>
          {entry.mends.trim() && entry.status !== "forgiven" ? (
            <p className="hint">{t("story.details.mends", { mends: entry.mends })}</p>
          ) : null}
          {origin ? (
            <button type="button" className="memory-origin" onClick={origin.onShow}>
              <i className="ic-phosphor-arrow-bend-up-left" aria-hidden="true" />
              <span>{t("story.details.beganAfter", { text: origin.text })}</span>
            </button>
          ) : null}
        </div>
      );
    case "summary":
    case "fact":
    case "belief":
    case "episode":
      return <p>{entry.text}</p>;
  }
}
