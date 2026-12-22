import { useId, useState } from "react";
import type { CSSProperties } from "react";

import { useT } from "../i18n";
import { hueOf } from "../ui/tint";

/** Colours spread around the wheel, far enough apart to tell one character from the next. */
const SWATCHES = [
  { id: "rose", hue: 12 },
  { id: "copper", hue: 50 },
  { id: "olive", hue: 100 },
  { id: "moss", hue: 148 },
  { id: "teal", hue: 190 },
  { id: "blue", hue: 240 },
  { id: "violet", hue: 290 },
  { id: "plum", hue: 335 },
] as const;

function tint(hue: number): CSSProperties {
  return { "--tint-hue": hue } as CSSProperties;
}

/**
 * Chooses the colour a character or persona is known by: the one their name gives, one of a few, or any hue.
 *
 * @param props - The hue chosen, or `undefined` while it comes from the name, and what choosing does.
 */
export function ColorPicker({
  value,
  name,
  onChange,
}: {
  value: number | undefined;
  name: string;
  onChange: (hue: number | undefined) => void;
}) {
  const t = useT();
  const group = useId();
  const [isOwn, setIsOwn] = useState(value !== undefined && !SWATCHES.some(({ hue }) => hue === value));
  const chosen = isOwn ? "own" : value === undefined ? "auto" : SWATCHES.find(({ hue }) => hue === value)?.id;
  const options = [{ id: "auto" as const, hue: undefined }, ...SWATCHES];

  return (
    <fieldset className="color" aria-describedby={`${group}-hint`}>
      <legend className="label">{t("pictures.color.legend")}</legend>
      <div className="swatches">
        {options.map(({ id, hue }) => (
          <label key={id} className="swatch" title={t(`pictures.color.${id}`)}>
            <input
              type="radio"
              className="cover-input"
              name={group}
              aria-label={t(`pictures.color.${id}`)}
              checked={chosen === id}
              onChange={() => {
                setIsOwn(false);
                onChange(hue);
              }}
            />
            <span className="plate" style={tint(hue ?? hueOf(name || "?"))} aria-hidden="true">
              {id === "auto" ? <i className="ic-phosphor-text-aa" /> : null}
            </span>
          </label>
        ))}
        <label className="swatch" title={t("pictures.color.own")}>
          <input
            type="radio"
            className="cover-input"
            name={group}
            aria-label={t("pictures.color.own")}
            checked={chosen === "own"}
            onChange={() => {
              setIsOwn(true);
              onChange(value ?? hueOf(name || "?"));
            }}
          />
          <span className="is-wheel" aria-hidden="true" />
        </label>
      </div>
      {isOwn ? (
        <input
          type="range"
          className="range hue-range"
          aria-label={t("pictures.color.ownLabel")}
          min={0}
          max={359}
          value={value ?? 0}
          style={tint(value ?? 0)}
          onChange={(event) => {
            onChange(event.target.valueAsNumber);
          }}
        />
      ) : null}
      <p id={`${group}-hint`} className="hint">
        {t("pictures.color.hint")}
      </p>
    </fieldset>
  );
}
