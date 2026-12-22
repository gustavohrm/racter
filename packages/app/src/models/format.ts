import type { ModelInfo } from "../ai/types";
import { i18n, t } from "../i18n";

/** What a reply reads for every token it writes, as the evaluation's runs of the whole pipeline measured it. */
const READ_PER_WRITTEN = 40;
/** Where the second, third and fourth level start, in dollars per million tokens at that mix. */
const LEVELS_FROM = [0.3, 1.5, 5] as const;

/**
 * How a model's price compares with the others', from 1, the cheapest, to 4.
 *
 * @returns 0 for a model that is free, and `undefined` for one with no price of its own, such as a router.
 */
export function priceLevel({ input, output }: ModelInfo["pricing"]): 0 | 1 | 2 | 3 | 4 | undefined {
  if (input === null || output === null) {
    return undefined;
  }
  const mixed = (input * READ_PER_WRITTEN + output) / (READ_PER_WRITTEN + 1);
  if (mixed === 0) {
    return 0;
  }
  return (1 + LEVELS_FROM.filter((from) => mixed >= from).length) as 1 | 2 | 3 | 4;
}

/**
 * A price per million tokens as the provider lists it.
 *
 * @returns "free" for 0, "varies" for `null` (a router has no price of its own), and dollars otherwise.
 */
export function formatPrice(price: number | null): string {
  if (price === null) {
    return t("models.priceUnknown");
  }
  if (price === 0) {
    return t("models.priceFree");
  }
  // Cents tell two models apart, except under ten of them, where they would round to the same or to nothing.
  return i18n.formatNumber(price, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: price >= 0.1 ? 2 : price >= 0.01 ? 3 : 4,
  });
}

/** What a model's context window is, in words a reader skims: `128K tokens of context`. */
export function formatContext(contextLength: number): string {
  return t("models.context", { size: i18n.formatNumber(contextLength, { notation: "compact" }) });
}
