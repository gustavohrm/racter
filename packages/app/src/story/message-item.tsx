import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useT } from "../i18n";
import { MESSAGE_MAX } from "../stories/schema";
import type { Message } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { MessageMarkdown } from "./message-markdown";

export interface MessageItemProps {
  message: Message;
  /** Who wrote it, as the story shows them: the persona's name, or the character's. */
  authorName: string;
  authorPicture: string | undefined;
  /** Whether this is the latest reply, the only one that can be written again. */
  canRegenerate: boolean;
  /** Whether a reply is on its way, which holds every change until it ends. */
  isBusy: boolean;
  /** Changes the text, and says whether it was kept, so a change the user backed out of leaves the editor open. */
  onEdit: (text: string) => Promise<boolean>;
  onDelete: () => Promise<void>;
  onRegenerate: () => Promise<void>;
}

/** One message of the story: who wrote it, the text, how it ended if it did not end well, and what can be done to it. */
export function MessageItem({
  message,
  authorName,
  authorPicture,
  canRegenerate,
  isBusy,
  onEdit,
  onDelete,
  onRegenerate,
}: MessageItemProps) {
  const t = useT();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const isEditing = draft !== undefined;
  const isUser = message.author === "user";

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
    <li className={`message ${isUser ? "message-user" : "message-character"}`} data-author={message.author}>
      <div className="cluster message-author">
        <Avatar picture={authorPicture} name={authorName} />
        <strong>{authorName}</strong>
      </div>

      {isEditing ? (
        <div className="stack tight">
          <label className="visually-hidden" htmlFor={`edit-${message.id}`}>
            {t("story.message.editLabel", { name: authorName })}
          </label>
          <textarea
            id={`edit-${message.id}`}
            ref={editor}
            className="textarea composer-input"
            value={draft}
            maxLength={MESSAGE_MAX}
            disabled={isSaving}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <p className="hint">{t("story.message.editHint")}</p>
          <div className="cluster">
            <button
              type="button"
              className="btn primary sm"
              disabled={isSaving || !draft.trim()}
              onClick={() => void save()}
            >
              {t("story.message.save")}
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={isSaving}
              onClick={() => {
                setDraft(undefined);
              }}
            >
              {t("story.message.cancel")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {message.text ? <MessageMarkdown text={message.text} /> : <p className="hint">{t("story.message.empty")}</p>}
          {message.isStopped ? <p className="message-note">{t("story.message.stopped")}</p> : null}
          {message.isFiltered ? <p className="message-note">{t("story.message.filtered")}</p> : null}
          <div className="cluster message-actions">
            <button
              ref={editButton}
              type="button"
              className="btn sm"
              disabled={isBusy}
              aria-label={t("story.message.editLabel", { name: authorName })}
              onClick={() => {
                setDraft(message.text);
              }}
            >
              {t("story.message.edit")}
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={isBusy}
              aria-label={t("story.message.deleteLabel", { name: authorName })}
              onClick={() => void onDelete()}
            >
              {t("story.message.delete")}
            </button>
            {canRegenerate ? (
              <button type="button" className="btn sm" disabled={isBusy} onClick={() => void onRegenerate()}>
                {t("story.message.regenerate")}
              </button>
            ) : null}
          </div>
        </>
      )}
    </li>
  );
}
