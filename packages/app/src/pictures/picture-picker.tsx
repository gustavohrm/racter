import { useId, useState } from "react";

import { useT } from "../i18n";
import { Portrait } from "../ui/portrait";
import { PictureError, scalePicture } from "./scale-picture";
import type { PictureProblem } from "./scale-picture";

const PROBLEM_TEXT = {
  "not-an-image": "pictures.problem.notAnImage",
  "too-large": "pictures.problem.tooLarge",
  unreadable: "pictures.problem.unreadable",
} as const satisfies Record<PictureProblem, string>;

/**
 * Chooses a picture from a file, scales it, and hands back a data URL, or nothing when removed.
 *
 * @param props - The picture now, what to call it in labels, the name beside it, and what changed it.
 */
export function PicturePicker({
  value,
  name,
  onChange,
}: {
  value: string | undefined;
  name: string;
  onChange: (picture: string | undefined) => void;
}) {
  const t = useT();
  const inputId = useId();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [working, setWorking] = useState(false);
  const [isOver, setIsOver] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) {
      return;
    }
    setProblem(undefined);
    setWorking(true);
    try {
      onChange(await scalePicture(file));
    } catch (error) {
      const problemKey = error instanceof PictureError ? PROBLEM_TEXT[error.problem] : PROBLEM_TEXT.unreadable;
      setProblem(t(problemKey));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="picture">
      <input
        id={inputId}
        className="visually-hidden picture-input"
        type="file"
        accept="image/*"
        aria-describedby={`${inputId}-hint`}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dropping a file is a shortcut to the input it labels. */}
      <label
        className="picture-drop"
        htmlFor={inputId}
        data-over={isOver ? "" : undefined}
        data-working={working ? "" : undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => {
          setIsOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsOver(false);
          void choose(event.dataTransfer.files[0]);
        }}
      >
        <Portrait picture={value} name={name || "?"} isSubject />
        <span className="picture-call">
          <i className="ic-phosphor-image-square" aria-hidden="true" />
          {value ? t("pictures.replace") : t("pictures.label")}
        </span>
      </label>
      {value ? (
        <button
          type="button"
          className="plain-btn"
          onClick={() => {
            setProblem(undefined);
            onChange(undefined);
          }}
        >
          {t("pictures.remove")}
        </button>
      ) : null}
      <p id={`${inputId}-hint`} className="hint">
        {t("pictures.hint")}
      </p>
      {working ? <output className="hint">{t("pictures.working")}</output> : null}
      {problem ? (
        <p role="alert" className="hint destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
