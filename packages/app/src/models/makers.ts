import type { ModelInfo } from "../ai/types";

/**
 * The logos of the makers whose logo is in the icon families the app has, by the first part of a model's id.
 * Every other maker gets a letter on a plate, so a new one needs nothing here.
 */
const LOGOS: Readonly<Record<string, string>> = {
  amazon: "ic-phosphor-amazon-logo",
  anthropic: "ic-simple-icons-anthropic",
  baidu: "ic-simple-icons-baidu",
  "bytedance-seed": "ic-simple-icons-bytedance",
  deepseek: "ic-simple-icons-deepseek",
  google: "ic-simple-icons-google",
  meta: "ic-simple-icons-meta",
  "meta-llama": "ic-simple-icons-meta",
  mistralai: "ic-simple-icons-mistralai",
  moonshotai: "ic-simple-icons-moonshotai",
  nvidia: "ic-simple-icons-nvidia",
  openai: "ic-phosphor-open-ai-logo",
  openrouter: "ic-simple-icons-openrouter",
  perplexity: "ic-simple-icons-perplexity",
  qwen: "ic-simple-icons-qwen",
  xiaomi: "ic-simple-icons-xiaomi",
  "z-ai": "ic-simple-icons-zdotai",
};

/** A model's name taken apart, so a list can show who made it without repeating it in front of every name. */
export interface ModelLabel {
  /** The model's name without its maker. */
  name: string;
  maker: string;
  /** The class of the maker's logo, or `undefined` when there is none. */
  logo: string | undefined;
}

/** Reads the maker from a name such as `Mistral: Mistral Small 4`, or from the id when the name does not say. */
export function labelOf({ id, name }: Pick<ModelInfo, "id" | "name">): ModelLabel {
  const slug = (id.split("/")[0] ?? id).replace(/^~/, "");
  const [maker, ...rest] = name.split(": ");
  const own = rest.join(": ").trim();
  return own && maker ? { name: own, maker, logo: LOGOS[slug] } : { name, maker: slug, logo: LOGOS[slug] };
}
