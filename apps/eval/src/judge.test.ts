import { createScriptedProvider } from "@racter/app/ai/scripted";
import { expect, it } from "vitest";

import { models, pair, temporary } from "./fixtures.ts";
import { agreement, calibrate, requireCalibration, orderPair } from "./judge.ts";
it("ignores human ties only and passes at exactly 80 percent", () => {
  expect(agreement(["A", "A", "B", "B", "A", "tie"], ["A", "A", "B", "B", "tie", "A"])).toEqual({
    matched: 4,
    total: 5,
    passed: true,
  });
  expect(agreement(["tie"], ["tie"]).passed).toBe(false);
  expect(agreement(["A", "B", "B", "A"], ["A", "B", "B", "B"]).passed).toBe(false);
});
it("assigns both orders repeatably", () => {
  const order = () => Array.from({ length: 20 }, (_, i) => orderPair(73, i));
  expect(order()).toEqual(order());
  expect(new Set(order())).toEqual(new Set([false, true]));
});
it("asks the human blind before judging and binds the pass to model and prompt", async () => {
  const root = await temporary();
  const model = models[3]!;
  const provider = createScriptedProvider({
    models,
    objects: Array.from({ length: 30 }, () => ({ choice: "A", reason: "Fits." })),
  });
  const pairs = Array.from({ length: 30 }, () => pair);
  await expect(requireCalibration(root, model.id)).rejects.toThrow(/calibrat/);
  let asked = 0;
  const result = await calibrate({
    root,
    model,
    provider,
    pairs,
    ask: async (shown) => {
      expect(shown).toEqual(pair);
      expect(provider.log).toHaveLength(0);
      asked++;
      return "A";
    },
  });
  expect(asked).toBe(30);
  expect(result.passed).toBe(true);
  await expect(requireCalibration(root, model.id)).resolves.toBeUndefined();
  await expect(requireCalibration(root, models[1]!.id)).rejects.toThrow(/calibrat/);
  await expect(requireCalibration(root, model.id, "changed")).rejects.toThrow(/calibrat/);
});
