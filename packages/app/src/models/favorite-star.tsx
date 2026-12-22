import type { ButtonHTMLAttributes } from "react";

import { useT } from "../i18n";

interface FavoriteStarProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "aria-pressed"> {
  /** The model's name. */
  name: string;
  isOn: boolean;
}

/** The star that marks a model as a favorite, and takes the mark off. */
export function FavoriteStar({ name, isOn, className = "", ...rest }: FavoriteStarProps) {
  const t = useT();
  return (
    <button
      type="button"
      className={`model-star ${className}`}
      aria-pressed={isOn}
      aria-label={t("models.favorite", { name })}
      {...rest}
    >
      <i className={isOn ? "ic-phosphor-fill-star" : "ic-phosphor-star"} aria-hidden="true" />
    </button>
  );
}
