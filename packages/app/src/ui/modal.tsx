import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { IconButton } from "./icon-button";

export interface ModalProps {
  title: string;
  /** Names the button that closes it. */
  closeLabel: string;
  /** Whether it takes the room for two things next to each other. */
  isWide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Something to read and choose from over the page, which a press beside it or Escape closes, and which gives the
 * focus back to what opened it. It looks as the dialog a draft is read in does.
 */
export function Modal({ title, closeLabel, isWide = false, onClose, children }: ModalProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  /** Whether the press began on the page behind, so that selecting text past the edge does not close it. */
  const isOutside = useRef(false);

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    if (typeof element?.showModal === "function") {
      element.showModal();
    } else {
      element?.setAttribute("open", "");
    }
    return () => {
      element?.close?.();
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

  return createPortal(
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- Escape is the key for it, which the browser turns into onCancel.
    <dialog
      ref={dialog}
      className="draft-dialog"
      data-wide={isWide ? "" : undefined}
      aria-labelledby={id}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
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
          onClose();
        }
      }}
    >
      <div className="draft-box">
        <div className="draft-head">
          <h2 id={id}>{title}</h2>
          <IconButton icon="ic-phosphor-x" label={closeLabel} tip="" onClick={onClose} />
        </div>
        <div className="draft-body">{children}</div>
      </div>
    </dialog>,
    document.body,
  );
}
