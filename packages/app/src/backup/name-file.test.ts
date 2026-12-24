import { expect, it } from "vitest";

import { nameFile } from "./name-file";

const NOW = new Date(2026, 0, 5, 23, 59).getTime();

it.each([
  ["everything", "racter-everything-2026-01-05.json"],
  ["The Lamp: Part 2", "racter-the-lamp-part-2-2026-01-05.json"],
  ["../../etc/CON.", "racter-etc-con-2026-01-05.json"],
  ["São João", "racter-são-joão-2026-01-05.json"],
  ["灯台", "racter-灯台-2026-01-05.json"],
  ["?!", "racter-2026-01-05.json"],
  ["x".repeat(200), `racter-${"x".repeat(60)}-2026-01-05.json`],
])("names a file for %s", (label, name) => {
  expect(nameFile(label, NOW)).toBe(name);
});
