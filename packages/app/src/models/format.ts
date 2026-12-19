import { i18n, t } from "../i18n";

/**
 * A price per million tokens as the provider lists it.
 *
 * @returns "free" for 0, "unknown" for `null` (a router has no price of its own), and dollars otherwise.
 */
export function formatPrice(price: number | null): string {
  if (price === null) {
    return t("models.priceUnknown");
  }
  if (price === 0) {
    return t("models.priceFree");
  }
  return i18n.formatNumber(price, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** What a model's context window is, in words a reader skims: `128K tokens of context`. */
export function formatContext(contextLength: number): string {
  return t("models.context", { size: i18n.formatNumber(contextLength, { notation: "compact" }) });
}
