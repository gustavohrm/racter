import { useState } from "react";

import { useT } from "../i18n";
import { SHORT_TEXT_MAX } from "../memory/schema";
import type { PinnedMemory } from "../simulation";
import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";
import { Modal } from "../ui/modal";

/** What becomes of a pinned memory: the words it is kept in, or none for one that is deleted. */
export interface PinChoice {
  pin: PinnedMemory;
  text: string | undefined;
}

export interface AffectedPinsDialogProps {
  title: string;
  /** What the change does and costs. */
  message: string;
  confirmLabel: string;
  isDeletion: boolean;
  /** What was pinned from the message about to change; at least one. */
  pins: readonly PinnedMemory[];
  personOf: (id: string) => Person;
  onConfirm: (choices: PinChoice[]) => void;
  onClose: () => void;
}

/** Asks what becomes of the memories pinned from a message, before the message is changed or deleted. */
export function AffectedPinsDialog({
  title,
  message,
  confirmLabel,
  isDeletion,
  pins,
  personOf,
  onConfirm,
  onClose,
}: AffectedPinsDialogProps) {
  const t = useT();
  const [choices, setChoices] = useState(() => pins.map((pin) => ({ pin, text: pin.entry.text, isKept: true })));
  const change = (at: number, next: { text?: string; isKept?: boolean }) => {
    setChoices((current) => current.map((choice, index) => (index === at ? { ...choice, ...next } : choice)));
  };
  return (
    <Modal title={title} closeLabel={t("common.cancel")} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(choices.map(({ pin, text, isKept }) => ({ pin, text: isKept ? text.trim() : undefined })));
        }}
      >
        <p>{t(isDeletion ? "story.affected.deleted" : "story.affected.changed", { count: pins.length })}</p>
        {choices.map(({ pin, text, isKept }, at) => {
          const { name, picture, hue } = personOf(pin.characterId);
          const key = `${pin.characterId}-${pin.entryId}`;
          return (
            <fieldset key={key} className="affected-pin">
              <legend>
                <span>
                  <Avatar picture={picture} hue={hue} name={name} size="xs" />
                  <span className="wrap-anywhere">{name}</span>
                </span>
              </legend>
              <label className="affected-keep">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={isKept}
                  onChange={(event) => {
                    change(at, { isKept: event.target.checked });
                  }}
                />
                {t("story.affected.keep")}
              </label>
              {isKept ? (
                <textarea
                  className="textarea"
                  rows={2}
                  aria-label={t("story.remember.what", { names: name, count: 1 })}
                  maxLength={SHORT_TEXT_MAX}
                  value={text}
                  onChange={(event) => {
                    change(at, { text: event.target.value });
                  }}
                />
              ) : (
                <div className="affected-gone">
                  <p>
                    <del>{text}</del>
                  </p>
                  <p className="hint">{t("story.affected.gone", { name })}</p>
                </div>
              )}
            </fieldset>
          );
        })}
        {message ? <p className="hint">{message}</p> : null}
        <div className="cluster">
          <button
            type="submit"
            className={isDeletion ? "btn destructive" : "btn primary"}
            disabled={choices.some(({ text, isKept }) => isKept && !text.trim())}
          >
            {confirmLabel}
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
