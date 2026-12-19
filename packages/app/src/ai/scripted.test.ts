import { describeProviderContract } from "./contract";
import { createScriptedProvider } from "./scripted";

describeProviderContract("scripted", () =>
  createScriptedProvider({
    models: [
      {
        id: "scripted/model",
        name: "Scripted",
        contextLength: 1_024,
        pricing: { input: 0, output: 0 },
        supports: { tools: true, structuredOutputs: true, jsonMode: true },
      },
    ],
    keyAnswers: {
      working: { valid: true },
      refused: { valid: false, reason: "rejected" },
      empty: { valid: false, reason: "no-credit" },
    },
    streamReplies: [{ chunks: ["hello", " world"], finishReason: "stop" }],
  }),
);
