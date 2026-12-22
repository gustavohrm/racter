import { useEffect, useRef, useState } from "react";

import { useT } from "../i18n";
import { formatPrice } from "./format";
import { ModelField } from "./model-field";
import { useModels } from "./use-models";

/**
 * The model a form will use, on one line with its price, and the picker behind a button: most people keep the
 * model they used last. With none chosen yet, the picker is open from the start.
 *
 * @param props - The chosen model id and what choosing does.
 */
export function ModelChoice({ value, onChange }: { value: string | undefined; onChange: (modelId: string) => void }) {
  const t = useT();
  const [models] = useModels();
  const [isOpen, setIsOpen] = useState(value === undefined);
  const picker = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(isOpen);
  const model = models.status === "ready" ? models.value.find((candidate) => candidate.id === value) : undefined;

  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      picker.current?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  return (
    <div className="choice">
      <div className="choice-line">
        <span className="choice-text">
          <span className="label">{t("models.legend")}</span>
          <span className="choice-value">{value ? (model?.name ?? value) : t("models.none")}</span>
          {model ? (
            <span className="hint">
              {t("models.price", {
                input: formatPrice(model.pricing.input),
                output: formatPrice(model.pricing.output),
              })}
              {". "}
              {t("models.priceUnit")}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          className="btn sm"
          aria-expanded={isOpen}
          aria-label={isOpen ? undefined : t("models.changeLabel")}
          onClick={() => {
            setIsOpen((current) => !current);
          }}
        >
          {isOpen ? t("models.done") : t("models.change")}
        </button>
      </div>
      {isOpen ? (
        <div ref={picker} tabIndex={-1} className="choice-picker">
          <ModelField value={value} onChange={onChange} isLegendHidden />
        </div>
      ) : null}
    </div>
  );
}
