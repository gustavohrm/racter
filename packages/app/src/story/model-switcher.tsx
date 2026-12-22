import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { ModelField, useModels } from "../models";
import { useServices } from "../services";
import type { Story } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";

export interface ModelSwitcherProps {
  /** The story with the model it plays on now. */
  story: Story;
  /** Whether a reply is being written, which the change waits for. */
  isReplying: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Called once the story plays on the new model, to read the story again. */
  onSwitched: () => Promise<void>;
}

/**
 * The story's model, with a way to change it: the picker, a button to use the choice, and a way to give up.
 *
 * @remarks
 * Choosing in the picker changes nothing by itself, because the arrow keys move a radio group's choice. The
 * change is made by the button, and waits for the reply being written, which finishes on the model it began
 * with. The wait can be given up, so it is shown as busy and never as blocked.
 */
export function ModelSwitcher({ story, isReplying, isOpen, onOpenChange, onSwitched }: ModelSwitcherProps) {
  const t = useT();
  const [models] = useModels();
  const [doneName, setDoneName] = useState<string | undefined>(undefined);
  const nameOf = (modelId: string) =>
    (models.status === "ready" ? models.value.find((model) => model.id === modelId)?.name : undefined) ?? modelId;

  return (
    <div className="stack tight">
      <p>{nameOf(story.modelId)}</p>
      {isOpen ? (
        <SwitchForm
          story={story}
          isReplying={isReplying}
          onClose={() => {
            onOpenChange(false);
          }}
          onRefresh={onSwitched}
          onDone={(modelId) => {
            setDoneName(nameOf(modelId));
            onOpenChange(false);
          }}
        />
      ) : (
        <div>
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setDoneName(undefined);
              onOpenChange(true);
            }}
          >
            {t("story.model.change")}
          </button>
        </div>
      )}
      <output className="hint">{doneName ? t("story.model.done", { name: doneName }) : ""}</output>
    </div>
  );
}

interface SwitchFormProps {
  story: Story;
  isReplying: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onDone: (modelId: string) => void;
}

function SwitchForm({ story, isReplying, onClose, onRefresh, onDone }: SwitchFormProps) {
  const t = useT();
  const { engine, preferences } = useServices();
  const [chosen, setChosen] = useState(story.modelId);
  const [isSwitching, setIsSwitching] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const group = useRef<HTMLFormElement>(null);
  const own = useRef<AbortController | undefined>(undefined);

  // Focus starts on the form, which the screen reader names, since the picker may still be loading.
  useEffect(() => {
    group.current?.focus();
    return () => {
      own.current?.abort();
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSwitching) {
      return;
    }
    if (chosen === story.modelId) {
      onClose();
      return;
    }
    const controller = new AbortController();
    own.current = controller;
    setProblem(undefined);
    setIsSwitching(true);
    try {
      await engine.switchModel(story.id, chosen, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        setProblem(toAppError(error).message);
        setIsSwitching(false);
      }
      return;
    }
    // The story is on the new model now; failing to remember it for the next story does not undo that.
    let failure: string | undefined;
    try {
      await preferences.setNextModelId(chosen);
      await onRefresh();
    } catch (error) {
      failure = toAppError(error).message;
    }
    setIsSwitching(false);
    if (failure) {
      setProblem(failure);
    } else {
      onDone(chosen);
    }
  }

  return (
    <form ref={group} tabIndex={-1} aria-label={t("story.model.formLabel")} className="stack tight" onSubmit={submit}>
      <ModelField value={chosen} onChange={setChosen} isLegendHidden />
      <p className="hint">{t("story.model.billing")}</p>
      {problem ? <ErrorAlert message={problem} /> : null}
      <output className="hint">
        {isSwitching ? (isReplying ? t("story.model.waiting") : t("story.model.switching")) : ""}
      </output>
      <div className="cluster">
        <button type="submit" className="btn sm" aria-busy={isSwitching}>
          {isSwitching ? t("story.model.switchingButton") : t("story.model.use")}
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            own.current?.abort();
            onClose();
          }}
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
