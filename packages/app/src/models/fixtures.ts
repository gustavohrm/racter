import type { ModelInfo } from "../ai/types";

/** A listed model for a test, not filtered and cheap unless told otherwise. */
export function listedModel(id: string, name: string, overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    id,
    name,
    contextLength: 128_000,
    pricing: { input: 0.15, output: 0.6 },
    isModerated: false,
    supports: { tools: true, structuredOutputs: true, jsonMode: true },
    ...overrides,
  };
}

export const DEEPSEEK = listedModel("deepseek/deepseek-v4.1-flash-1214", "DeepSeek: DeepSeek V4.1 Flash 1214", {
  version: "deepseek/deepseek-v4.1-flash-20261214",
});
export const MUSE = listedModel("meta/muse-ember-1.1", "Meta: Muse Ember 1.1", { isModerated: true });
export const GLM = listedModel("z-ai/glm-5.3-flash", "Z.AI: GLM 5.3 Flash");
export const LANTERN = listedModel("acme/lantern-1.5", "Acme: Lantern 1.5", {
  isForRoleplay: true,
  version: "acme/l-9",
});
export const LEDGER = listedModel("other/ledger", "Other: Ledger", { isModerated: true });
