import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { DraftWand } from "../drafting";
import type { Answered, DraftBrief } from "../drafting";
import { useT } from "../i18n";
import { useServices } from "../services";
import { MESSAGE_MAX } from "../stories/schema";
import { useMediaQuery } from "../ui/use-media-query";
import { keepUnsent, readUnsent } from "./unsent";

export interface ComposerHandle {
  focus(): void;
  /** Whether focus is on the composer, so a screen can give it back after a reply, and only then. */
  hasFocus(): boolean;
}

export interface ComposerProps {
  storyId: string;
  /** The name the user plays under, which the empty box invites them to write as. */
  personaName: string;
  /** What the character is doing in the background, shown in place of the hint, or `undefined`. */
  background: string | undefined;
  /** What sits at the end of the line under the box. */
  aside: ReactNode;
  /** Whether a reply is on its way, which turns Send into Stop. */
  isReplying: boolean;
  /** Why nothing can be sent, or `undefined`. */
  disabledNote: string | undefined;
  /** Sends the text; `restore` gives it back to the box when the message was never saved. */
  onSend: (text: string, restore: () => void) => void;
  onStop: () => void;
  /** The story's model, which also drafts. */
  modelId: string;
  /** What a draft of the message is written from. */
  getBrief: () => DraftBrief;
  /** What the message answers, shown with a draft of it. */
  answered: Answered | undefined;
  /** The story's last message, which a draft is written for. */
  about: string | undefined;
}

/**
 * Where the user writes their next message.
 *
 * @remarks
 * With a mouse and a keyboard, Enter sends and Shift+Enter starts a new line. On a touch screen the keyboard
 * has no Shift, so Enter starts a line and the button sends. The box keeps what was typed while a reply is on
 * its way, so the next message can be written meanwhile.
 */
export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  {
    storyId,
    personaName,
    background,
    aside,
    isReplying,
    disabledNote,
    onSend,
    onStop,
    modelId,
    getBrief,
    answered,
    about,
  },
  ref,
) {
  const t = useT();
  const { storage } = useServices();
  const [text, setText] = useState(() => readUnsent(storage, storyId));
  const box = useRef<HTMLTextAreaElement>(null);
  const isTouch = useMediaQuery("(pointer: coarse)");

  useImperativeHandle(ref, () => ({
    focus() {
      box.current?.focus();
    },
    hasFocus() {
      return document.activeElement === box.current;
    },
  }));

  useEffect(() => {
    keepUnsent(storage, storyId, text);
  }, [storage, storyId, text]);

  // Opening a story is asking to write in it. A touch screen would answer with its keyboard over the story.
  useEffect(() => {
    if (!isTouch) {
      box.current?.focus({ preventScroll: true });
    }
  }, [isTouch]);

  const canSend = !isReplying && !disabledNote && text.trim().length > 0;

  function send() {
    if (!canSend) {
      return;
    }
    const sent = text;
    setText("");
    onSend(sent, () => {
      setText((current) => (current ? current : sent));
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || isTouch || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    send();
  }

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {disabledNote ? <p className="hint">{disabledNote}</p> : null}
      <div className="composer-box" data-disabled={disabledNote ? "" : undefined}>
        <label className="visually-hidden" htmlFor="composer-box">
          {t("story.composer.label")}
        </label>
        <textarea
          id="composer-box"
          ref={box}
          className="composer-input"
          value={text}
          maxLength={MESSAGE_MAX}
          disabled={disabledNote !== undefined}
          placeholder={t("story.composer.placeholder", { name: personaName })}
          aria-describedby="composer-hint"
          rows={1}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {disabledNote ? null : (
          <DraftWand
            fieldId="composer-box"
            field={t("story.composer.label")}
            title={t("story.composer.draftTitle")}
            use={t("story.composer.draftUse")}
            value={text}
            max={MESSAGE_MAX}
            onChange={setText}
            getBrief={getBrief}
            answered={answered}
            about={about}
            modelId={modelId}
            isIcon
            isDisabled={isReplying}
          />
        )}
        {isReplying ? (
          <button
            key="stop"
            type="button"
            className="composer-send is-stop"
            aria-label={t("story.composer.stop")}
            onClick={onStop}
          >
            <span className="stop-mark" aria-hidden="true" />
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            className="composer-send"
            aria-label={t("story.composer.send")}
            disabled={!canSend}
          >
            <i className="ic-phosphor-arrow-up" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="composer-foot">
        <p id="composer-hint" className="composer-hint">
          {background ? (
            <span className="composer-background">{background}</span>
          ) : (
            <>
              {isTouch ? null : <span className="composer-keys">{t("story.composer.hintKeys")} </span>}
              {t("story.composer.billing")}
            </>
          )}
        </p>
        {aside}
      </div>
    </form>
  );
});
