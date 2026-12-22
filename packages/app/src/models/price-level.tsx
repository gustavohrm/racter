import type { ModelInfo } from "../ai/types";
import { useT } from "../i18n";
import { priceLevel } from "./format";

const MOST = 4;

/** A model's price as one to four dollar signs, the way a restaurant guide has it. */
export function PriceLevel({ pricing }: { pricing: ModelInfo["pricing"] }) {
  const t = useT();
  const level = priceLevel(pricing);
  if (level === undefined || level === 0) {
    return <span className="price-level">{t(level === 0 ? "models.priceFree" : "models.priceUnknown")}</span>;
  }
  return (
    <span className="price-level">
      <span className="visually-hidden">{t("models.priceLevel", { level, most: MOST })}</span>
      <span aria-hidden="true">
        {"$".repeat(level)}
        <span className="is-unlit">{"$".repeat(MOST - level)}</span>
      </span>
    </span>
  );
}
