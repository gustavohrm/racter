import { expect, test } from "@playwright/test";

import { REPLY_TEXT, STUB_MODEL, stubOpenRouter } from "./openrouter-stub";

// Obviously not a key any provider issued.
const FAKE_KEY = "sk-fake-key-for-the-smoke-test-0000";

test("a new user connects a key, makes a persona and a character, and gets a streamed reply", async ({ page }) => {
  const asked = await stubOpenRouter(page);

  await page.goto("/");
  await page.getByRole("button", { name: /accept/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Stories" })).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("OpenRouter key").fill(FAKE_KEY);
  await page.getByRole("button", { name: "Check and save" }).click();
  await expect(page.getByText("The key is saved in this browser.")).toBeVisible();

  await page.goto("/personas");
  await page.getByRole("button", { name: "New persona" }).click();
  await page.getByLabel("Name").fill("Sailor");
  await page.getByLabel("Description").fill("Sails the coast.");
  await page.getByLabel("Use for new stories").check();
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page.getByRole("list", { name: "Your personas" })).toContainText("Sailor");

  await page.goto("/characters/new");
  await page.getByLabel("Name").fill("Keeper");
  await page.getByLabel("Description").fill("Keeps the lighthouse.");
  await page.getByLabel("Scenario").fill("A storm is coming.");
  await page.getByLabel("Opening message").fill("See that sail?");
  await page.getByRole("button", { name: "Draft personality" }).click();
  await page.getByRole("radio", { name: new RegExp(STUB_MODEL.name) }).check();
  await page.getByRole("button", { name: "Draft personality" }).click();
  await expect(page.getByLabel("Traits")).toHaveValue("Patient and dry");
  await page.getByRole("button", { name: "Save character" }).click();
  // Saving opens the character at its own address.
  await expect(page).toHaveURL(/\/characters\/(?!new)[^/]+$/);

  await page.goto("/stories/new");
  await page.getByLabel("Character").selectOption({ label: "Keeper" });
  await page.getByRole("button", { name: "Start story" }).click();
  await expect(page).toHaveURL(/\/stories\/[^/]+$/);
  await expect(page.getByRole("log", { name: "The story so far" })).toContainText("See that sail?");

  const box = page.getByRole("textbox", { name: "Your message" });
  await box.fill("Who sails it?");
  await box.press("Enter");

  const log = page.getByRole("log", { name: "The story so far" });
  await expect(log).toContainText("Who sails it?");
  await expect(log).toContainText(REPLY_TEXT);
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  // One message took the whole pipeline: recall, appraisal, the check, the reply, and the reflection after it.
  await expect
    .poll(() => asked)
    .toEqual(expect.arrayContaining(["recall", "appraisal", "check", "speak", "reflection"]));
});
