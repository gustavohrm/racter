import { useId, useMemo, useState } from "react";
import type { KeyboardEvent } from "react";

import type { ModelInfo } from "../ai/types";
import { useT } from "../i18n";
import { formatContext, formatPrice } from "./format";
import { indexModels, searchModels } from "./search-models";

/** A radio group of this many rows is quick to render and to move through; the search reaches the rest. */
const MAX_ROWS = 100;

interface ModelPickerProps {
  models: readonly ModelInfo[];
  /** The id of the chosen model, which may be one the provider no longer lists. */
  value: string | undefined;
  onChange: (modelId: string) => void;
  /** Whether a heading above already names the group, so the legend is for screen readers only. */
  isLegendHidden?: boolean;
}

function ModelDetails({ model }: { model: ModelInfo }) {
  const t = useT();

  return (
    <span className="model-detail">
      <span>
        {t("models.price", { input: formatPrice(model.pricing.input), output: formatPrice(model.pricing.output) })}
      </span>
      <span>
        <span className="break-all">{model.id}</span> · <span>{formatContext(model.contextLength)}</span>
      </span>
    </span>
  );
}

/**
 * Chooses one of the provider's models: a search box and, under it, the matches as a group of radio buttons,
 * each with its name, id, context window, and price per million tokens.
 *
 * @remarks
 * Native radios give the keyboard what a listbox would need scripts for: Tab reaches the search box, then the
 * group, and the arrow keys move through it. The picker never filters on what a model supports, as
 * docs/specs/providers.md#models says: every listed model can play.
 *
 * @param props - The provider's models, the chosen id, and what choosing does.
 */
export function ModelPicker({ models, value, onChange, isLegendHidden }: ModelPickerProps) {
  const t = useT();
  const name = useId();
  const searchId = useId();
  const hintId = useId();
  const [query, setQuery] = useState("");
  const indexed = useMemo(() => indexModels(models), [models]);
  const matches = useMemo(() => searchModels(indexed, query), [indexed, query]);
  const rows = matches.slice(0, MAX_ROWS);
  const chosen = models.find((model) => model.id === value);

  function keepSearchFromSubmitting(event: KeyboardEvent<HTMLInputElement>) {
    // Enter in a search box means "search", not "send the form around the picker".
    if (event.key === "Enter") {
      event.preventDefault();
    }
  }

  return (
    <fieldset className="stack tight model-picker">
      <legend className={isLegendHidden ? "label visually-hidden" : "label"}>{t("models.legend")}</legend>
      <div className="field">
        <label className="label" htmlFor={searchId}>
          {t("models.search")}
        </label>
        <span className="search-box">
          <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            className="ipt"
            value={query}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hintId}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={keepSearchFromSubmitting}
          />
        </span>
        <span className="hint" id={hintId}>
          {t("models.searchHint")}
        </span>
      </div>
      <output className="hint">
        {matches.length > MAX_ROWS
          ? t("models.shown", { shown: MAX_ROWS, total: matches.length })
          : t("models.count", { count: matches.length })}{" "}
        {t("models.priceUnit")}
      </output>
      <div className="model-list">
        <div>
          {rows.map((model) => (
            <label key={model.id} className="model-row">
              <input
                type="radio"
                className="cover-input"
                name={name}
                value={model.id}
                checked={model.id === value}
                onChange={() => onChange(model.id)}
              />
              <span className="model-text">
                <span className="model-name">{model.name}</span>
                <ModelDetails model={model} />
              </span>
              <i className="ic-phosphor-check model-check" aria-hidden="true" />
            </label>
          ))}
        </div>
      </div>
      <p className="hint">
        {value ? (
          <>
            <strong>{t("models.selected")}:</strong> {chosen ? `${chosen.name} (${chosen.id})` : value}
            {chosen ? null : ` ${t("models.unlisted")}`}
          </>
        ) : (
          t("models.none")
        )}
      </p>
    </fieldset>
  );
}
