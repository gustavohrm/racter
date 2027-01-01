import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { ModelInfo } from "../ai/types";
import { ProviderError } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, STORY_ID, TEST_MODEL, type StepProvider } from "../simulation/fixtures";
import { character, message, persona, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

vi.mock("@codenhub/toaster/dialog", () => ({ dialog: { confirm: vi.fn(async () => true), alert: vi.fn() } }));

const OTHER_MODEL: ModelInfo = { ...TEST_MODEL, id: "test/other-model", name: "Other model" };

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

async function setup(provider: StepProvider = createStepProvider()) {
  provider.listModels = async () => [TEST_MODEL, OTHER_MODEL];
  const services = createTestServices({ provider });
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona());
  await services.storage.stories.put(story());
  await services.storage.messages.put(
    message({ id: "a-1", author: "C", text: "See that sail?", createdAt: 1, thoughts: undefined }),
  );
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  return { services, provider };
}

const CHIP = "Model: Test model. Change it";

/** Opens the menu from under the message box, and returns it. */
async function openMenu() {
  await userEvent.click(await screen.findByRole("button", { name: CHIP }));
  return screen.findByRole("dialog", { name: "Choose a model" });
}

/** The row of a model, which is the button that chooses it. */
function row(menu: HTMLElement, name: string) {
  return within(menu).findByRole("button", { name: new RegExp(`^${name}[^:]*$`) });
}

async function storedModel(services: Awaited<ReturnType<typeof setup>>["services"]) {
  return (await services.storage.stories.get(STORY_ID))?.modelId;
}

describe("switching the story's model", () => {
  it("moves the story to the pressed model from the message box, so the next reply comes from it", async () => {
    const { services, provider } = await setup();
    const menu = await openMenu();
    expect(await row(menu, "Test model")).toHaveAttribute("aria-current", "true");

    await userEvent.click(await row(menu, "Other model"));

    expect(await screen.findByText("The next reply comes from Other model.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Model: Other model. Change it" })).toBeVisible();
    expect(await storedModel(services)).toBe(OTHER_MODEL.id);

    provider.stream({ chunks: ["A fishing boat."] });
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await screen.findByText("A fishing boat.");
    expect(new Set(provider.requests.map(({ modelId }) => modelId))).toEqual(new Set([OTHER_MODEL.id]));
  });

  it("switches from the details panel too", async () => {
    const { services } = await setup();
    await userEvent.click(await screen.findByRole("button", { name: "Details" }));
    await userEvent.click(screen.getByRole("tab", { name: "Story" }));
    const panel = screen.getByRole("complementary");

    await userEvent.click(await within(panel).findByRole("button", { name: CHIP }));
    await userEvent.click(await row(await screen.findByRole("dialog", { name: "Choose a model" }), "Other model"));

    expect(await within(panel).findByRole("button", { name: "Model: Other model. Change it" })).toBeVisible();
    expect(await storedModel(services)).toBe(OTHER_MODEL.id);
  });

  it("remembers the model for the next story the user starts", async () => {
    const { services } = await setup();

    await userEvent.click(await row(await openMenu(), "Other model"));

    await screen.findByText("The next reply comes from Other model.");
    expect(await services.preferences.getNextModelId()).toBe(OTHER_MODEL.id);
  });

  it("changes nothing when the menu is closed, whatever row the arrow keys reached", async () => {
    const { services } = await setup();
    const menu = await openMenu();
    await row(menu, "Other model");

    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(await row(menu, "Other model")).toHaveFocus();
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: CHIP })).toHaveFocus();
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
    expect(await services.preferences.getNextModelId()).toBeUndefined();
  });

  it("waits for a reply being written, showing the wait as busy and ending when the reply does", async () => {
    const { services, provider } = await setup();
    const held = provider.hold("appraisal");
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await held.reached;
    const menu = await openMenu();
    expect(await within(menu).findByText(/The reply being written finishes on Test model/)).toBeVisible();

    await userEvent.click(await row(menu, "Other model"));

    expect(await screen.findByRole("button", { name: "Model: Other model. Change it" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
    held.release();

    expect(await screen.findByText("The next reply comes from Other model.")).toBeInTheDocument();
    expect(await storedModel(services)).toBe(OTHER_MODEL.id);
  });

  it("drops a waiting switch when the user goes back to the model the story has", async () => {
    const { services, provider } = await setup();
    const held = provider.hold("appraisal");
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await held.reached;
    await userEvent.click(await row(await openMenu(), "Other model"));
    await userEvent.click(await screen.findByRole("button", { name: "Model: Other model. Change it" }));

    await userEvent.click(await row(await screen.findByRole("dialog"), "Test model"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: CHIP })).not.toHaveAttribute("aria-busy", "true");
    });
    held.release();
    await screen.findByRole("button", { name: "Send" });
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
  });

  it("says so when the story is gone, and writes nothing", async () => {
    const { services } = await setup();
    const menu = await openMenu();
    const other = await row(menu, "Other model");
    await services.storage.stories.delete(STORY_ID);

    await userEvent.click(other);

    expect(await screen.findByRole("alert")).toHaveTextContent(/no longer in this browser/);
    expect(await services.storage.stories.get(STORY_ID)).toBeUndefined();
    expect(await services.preferences.getNextModelId()).toBeUndefined();
  });
});

describe("a reply the provider refused", () => {
  function failing(
    provider: StepProvider,
    kind: ProviderError["kind"],
    details: { isBlocked?: boolean; isKeyMissing?: boolean } = {},
  ): StepProvider {
    return {
      ...provider,
      generateObject: async () => {
        throw new ProviderError({ provider: "openrouter", kind, ...details });
      },
    };
  }

  it("offers to pick another model, which opens the menu in place, on the story's model", async () => {
    await setup(failing(createStepProvider(), "invalid-request"));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");
    await userEvent.click(within(alert).getByRole("button", { name: "Pick another model" }));

    const menu = await screen.findByRole("dialog", { name: "Choose a model" });
    expect(await row(menu, "Test model")).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("names the provider's filter when that is what refused it, and offers another model", async () => {
    await setup(failing(createStepProvider(), "invalid-request", { isBlocked: true }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent(/content filter/);
    expect(within(alert).getByRole("button", { name: "Pick another model" })).toBeVisible();
  });

  it("does not offer it for a failure the model did not cause", async () => {
    await setup(failing(createStepProvider(), "rate-limit"));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByRole("button", { name: "Try again" })).toBeVisible();
    expect(within(alert).queryByRole("button", { name: "Pick another model" })).not.toBeInTheDocument();
  });

  it.each([
    ["no key is saved", true, /No key is saved/],
    ["the key was refused", false, /refused the key/],
  ])("leads to Settings, and keeps what was said, when %s", async (_, isKeyMissing, says) => {
    await setup(failing(createStepProvider(), "auth", { isKeyMissing }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent(says);
    expect(within(alert).getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeVisible();
    expect(within(alert).queryByRole("button", { name: "Pick another model" })).not.toBeInTheDocument();
    expect(screen.getByText("Who sails it?")).toBeVisible();
  });
});
