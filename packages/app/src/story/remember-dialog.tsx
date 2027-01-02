import { useId, useState } from "react";

import { toAppError } from "../errors";
import { i18n, useT } from "../i18n";
import { PINS_MAX } from "../memory/pins";
import { SHORT_TEXT_MAX } from "../memory/schema";
import type { MemoryProposal, Remembering } from "../simulation";
import type { Person } from "../stories/people";
import { ErrorAlert } from "../ui/error-alert";
import { Modal } from "../ui/modal";
import { PeopleChips } from "./people-chips";

/** Who remembers a message for good, and in what words, for the player to settle before it is pinned. */
export function RememberDialog({
  proposals,
  personOf,
  onRemember,
  onOpenMemory,
  onClose,
}: {
  /** What each character who heard the message would remember of it; at least one. */
  proposals: readonly MemoryProposal[];
  personOf: (id: string) => Person;
  /** Pins them, or throws, which is shown here. */
  onRemember: (memories: Remembering["memories"]) => Promise<void>;
  onOpenMemory: (characterId: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const nameOf = (characterId: string) => personOf(characterId).name;
  const open = proposals.filter(({ isFull }) => !isFull);
  const pinned = open.filter(({ isPinned }) => isPinned);
  const full = proposals.filter(({ isFull }) => isFull);
  const [chosen, setChosen] = useState<readonly string[]>(() => {
    const unpinned = open.filter(({ isPinned }) => !isPinned);
    return (unpinned.length > 0 ? unpinned : open).map(({ characterId }) => characterId);
  });
  /** What the player made of each text proposed, which those it was proposed for share. */
  const [written, setWritten] = useState<Readonly<Record<string, string>>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  const forChosen = proposals.filter(({ characterId }) => chosen.includes(characterId));
  const texts = [...new Set(forChosen.map(({ text }) => text))];
  const textOf = (proposed: string) => written[proposed] ?? proposed;
  const isReady = texts.length > 0 && texts.every((proposed) => textOf(proposed).trim());

  async function save() {
    setIsSaving(true);
    setProblem(undefined);
    try {
      await onRemember(forChosen.map(({ characterId, text }) => ({ characterId, text: textOf(text).trim() })));
    } catch (error) {
      setProblem(toAppError(error).message);
      setIsSaving(false);
    }
  }

  return (
    <Modal title={t("story.remember.title")} closeLabel={t("common.cancel")} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {proposals.length > 1 ? (
          <fieldset disabled={isSaving}>
            <legend className="label">{t("story.remember.who")}</legend>
            <PeopleChips
              people={proposals.map(({ characterId }) => personOf(characterId))}
              chosen={chosen}
              disabledIds={full.map(({ characterId }) => characterId)}
              onChange={setChosen}
            />
          </fieldset>
        ) : null}
        {texts.map((proposed, at) => {
          const ids = forChosen.filter(({ text }) => text === proposed).map(({ characterId }) => characterId);
          return (
            <div key={proposed} className="field">
              <label className="label" htmlFor={`${id}-${at}`}>
                {t("story.remember.what", { names: i18n.formatList(ids.map(nameOf)), count: ids.length })}
              </label>
              <textarea
                id={`${id}-${at}`}
                className="textarea"
                rows={3}
                maxLength={SHORT_TEXT_MAX}
                disabled={isSaving}
                value={textOf(proposed)}
                onChange={(event) => {
                  const { value } = event.target;
                  setWritten((current) => ({ ...current, [proposed]: value }));
                }}
              />
            </div>
          );
        })}
        {pinned.length > 0 ? (
          <p className="hint">
            {t("story.remember.already", {
              names: i18n.formatList(pinned.map(({ characterId }) => nameOf(characterId))),
              count: pinned.length,
            })}
          </p>
        ) : null}
        {full.map(({ characterId }) => (
          <div key={characterId} className="remember-full">
            <p className="hint">{t("story.remember.full", { name: nameOf(characterId), max: PINS_MAX })}</p>
            <button
              type="button"
              className={open.length > 0 ? "btn sm" : "btn primary"}
              onClick={() => {
                onOpenMemory(characterId);
              }}
            >
              {t("story.remember.openMemory", { name: nameOf(characterId) })}
            </button>
          </div>
        ))}
        {open.length > 0 ? <p className="hint">{t("story.remember.hint")}</p> : null}
        {problem ? <ErrorAlert message={problem} /> : null}
        <div className="cluster">
          {open.length > 0 ? (
            <button type="submit" className="btn primary" disabled={isSaving || !isReady}>
              {t("story.remember.confirm")}
            </button>
          ) : null}
          <button type="button" className="btn ghost" disabled={isSaving} onClick={onClose}>
            {t("common.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
