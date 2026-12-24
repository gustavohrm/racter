import { beforeAll, expect, it } from "vitest";

import { i18n } from "../i18n";
import { character } from "../storage/fixtures";
import { nameCast } from "./story-labels";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

const CHARACTERS = ["Ana", "Mara", "Jo", "Baker", "Keeper"].map((name) => character({ id: name, name }));

it.each([
  [["Ana"], "Ana"],
  [["Ana", "Mara"], "Ana and Mara"],
  [["Ana", "Mara", "Jo"], "Ana, Mara, and Jo"],
  [["Ana", "Mara", "Jo", "Baker", "Keeper"], "Ana, Mara, Jo, and 2 more"],
  [["Ana", "gone"], "Ana and A deleted character"],
])("names a cast of %s as %s", (ids, expected) => {
  expect(nameCast({ cast: ids.map((characterId) => ({ characterId })) }, CHARACTERS)).toBe(expected);
});
