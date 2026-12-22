import { useState } from "react";

import { useT } from "../i18n";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { SHORTER } from "./draft-prompts";
import { MissingWriterNote } from "./missing-writer";
import type { Draft } from "./use-draft";

/** Gives focus back to the field, except on a touch screen, which would answer with its keyboard. */
function focusField(id: string) {
  if (typeof matchMedia !== "function" || !matchMedia("(pointer: coarse)").matches) {
    document.getElementById(id)?.focus();
  }
}

/**
 * What can be done with a draft that has just been written: change it, put back what was there, or leave it be.
 * It also says what a draft is waiting for, and what went wrong with one.
 *
 * @param props - `fieldId` is the field the draft is in, which gets the focus once the bar is done with.
 */
export function DraftBar({ draft, fieldId }: { draft: Draft; fieldId: string }) {
  const t = useT();
  const [change, setChange] = useState("");

  function revise(asked: string) {
    setChange("");
    draft.revise(asked);
    focusField(fieldId);
  }

  return (
    <>
      <output className="visually-hidden">
        {draft.status === "writing" ? t("drafting.writing") : draft.status === "done" ? t("drafting.ready") : ""}
      </output>
      {draft.missing ? <MissingWriterNote missing={draft.missing} onModel={draft.start} /> : null}
      {draft.problem ? <ErrorAlert message={draft.problem} /> : null}
      {draft.status === "done" ? (
        <div className="draft-bar">
          <span className="draft-change">
            <input
              aria-label={t("drafting.change")}
              placeholder={t("drafting.change")}
              value={change}
              maxLength={500}
              autoComplete="off"
              onChange={(event) => {
                setChange(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  // The bar sits in the form the draft is for, which Enter must not send.
                  event.preventDefault();
                  if (change.trim()) {
                    revise(change);
                  }
                }
              }}
            />
            {change.trim() ? (
              <IconButton
                icon="ic-phosphor-arrow-up"
                label={t("drafting.apply")}
                tip=""
                onClick={() => {
                  revise(change);
                }}
              />
            ) : null}
          </span>
          <button
            type="button"
            className="draft-act"
            onClick={() => {
              revise(SHORTER);
            }}
          >
            {t("drafting.shorter")}
          </button>
          <button
            type="button"
            className="draft-act"
            onClick={() => {
              draft.undo();
              focusField(fieldId);
            }}
          >
            {t("drafting.undo")}
          </button>
          <button
            type="button"
            className="draft-act is-keep"
            onClick={() => {
              draft.dismiss();
              focusField(fieldId);
            }}
          >
            {t("drafting.keep")}
          </button>
        </div>
      ) : null}
    </>
  );
}
