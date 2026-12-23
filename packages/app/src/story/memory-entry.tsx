import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { RelationshipMeter } from "../characters/relationship-meter";
import { describeStep } from "../characters/relationship-scale";
import { useT } from "../i18n";
import type { MemoryEntry } from "../memory/schema";
import { RELATIONSHIP_LEVELS, USER } from "../stories/schema";
import { IconButton } from "../ui/icon-button";
import { State } from "../ui/sheet";
import {
  fieldsOf,
  fromDraft,
  levelsTowardUser,
  optionsOf,
  toDraft,
  type Draft,
  type Field,
  type FieldName,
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
  trust: "story.details.fields.trust",
  affection: "story.details.fields.affection",
  tension: "story.details.fields.tension",
} as const satisfies Record<FieldName, string>;

const HOLDER_LABELS = { character: "story.details.holders.character", user: "story.details.holders.user" } as const;
const STATUS_LABELS = {
  open: "story.details.statuses.open",
  kept: "story.details.statuses.kept",
  broken: "story.details.statuses.broken",
} as const;

const STATUS_KINDS = { open: "plain", kept: "good", broken: "warning" } as const;

export interface MemoryEntryRowProps {
  entry: MemoryEntry;
  /** Whose memory it is. */
  characterId: string;
  /** A name for the entry in a button, so a screen reader knows which one it acts on. */
  label: string;
  /** Saves the change, and says whether it was kept, so a refused one stays open. */
  onSave: (entry: MemoryEntry) => Promise<boolean>;
  /** Deletes the entry, or is left out for one that is not stored and so cannot be deleted. */
  onDelete?: () => Promise<void>;
}

/** One thing the character remembers, as the user can read it, change it, or delete it. */
export function MemoryEntryRow({ entry, characterId, label, onSave, onDelete }: MemoryEntryRowProps) {
  const t = useT();
  const [draft, setDraft] = useState<Draft | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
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

  async function save() {
    if (!draft) {
      return;
    }
    setIsSaving(true);
    try {
      if (await onSave(fromDraft(draft, entry))) {
        setDraft(undefined);
      }
    } finally {
      setIsSaving(false);
    }
  }

  function optionLabel(name: FieldName, value: string): string {
    if (name === "holder") {
      return t(HOLDER_LABELS[value === USER ? "user" : "character"]);
    }
    if (name === "status") {
      return t(STATUS_LABELS[value === "kept" ? "kept" : value === "broken" ? "broken" : "open"]);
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
    const id = `${prefix}-${field.name}`;
    const value = draft?.[field.name] ?? "";
    const set = (next: string) => {
      setDraft((current) => ({ ...current, [field.name]: next }));
    };
    return (
      <div key={field.name} className="field">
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
            {optionsOf(field.name, characterId).map((option) => (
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
          {fieldsOf(entry.kind).map(renderField)}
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
          <EntryText entry={entry} />
          <div className="memory-actions">
            <IconButton
              ref={editButton}
              icon="ic-phosphor-pencil-simple"
              label={t("story.details.editEntry", { label })}
              tip={t("story.details.edit")}
              onClick={() => {
                setDraft(toDraft(entry));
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

/** What an entry says, read-only. */
function EntryText({ entry }: { entry: MemoryEntry }) {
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
          <ul className="meters" aria-label={t("story.details.relationship")}>
            {RELATIONSHIP_LEVELS.map((level) => (
              <RelationshipMeter key={level} level={level} value={levelsTowardUser(entry)[level]} />
            ))}
          </ul>
        </div>
      );
    case "intention":
      return (
        <div className="intention">
          <p>{entry.text}</p>
          <p className="intention-meta">
            <State kind={STATUS_KINDS[entry.status]}>{t(STATUS_LABELS[entry.status])}</State>
            {t(HOLDER_LABELS[entry.holder === USER ? "user" : "character"])}
          </p>
        </div>
      );
    case "summary":
    case "fact":
    case "belief":
    case "episode":
      return <p>{entry.text}</p>;
  }
}
