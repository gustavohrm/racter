import { expect, test } from "@playwright/test";

import { DRAFT_TEXT, OTHER_STUB_MODEL, REPLY_TEXT, STUB_MODEL, stubOpenRouter } from "./openrouter-stub";

// Obviously not a key any provider issued.
const FAKE_KEY = "sk-fake-key-for-the-smoke-test-0000";

test("a new user connects a key, makes a persona and a character, drafts a scene, gets a streamed reply, and switches the model", async ({
  page,
}) => {
  const { paths: asked, chats } = await stubOpenRouter(page);

  await page.goto("/");
  await page.getByRole("button", { name: /accept/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Stories" })).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("OpenRouter key", { exact: true }).fill(FAKE_KEY);
  await page.getByRole("button", { name: "Check and save" }).click();
  await expect(page.getByText("The key is saved in this browser.")).toBeVisible();

  await page.goto("/personas");
  await page.getByRole("button", { name: "New persona" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Sailor");
  await page.getByLabel("Description", { exact: true }).fill("Sails the coast.");
  await page.getByLabel("Use for new stories", { exact: true }).check();
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page.getByRole("list", { name: "Your personas" })).toContainText("Sailor");

  await page.goto("/characters/new");
  await page.getByLabel("Name", { exact: true }).fill("Keeper");
  await page.getByLabel("Description", { exact: true }).fill("Keeps the lighthouse.");
  await page.getByText("How stories start").click();
  await page.getByLabel("Scenario", { exact: true }).fill("A storm is coming.");
  await page.getByLabel("Opening message", { exact: true }).fill("See that sail?");
  await page.getByRole("button", { name: "Draft personality" }).click();
  // Nothing has chosen a model yet, so the draft asks for one and starts as soon as it has it.
  await page.getByRole("button", { name: "Choose a model" }).click();
  await page.getByRole("button", { name: new RegExp(`^${STUB_MODEL.name}[^:]*$`) }).click();
  await expect(page.getByLabel("Traits", { exact: true })).toHaveValue("Patient and dry");
  await page.getByRole("button", { name: "Save character" }).click();
  // Saving opens the character at its own address.
  await expect(page).toHaveURL(/\/characters\/(?!new)[^/]+$/);

  await page.goto("/stories/new");
  // The only character there is comes chosen, with the scene and the first line they start with.
  await expect(page.getByRole("checkbox", { name: "Keeper" })).toBeChecked();
  await expect(page.getByLabel("Scenario", { exact: true })).toHaveValue("A storm is coming.");
  await page.getByRole("button", { name: "Improve: Scenario" }).click();
  await page.getByRole("button", { name: "Use this" }).click();
  await expect(page.getByLabel("Scenario", { exact: true })).toHaveValue(DRAFT_TEXT);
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

  // The story plays on the model it started with until the user changes it, and the next reply comes from the new one.
  expect(chats.filter(({ step }) => step === "speak").map(({ model }) => model)).toEqual([STUB_MODEL.id]);
  await page.getByRole("button", { name: `Model: ${STUB_MODEL.name}. Change it` }).click();
  await page.getByRole("button", { name: new RegExp(`^${OTHER_STUB_MODEL.name}[^:]*$`) }).click();
  await expect(page.getByText(`The next reply comes from ${OTHER_STUB_MODEL.name}.`)).toBeVisible();

  await box.fill("Where is it going?");
  await box.press("Enter");
  await expect(log).toContainText("Where is it going?");
  await expect
    .poll(() => chats.filter(({ step }) => step === "speak").map(({ model }) => model))
    .toEqual([STUB_MODEL.id, OTHER_STUB_MODEL.id]);
});

test("what one browser exports, another one imports", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /accept/ }).click();
  await page.goto("/personas");
  await page.getByRole("button", { name: "New persona" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Sailor");
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page.getByRole("list", { name: "Your personas" })).toContainText("Sailor");

  await page.goto("/settings");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(/^racter-everything-\d{4}-\d{2}-\d{2}\.json$/);

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: /accept/ }).click();
  await other.goto("/settings");
  const choosing = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Import", exact: true }).click();
  await (await choosing).setFiles(await file.path());
  await expect(other.getByText("Imported 1 persona.")).toBeVisible();
  await expect(other.getByRole("link", { name: /Sailor/ })).toBeVisible();
  await elsewhere.close();
});
