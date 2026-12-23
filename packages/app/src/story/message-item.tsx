import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { DraftWand } from "../drafting";
import type { Answered, DraftBrief } from "../drafting";
import { useT } from "../i18n";
import { MESSAGE_MAX, USER } from "../stories/schema";
import type { Message } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { IconButton } from "../ui/icon-button";
import { MessageMarkdown } from "./message-markdown";

export interface MessageItemProps {
  message: Message;
  /** Who wrote it, as the story shows them: the persona's name, or the character's. */
  authorName: string;
  authorPicture: string | undefined;
  /** The colour chosen for the author, for when there is no picture. */
  authorHue: number | undefined;
  /** Whether this is the latest reply, the only one that can be written again. */
  canRegenerate: boolean;
  /** Whether a reply is on its way, which holds every change until it ends. */
  isBusy: boolean;
  /** Whether it was just written, so it arrives instead of appearing. */
  isNew: boolean;
  /** Whether a tap brought its actions out, which only a touch screen needs. */
  isPicked: boolean;
  onPick: () => void;
  /** What the message can be drafted from while it is edited, or none for one the player does not write. */
  getDrafting?: () => { getBrief: () => DraftBrief; answered: Answered | undefined; modelId: string };
  /** Changes the text, and says whether it was kept, so a change the user backed out of leaves the editor open. */
  onEdit: (text: string) => Promise<boolean>;
  onDelete: () => Promise<void>;
  onRegenerate: () => Promise<void>;
  /** The record of the model that wrote it, or none when there is none to mark. */
  refusal?: MessageRefusal;
}

/** Whether the player says a reply is the model refusing, and how often that model has. */
export interface MessageRefusal {
  isMarked: boolean;
  /** The model's refusals and replies so far, with this one in both. */
  refused: number;
  replies: number;
  onMark: (isRefusal: boolean) => void;
  onTryAnother: () => void;
}

/** One message of the story: who wrote it, the text, how it ended if it did not end well, and what can be done to it. */
export function MessageItem({
  message,
  authorName,
  authorPicture,
  authorHue,
  canRegenerate,
  isBusy,
  isNew,
  isPicked,
  onPick,
  getDrafting,
  onEdit,
  onDelete,
  onRegenerate,
  refusal,
}: MessageItemProps) {
  const t = useT();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const isEditing = draft !== undefined;
  const isUser = message.author === USER;

  useEffect(() => {
    if (isEditing && !wasEditing.current) {
      editor.current?.focus();
    }
    if (!isEditing && wasEditing.current) {
      editButton.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  async function save() {
    if (draft === undefined || !draft.trim()) {
      return;
    }
    if (draft === message.text) {
      setDraft(undefined);
      return;
    }
    setIsSaving(true);
    let isKept = false;
    try {
      isKept = await onEdit(draft);
    } finally {
      setIsSaving(false);
    }
    if (isKept) {
      setDraft(undefined);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      setDraft(undefined);
    }
  }

  return (
    <li
      className={`message ${isUser ? "message-user" : "message-character"}`}
      data-author={message.author}
      data-new={isNew ? "" : undefined}
      data-picked={isPicked ? "" : undefined}
      data-latest={canRegenerate ? "" : undefined}
    >
      {isUser ? (
        <span className="visually-hidden">{authorName}</span>
      ) : (
        <div className="message-author">
          <Avatar picture={authorPicture} hue={authorHue} name={authorName} size="sm" />
          <strong>{authorName}</strong>
        </div>
      )}

      {isEditing ? (
        <div className="message-editor">
          <label className="visually-hidden" htmlFor={`edit-${message.id}`}>
            {t("story.message.editLabel", { name: authorName })}
          </label>
          <textarea
            id={`edit-${message.id}`}
            ref={editor}
            className="textarea grows"
            value={draft}
            maxLength={MESSAGE_MAX}
            disabled={isSaving}
            aria-describedby={`edit-${message.id}-hint`}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <div className="cluster between">
            <p id={`edit-${message.id}-hint`} className="hint">
              {t("story.message.editHint")}
            </p>
            <div className="cluster tight">
              {getDrafting ? (
                <DraftWand
                  {...getDrafting()}
                  fieldId={`edit-${message.id}`}
                  field={t("story.composer.label")}
                  use={t("story.composer.draftUse")}
                  value={draft}
                  max={MESSAGE_MAX}
                  onChange={setDraft}
                  isDisabled={isSaving}
                />
              ) : null}
              <button
                type="button"
                className="btn ghost sm"
                disabled={isSaving}
                onClick={() => {
                  setDraft(undefined);
                }}
              >
                {t("story.message.cancel")}
              </button>
              <button
                type="button"
                className="btn primary sm"
                disabled={isSaving || !draft.trim()}
                onClick={() => void save()}
              >
                {t("story.message.save")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* A tap is a shortcut to buttons that are there for everyone, so it needs no role or key of its own. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div className="message-body" onClick={onPick}>
            {message.text ? (
              <MessageMarkdown text={message.text} />
            ) : (
              <p className="hint">{t("story.message.empty")}</p>
            )}
            {message.isStopped ? <p className="message-note">{t("story.message.stopped")}</p> : null}
            {message.isFiltered ? <p className="message-note">{t("story.message.filtered")}</p> : null}
          </div>
          {refusal?.isMarked ? (
            <div className="message-note refusal-note">
              <output>{t("story.message.refused", { refused: refusal.refused, replies: refusal.replies })}</output>
              <button type="button" onClick={refusal.onTryAnother}>
                {t("story.message.another")}
              </button>
              <button
                type="button"
                onClick={() => {
                  refusal.onMark(false);
                }}
              >
                {t("story.message.undo")}
              </button>
            </div>
          ) : null}
          <div className="message-actions">
            {canRegenerate ? (
              <IconButton
                icon="ic-phosphor-arrow-clockwise"
                label={t("story.message.regenerate")}
                disabled={isBusy}
                onClick={() => void onRegenerate()}
              />
            ) : null}
            <IconButton
              ref={editButton}
              icon="ic-phosphor-pencil-simple"
              label={t("story.message.editLabel", { name: authorName })}
              tip={t("story.message.edit")}
              disabled={isBusy}
              onClick={() => {
                setDraft(message.text);
              }}
            />
            {refusal ? (
              <IconButton
                icon={refusal.isMarked ? "ic-phosphor-fill-hand-palm" : "ic-phosphor-hand-palm"}
                className="refusal-mark"
                label={t("story.message.refusal")}
                tip={t(refusal.isMarked ? "story.message.refusalUndo" : "story.message.refusal")}
                aria-pressed={refusal.isMarked}
                onClick={() => {
                  refusal.onMark(!refusal.isMarked);
                }}
              />
            ) : null}
            <IconButton
              icon="ic-phosphor-trash"
              label={t("story.message.deleteLabel", { name: authorName })}
              tip={t("story.message.delete")}
              disabled={isBusy}
              onClick={() => void onDelete()}
            />
          </div>
        </>
      )}
    </li>
  );
}
