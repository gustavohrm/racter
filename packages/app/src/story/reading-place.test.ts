import { expect, it } from "vitest";

import { returnToPlace } from "./reading-place";

it("says when the message somebody was reading is gone, so they are taken to the end instead", () => {
  const area = document.createElement("div");
  area.innerHTML = '<p data-message="a-1"></p>';

  expect(returnToPlace(area, { messageId: "a-1", offset: 0 })).toBe(true);
  expect(returnToPlace(area, { messageId: "a-2", offset: 0 })).toBe(false);
  expect(returnToPlace(null, { messageId: "a-1", offset: 0 })).toBe(false);
});
