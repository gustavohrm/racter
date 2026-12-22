import { expect, it } from "vitest";

import { labelOf } from "./makers";

it.each([
  ["mistralai/mistral-small-4", "Mistral: Mistral Small 4", "Mistral Small 4", "Mistral"],
  ["acme/one", "Acme: One: Free", "One: Free", "Acme"],
  ["thedrummer/cydonia", "Cydonia", "Cydonia", "thedrummer"],
  ["~acme/latest", "latest", "latest", "acme"],
  ["bare", "Bare: ", "Bare: ", "bare"],
])("reads %s, named %s, as %s by %s", (id, name, own, maker) => {
  expect(labelOf({ id, name })).toMatchObject({ name: own, maker });
});

it("has a logo for a known maker, and none for another", () => {
  expect(labelOf({ id: "deepseek/v4", name: "DeepSeek: V4" }).logo).toBe("ic-simple-icons-deepseek");
  expect(labelOf({ id: "acme/one", name: "Acme: One" }).logo).toBeUndefined();
});
