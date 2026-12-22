import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { useT } from "../i18n";
import { Avatar } from "../ui/avatar";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { useMediaQuery } from "../ui/use-media-query";
import { LONGER, SHORTER } from "./draft-prompts";
import { DraftText, endOf } from "./draft-text";
import { MissingWriterNote } from "./missing-writer";
import type { DraftPart, DraftTexts } from "./task";
import type { Draft } from "./use-draft";

const CHANGE_MAX = 500;
/** An idea is a sentence or a page of notes; more than that is a description already. */
const IDEA_MAX = 5000;

/** What a draft answers, shown above it. */
export interface Answered {
  name: string;
  picture: string | undefined;
  hue: number | undefined;
  text: string;
}

/** What the dialog says when it asks for an idea first. */
export interface IdeaWords {
  label: string;
  /** An idea somebody could have. */
  placeholder: string;
  hint?: string;
  start: string;
}

export interface DraftDialogProps<K extends string> {
  draft: Draft<K>;
  title: string;
  /** What the button that accepts a version says. */
  use: string;
  answered?: Answered;
  idea?: IdeaWords;
  /** The field that gets the focus once a version is used. */
  fieldId: string;
}

/** Shows where an accepted text went: the field fades in with it. */
function settleOn(field: HTMLElement, isTouch: boolean) {
  // A touch screen would answer the focus with its keyboard.
  if (isTouch) {
    field.scrollIntoView?.({ block: "nearest" });
  } else {
    field.focus();
  }
  if (typeof field.animate === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    field.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 600, easing: "ease-out" });
  }
}

/**
 * One draft and its follow-ups: what it answers, the version in view, and what can be done with it.
 *
 * @remarks
 * It knows nothing about what is drafted beyond the parts it is given, so it serves a message as it serves a whole
 * character. Closing it any other way than Discard keeps every version, because a paid draft must not be lost to a
 * stray click.
 */
export function DraftDialog<K extends string>(props: DraftDialogProps<K>) {
  // On the page itself, so the form around the field never takes the dialog's buttons for its own.
  return props.draft.isOpen ? createPortal(<OpenDialog {...props} />, document.body) : null;
}

