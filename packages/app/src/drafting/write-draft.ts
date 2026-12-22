import type { ModelInfo, TextProvider } from "../ai/types";
import { buildDraftPrompt } from "./draft-prompts";
import type { DraftRequest } from "./draft-prompts";

const PAIRS: Readonly<Record<string, string>> = { '"': '"', "“": "”", "«": "»" };

/** Takes off what a model puts around a text although it was asked not to: a code fence, or one pair of quotes. */
export function unwrapDraft(text: string): string {
  const bare = text
    .trim()
    .replace(/^```[a-z]*\n([\s\S]*?)\n?```$/i, "$1")
    .trim();
  const closing = PAIRS[bare[0] ?? ""];
  const inside = bare.slice(1, -1);
  // Two quotes that are not a pair, such as in `"Go," she said. "Now."`, belong to the text.
  return closing && bare.length > 1 && bare.endsWith(closing) && !inside.includes(closing) ? inside.trim() : bare;
}

/**
 * Asks the model for a draft, and hands over the text as it arrives.
 *
 * @param options - `max` is the most characters the field takes; a longer answer is cut there and the request ended.
 * @returns The finished text, and whether the provider's content filter ended it early.
 * @throws The provider's `ProviderError`, also when `signal` is aborted.
 */
export async function writeDraft({
  provider,
  model,
  request,
  max,
  signal,
  onText,
}: {
  provider: Pick<TextProvider, "streamText">;
  model: ModelInfo;
  request: DraftRequest;
  max: number;
  signal: AbortSignal;
  onText: (text: string) => void;
}): Promise<{ text: string; isFiltered: boolean }> {
  const full = new AbortController();
  let text = "";
  let isFiltered = false;
  for await (const event of provider.streamText({
    ...buildDraftPrompt(request),
    model,
    signal: AbortSignal.any([signal, full.signal]),
  })) {
    if (event.type === "finish") {
      isFiltered = event.reason === "content-filter";
      continue;
    }
    text += event.text;
    onText(text.trimStart().slice(0, max));
    if (text.length > max) {
      break;
    }
  }
  full.abort();
  return { text: unwrapDraft(text.slice(0, max)), isFiltered };
}
