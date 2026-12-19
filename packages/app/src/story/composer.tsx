import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useT } from "../i18n";
import { MESSAGE_MAX } from "../stories/schema";
import { useMediaQuery } from "./use-media-query";

export interface ComposerHandle {
  focus(): void;
  /** Whether focus is on the composer, so a screen can give it back after a reply, and only then. */
  hasFocus(): boolean;
}

export interface ComposerProps {
  /** Whether a reply is on its way, which turns Send into Stop. */
  isReplying: boolean;
  /** Why nothing can be sent, or `undefined`. */
  disabledNote: string | undefined;
  /** Sends the text; `restore` gives it back to the box when the message was never saved. */
  onSend: (text: string, restore: () => void) => void;
  onStop: () => void;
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
  { isReplying, disabledNote, onSend, onStop },
  ref,
) {
  const t = useT();
  const [text, setText] = useState("");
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
      className="stack tight composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {disabledNote ? <p className="hint">{disabledNote}</p> : null}
      <div className="cluster composer-row">
        <label className="visually-hidden" htmlFor="composer-box">
          {t("story.composer.label")}
        </label>
        <textarea
          id="composer-box"
          ref={box}
          className="textarea composer-input grow"
          value={text}
          maxLength={MESSAGE_MAX}
          disabled={disabledNote !== undefined}
          aria-describedby="composer-hint"
          rows={1}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {isReplying ? (
          <button type="button" className="btn" onClick={onStop}>
            {t("story.composer.stop")}
          </button>
        ) : (
          <button type="submit" className="btn primary" disabled={!canSend}>
            {t("story.composer.send")}
          </button>
        )}
      </div>
      <p id="composer-hint" className="hint">
        {isTouch ? t("story.composer.hintTouch") : t("story.composer.hintKeys")} {t("story.composer.billing")}
      </p>
    </form>
  );
});
