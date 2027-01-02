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

/** The same as a fact with a heading of its own: `1M tokens`. */
export function formatTokens(count: number): string {
  return t("models.record.provider.contextIs", { size: i18n.formatNumber(count, { notation: "compact" }) });
}

/** A day of our tests, given as `YYYY-MM-DD`, in the active language. */
export function formatDay(day: string): string {
  return i18n.formatDate(new Date(`${day}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" });
}

/** A day something happened to the player, in their own time zone, with the year only when it is another one. */
export function formatMoment(at: number, now: number, month: "long" | "short"): string {
  const isThisYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return i18n.formatDate(at, { month, day: "numeric", ...(isThisYear ? {} : { year: "numeric" }) });
}

/** What was spent, in dollars and cents, and "under $0.01" for what would round to nothing. */
export function formatSpent(cost: number): string {
  return cost > 0 && cost < 0.01
    ? t("models.record.you.underCent")
    : i18n.formatNumber(cost, { style: "currency", currency: "USD" });
}

/** What something small cost: in cents, and to its first digit where cents would round it to nothing. */
export function formatCost(cost: number): string {
  return i18n.formatNumber(cost, {
    style: "currency",
    currency: "USD",
    ...(cost > 0 && cost < 0.01 ? { maximumSignificantDigits: 1 } : {}),
  });
}
