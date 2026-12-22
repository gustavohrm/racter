import { useRef, useState } from "react";

import { useT } from "../i18n";
import { formatPrice } from "./format";
import { MakerMark } from "./maker-mark";
import { labelOf } from "./makers";
import { ModelMenu } from "./model-menu";
import { useModels } from "./use-models";

interface ModelButtonProps {
  /** `field` is a control in a form, with its label and price. `chip` is a word beside something else. */
  look: "field" | "chip";
  /** The id of the chosen model, which may be one the provider no longer lists. */
  value: string | undefined;
  onChange: (modelId: string) => void;
  /** Whether the choice is waiting to take effect. */
  isBusy?: boolean;
  /** What the menu says a choice waits for. */
  note?: string;
  /** Whether the menu is open, for a screen that can open it from somewhere else too. */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

/**
 * The model in use, and the whole of changing it: pressing it opens the provider's models right there, and pressing
 * one of them is the choice.
 */
export function ModelButton({ look, value, onChange, isBusy, note, isOpen, onOpenChange }: ModelButtonProps) {
  const t = useT();
  const [models] = useModels();
  const [isOpenHere, setIsOpenHere] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const model = models.status === "ready" ? models.value.find((candidate) => candidate.id === value) : undefined;
  const label = value === undefined ? undefined : labelOf(model ?? { id: value, name: value });
  const isShown = isOpen ?? isOpenHere;

  function setOpen(next: boolean) {
    setIsOpenHere(next);
    onOpenChange?.(next);
  }

  const control = (
    <button
      ref={(element) => {
        button.current = element;
        setAnchor(element);
      }}
      type="button"
      className={look === "field" ? "model-field" : "model-chip"}
      aria-haspopup="dialog"
      aria-expanded={isShown}
      aria-busy={isBusy}
      aria-label={label ? t("models.current", { name: label.name }) : t("models.choose")}
      onClick={() => {
        setOpen(true);
      }}
    >
      {label ? <MakerMark label={label} /> : null}
      <span className="model-field-text">
        <span className="model-field-name">{label?.name ?? t("models.choose")}</span>
        {look === "field" && model ? (
          <span className="model-detail">
            {t("models.priceLine", {
              input: formatPrice(model.pricing.input),
              output: formatPrice(model.pricing.output),
            })}
          </span>
        ) : null}
        {look === "field" && value && !model && models.status === "ready" ? (
          <span className="model-detail">{t("models.unlisted")}</span>
        ) : null}
      </span>
      <i className={look === "field" ? "ic-phosphor-caret-up-down" : "ic-phosphor-caret-down"} aria-hidden="true" />
    </button>
  );

  return (
    <>
      {look === "field" ? (
        <div className="field">
          {/* The button names itself, so its caption is only for the eye. */}
          <span className="label" aria-hidden="true">
            {t("models.legend")}
          </span>
          {control}
        </div>
      ) : (
        control
      )}
      {isShown && anchor ? (
        <ModelMenu
          anchor={anchor}
          value={value}
          note={note}
          onChoose={onChange}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
