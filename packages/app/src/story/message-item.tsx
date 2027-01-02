import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { DraftWand } from "../drafting";
import type { Answered, DraftBrief } from "../drafting";
import { i18n, useT } from "../i18n";
import type { Person } from "../stories/people";
import { MESSAGE_MAX, USER } from "../stories/schema";
import type { Message } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { IconButton } from "../ui/icon-button";
import { Menu } from "../ui/menu";
import { HeardEditor } from "./heard-editor";
import { MessageMarkdown } from "./message-markdown";

export interface MessageItemProps {
  message: Message;
  /** Who wrote it: the player's persona, or a character. */
  author: Person;
  /** In a story of several characters, who else could have heard it. */
  audience?: MessageAudience;
  /** Whether it is the story's last message, whose actions stay in view. */
  isLatest: boolean;
  /** Whether it is a reply given since the player's last message, which can be written again. */
  canRegenerate: boolean;
  /** Whether a reply is on its way, which holds every change until it ends. */
  isBusy: boolean;
  /** Whether it was just written, so it arrives instead of appearing. */
  isNew: boolean;
  /** Whether a tap brought its actions out, which only a touch screen needs. */
  isPicked: boolean;
  /** Whether the reader was brought here from a panel; it takes the focus, and tells when it loses it. */
  isShown: boolean;
  onLeave: () => void;
  onPick: () => void;
  /** What the message can be drafted from while it is edited, or none for one the player does not write. */
  getDrafting?: () => { getBrief: () => DraftBrief; answered: Answered | undefined; modelId: string };
  /** Changes the text, and says whether it was kept, so a change the user backed out of leaves the editor open. */
  onEdit: (text: string) => Promise<boolean>;
  onDelete: () => Promise<void>;
  /** Starts a branch that goes on from this message. */
  onBranch: () => void;
  /** Starts a branch in which the message says this instead, and says whether it did. */
  onTryBranch: (text: string) => Promise<boolean>;
  /** Writes it again, by the same character or by another. */
  onRegenerate: (answerFrom?: string) => Promise<void>;
  /** The arrows between its versions, for a reply that has several and can still move between them. */
  steps?: ReactNode;
  /** The versions of a reply the player has answered, which a button opens. */
  pastVersions?: { count: number; onOpen: () => void };
  /** The other characters who could give this reply in its place. */
  answerers?: readonly Person[];
  /** Asks what of it is to be remembered for good, or is left out for one nobody in the story heard. */
  onRemember?: (opener: HTMLButtonElement) => void;
  /** Who just had it pinned, and the way to it in their memory. */
  remembered?: { names: readonly string[]; onShow: (opener: HTMLButtonElement) => void };
  /** The record of the model that wrote it, or none when there is none to mark. */
  refusal?: MessageRefusal;
}