function OpenDialog<K extends string>({ draft, title, use, answered, idea, fieldId }: DraftDialogProps<K>) {
  const t = useT();
  const id = useId();
  const isTouch = useMediaQuery("(pointer: coarse)");
  const [change, setChange] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ideaBox = useRef<HTMLTextAreaElement>(null);
  const isUsing = useRef(false);
  /** Whether the press began on the page behind, so that selecting text past the edge does not close it. */
  const isOutside = useRef(false);

  const { writing, versions, at, isAsking } = draft;
  const version = versions[at];
  const isWriting = writing !== undefined;
  const hasArrived = writing !== undefined && writing.parts.some(({ id: part }) => writing.texts[part]);
  // Until the new version starts to arrive, the one it is made from stays, so the page does not jump.
  const shown = writing && (hasArrived || !version) ? writing : version;
  const asked = writing ? writing.asked : version?.asked;
  const isSingle = shown?.parts.length === 1;

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    if (typeof element?.showModal === "function") {
      element.showModal();
    } else {
      element?.setAttribute("open", "");
    }
    return () => {
      // While it is modal, nothing on the page behind can take the focus.
      element?.close?.();
      const field = isUsing.current ? document.getElementById(fieldId) : null;
      if (field) {
        settleOn(field, isTouch);
      } else if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- it opens once, and closes by leaving.
  }, []);

  useEffect(() => {
    if (isTouch) {
      dialog.current?.focus();
    } else {
      (isAsking ? ideaBox : input).current?.focus();
    }
  }, [isAsking, isTouch]);

  /** A version is read from its start; one being written stays where the reader has it. */
  function goToTop() {
    if (body.current) {
      body.current.scrollTop = 0;
    }
  }

  /** The button that was pressed is about to be disabled or gone, which would drop the focus. */
  function readyForChange() {
    if (!isTouch) {
      input.current?.focus();
    }
  }

  function revise(words: string, name?: string) {
    if (!isWriting) {
      setChange("");
      goToTop();
      readyForChange();
      draft.revise(words, name);
    }
  }

  const canStart = draft.idea.trim() !== "";

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- Escape is the key for it, which the browser turns into onCancel.
    <dialog
      ref={dialog}
      className="draft-dialog"
      aria-labelledby={`${id}-title`}
      aria-busy={isWriting}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        draft.close();
      }}
      onKeyDown={(event) => {
        // The page has uses of its own for Escape, such as closing a panel, and this one is the dialog's.
        if (event.key === "Escape") {
          event.stopPropagation();
        }
      }}
      onPointerDown={(event) => {
        isOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && isOutside.current) {
          draft.close();
        }
      }}
    >
      <div className="draft-box">
        <div className="draft-head">
          <h2 id={`${id}-title`}>{title}</h2>
          {versions.length > 1 ? (
            <div className="draft-steps">
              <Step
                icon="ic-phosphor-caret-left"
                label={t("drafting.previous")}
                isOff={isWriting || at === 0}
                onClick={() => {
                  goToTop();
                  draft.show(at - 1);
                }}
              />
              <span>{t("drafting.position", { at: at + 1, count: versions.length })}</span>
              <Step
                icon="ic-phosphor-caret-right"
                label={t("drafting.next")}
                isOff={isWriting || at === versions.length - 1}
                onClick={() => {
                  goToTop();
                  draft.show(at + 1);
                }}
              />
            </div>
          ) : null}
        </div>

        <output className="visually-hidden">
          {isWriting ? t("drafting.writing") : version && !version.isOwn ? t("drafting.ready", { at: at + 1 }) : ""}
        </output>

        <div className="draft-body" ref={body}>
          {answered?.text ? (
            <div className="draft-answered">
              <Avatar picture={answered.picture} hue={answered.hue} name={answered.name} size="sm" />
              <p>
                <span className="visually-hidden">{answered.name}: </span>
                <DraftText text={endOf(answered.text)} />
              </p>
            </div>
          ) : null}

          {isAsking && idea ? (
            <div className="draft-idea">
              <label className="visually-hidden" htmlFor={`${id}-idea`}>
                {idea.label}
              </label>
              <textarea
                id={`${id}-idea`}
                ref={ideaBox}
                rows={3}
                value={draft.idea}
                maxLength={IDEA_MAX}
                placeholder={idea.placeholder}
                aria-describedby={idea.hint ? `${id}-hint` : undefined}
                onChange={(event) => {
                  draft.setIdea(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !isTouch && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    draft.start();
                  }
                }}
              />
              {idea.hint ? (
                <p id={`${id}-hint`} className="hint">
                  {idea.hint}
                </p>
              ) : null}
            </div>
          ) : null}

          {shown ? (
            <div className="draft-version" data-old={isWriting && !hasArrived && version ? "" : undefined}>
              {asked ? (
                <p className="draft-asked">
                  <i className="ic-phosphor-magic-wand" aria-hidden="true" />
                  <span>{asked}</span>
                </p>
              ) : version?.isOwn && !hasArrived ? (
                <p className="draft-asked">
                  <i className="ic-phosphor-pencil-simple" aria-hidden="true" />
                  <span>{t("drafting.own")}</span>
                </p>
              ) : null}
              <div key={hasArrived ? versions.length : at} className={isSingle ? "draft-single" : "draft-parts"}>
                {shown.parts.map((part) => (
                  <Part
                    key={part.id}
                    part={part}
                    texts={shown.texts}
                    isWriting={hasArrived || (isWriting && !version)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {version?.isCut && !isWriting ? <p className="hint">{t("drafting.cut")}</p> : null}
          {draft.missing ? <MissingWriterNote missing={draft.missing} onModel={draft.retry} /> : null}
          {draft.problem ? (
            <ErrorAlert
              message={draft.problem}
              onRetry={
                isAsking
                  ? undefined
                  : () => {
                      draft.retry();
                    }
              }
            />
          ) : null}
        </div>

        {isAsking && idea ? (
          <div className="draft-foot">
            <div className="draft-acts">
              <span className="draft-gap" />
              <button type="button" className="btn ghost" onClick={draft.discard}>
                {t("common.cancel")}
              </button>
              <button type="button" className="btn primary" disabled={!canStart} onClick={draft.start}>
                {idea.start}
              </button>
            </div>
          </div>
        ) : (
          <div className="draft-foot">
            <div className="draft-change">
              <input
                ref={input}
                aria-label={t("drafting.change")}
                placeholder={t("drafting.change")}
                value={change}
                maxLength={CHANGE_MAX}
                autoComplete="off"
                enterKeyHint="send"
                onChange={(event) => {
                  setChange(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && change.trim() && version) {
                    revise(change.trim());
                  }
                }}
              />
              {isWriting ? (
                <button
                  key="stop"
                  type="button"
                  className="composer-send is-stop"
                  aria-label={t("drafting.stop")}
                  onClick={() => {
                    readyForChange();
                    draft.stop();
                  }}
                >
                  <span className="stop-mark" aria-hidden="true" />
                </button>
              ) : (
                <button
                  key="send"
                  type="button"
                  className="composer-send"
                  aria-label={t("drafting.apply")}
                  disabled={!change.trim() || !version}
                  onClick={() => {
                    revise(change.trim());
                  }}
                >
                  <i className="ic-phosphor-arrow-up" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="draft-acts">
              {(
                [
                  ["shorter", SHORTER],
                  ["longer", LONGER],
                  ["again", ""],
                ] as const
              ).map(([name, words]) => (
                <button
                  key={name}
                  type="button"
                  className="draft-act"
                  disabled={isWriting || !version}
                  onClick={() => {
                    revise(words, t(`drafting.${name}`));
                  }}
                >
                  {t(`drafting.${name}`)}
                </button>
              ))}
              <span className="draft-gap" />
              <button type="button" className="btn ghost" onClick={draft.isUsed ? draft.close : draft.discard}>
                {draft.isUsed ? t("drafting.close") : t("drafting.discard")}
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={isWriting || !version}
                onClick={() => {
                  isUsing.current = true;
                  draft.use();
                }}
              >
                {use}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** One way through the versions. It keeps the focus at either end, where a disabled button would drop it. */
function Step({ icon, label, isOff, onClick }: { icon: string; label: string; isOff: boolean; onClick: () => void }) {
  return (
    <IconButton
      icon={icon}
      label={label}
      tip=""
      aria-disabled={isOff}
      onClick={() => {
        if (!isOff) {
          onClick();
        }
      }}
    />
  );
}

/** One part of a version, under its name when it has one, or the shape of it while nothing has come. */
function Part<K extends string>({
  part,
  texts,
  isWriting,
}: {
  part: DraftPart<K>;
  texts: DraftTexts<K>;
  isWriting: boolean;
}): ReactNode {
  const text = texts[part.id];
  const content = text ? (
    <p>
      <DraftText text={text} isWriting={isWriting} />
      {isWriting ? <span className="stream-cursor" aria-hidden="true" /> : null}
    </p>
  ) : isWriting && part.label ? (
    <p className="draft-ghost" aria-hidden="true" />
  ) : isWriting ? (
    <p>
      <span className="stream-cursor" aria-hidden="true" />
    </p>
  ) : null;

  if (!part.label) {
    return content;
  }
  // A part the model left empty is not worth a heading.
  return content ? (
    <section data-part={part.id}>
      <h3>{part.label}</h3>
      {content}
    </section>
  ) : null;
}