/** The rest of the cast, whom the author of a message spoke in front of, or did not. */
export interface MessageAudience {
  others: readonly Person[];
  /** Those of them who take part now; only they are missed when they did not hear. */
  activeIds: readonly string[];
  /** Corrects who heard it, and says whether that was kept. */
  onChange: (heardBy: string[]) => Promise<boolean>;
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
  author,
  audience,
  isLatest,
  canRegenerate,
  isBusy,
  isNew,
  isPicked,
  isShown,
  onLeave,
  onPick,
  getDrafting,
  onEdit,
  onDelete,
  onBranch,
  onTryBranch,
  onRegenerate,
  steps,
  pastVersions,
  answerers = [],
  onRemember,
  remembered,
  refusal,
}: MessageItemProps) {
  const t = useT();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [isCorrectingHeard, setIsCorrectingHeard] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const heardButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const wasCorrectingHeard = useRef(false);
  const isEditing = draft !== undefined;
  const isUser = message.author === USER;
  const authorName = author.name;
  const isPrivate = audience?.others.some(({ id }) => audience.activeIds.includes(id) && !message.heardBy.includes(id));
  const listeners = audience?.others.filter(({ id }) => message.heardBy.includes(id)).map(({ name }) => name) ?? [];

  useEffect(() => {
    if (isEditing && !wasEditing.current) {
      editor.current?.focus();
    }
    if (!isEditing && wasEditing.current) {
      editButton.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  useEffect(() => {
    if (!isCorrectingHeard && wasCorrectingHeard.current) {
      heardButton.current?.focus();
    }
    wasCorrectingHeard.current = isCorrectingHeard;
  }, [isCorrectingHeard]);

  useEffect(() => {
    if (isShown) {
      row.current?.scrollIntoView?.({ block: "center" });
      row.current?.focus({ preventScroll: true });
    }
  }, [isShown]);

  async function save(keep: (text: string) => Promise<boolean>) {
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
      isKept = await keep(draft);
    } finally {
      setIsSaving(false);
    }
    if (isKept) {
      setDraft(undefined);
    }
  }

  /** Saves who heard the message, and ends the editing with it unless the text was changed too. */
  async function saveHeard(onChange: (heardBy: string[]) => Promise<boolean>, heardBy: string[]) {
    const isKept = await onChange(heardBy);
    if (isKept && draft === message.text) {
      setDraft(undefined);
    }
    return isKept;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      setDraft(undefined);
    }
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- losing the focus only takes the mark away
    <li
      ref={row}
      tabIndex={isShown ? -1 : undefined}
      data-shown={isShown ? "" : undefined}
      onBlur={isShown ? onLeave : undefined}
      className={`message ${isUser ? "message-user" : "message-character"}`}
      data-message={message.id}
      data-author={message.author}
      data-new={isNew ? "" : undefined}
      data-picked={isPicked ? "" : undefined}
      data-latest={isLatest && canRegenerate ? "" : undefined}
    >
      {isUser ? (
        <span className="visually-hidden">{authorName}</span>
      ) : (
        <div className="message-author">
          <Avatar picture={author.picture} hue={author.hue} name={authorName} size="sm" />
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
          {audience && isCorrectingHeard ? (
            <HeardEditor
              others={audience.others}
              heardBy={message.heardBy}
              onSave={(heardBy) => saveHeard(audience.onChange, heardBy)}
              onCancel={() => {
                setIsCorrectingHeard(false);
              }}
            />
          ) : (
            <div className="cluster between">
              <div className="message-editor-notes">
                <p id={`edit-${message.id}-hint`} className="hint">
                  {t("story.message.editHint")}
                </p>
                {audience ? (
                  <button
                    ref={heardButton}
                    type="button"
                    className="btn sm"
                    disabled={isSaving}
                    onClick={() => {
                      setIsCorrectingHeard(true);
                    }}
                  >
                    {t("story.heard.button")}
                  </button>
                ) : null}
              </div>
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
                  className="btn sm"
                  disabled={isSaving || !draft.trim() || draft === message.text}
                  onClick={() => void save(onTryBranch)}
                >
                  {t("story.message.tryBranch")}
                </button>
                <button
                  type="button"
                  className="btn primary sm"
                  disabled={isSaving || !draft.trim()}
                  onClick={() => void save(onEdit)}
                >
                  {t("story.message.save")}
                </button>
              </div>
            </div>
          )}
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
            {isPrivate ? (
              <p className="message-note heard-by">
                <i className="ic-phosphor-ear" aria-hidden="true" />
                {listeners.length > 0
                  ? t("story.heard.by", { names: i18n.formatList(listeners) })
                  : t("story.heard.nobody")}
              </p>
            ) : null}
            {message.isStopped ? <p className="message-note">{t("story.message.stopped")}</p> : null}
            {message.isFiltered ? <p className="message-note">{t("story.message.filtered")}</p> : null}
          </div>
          {steps}
          {remembered ? (
            <div className="message-note refusal-note">
              <span>{t("story.remember.done", { names: i18n.formatList([...remembered.names]) })}</span>
              <button
                type="button"
                onClick={(event) => {
                  remembered.onShow(event.currentTarget);
                }}
              >
                {t("story.remember.show")}
              </button>
            </div>
          ) : null}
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
            {canRegenerate && answerers.length > 0 ? (
              <Menu
                icon="ic-phosphor-user-switch"
                label={t("story.message.anotherVoice")}
                tip={t("story.message.anotherVoice")}
                isDisabled={isBusy}
                items={answerers.map(({ id, name, picture, hue }) => ({
                  label: name,
                  icon: <Avatar picture={picture} hue={hue} name={name} size="xs" />,
                  onSelect: () => void onRegenerate(id),
                }))}
              />
            ) : null}
            {pastVersions ? (
              <IconButton
                icon="ic-phosphor-cards"
                label={t("story.versions.count", { count: pastVersions.count })}
                onClick={pastVersions.onOpen}
              />
            ) : null}
            <IconButton
              icon="ic-phosphor-git-branch"
              label={t("story.message.branch")}
              disabled={isBusy}
              onClick={onBranch}
            />
            {onRemember ? (
              <IconButton
                icon="ic-phosphor-push-pin"
                label={t("story.remember.title")}
                disabled={isBusy}
                onClick={(event) => {
                  onRemember(event.currentTarget);
                }}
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
                setIsCorrectingHeard(false);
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
