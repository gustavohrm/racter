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
    message({ id: "a-1", author: "character", text: "See that sail?", createdAt: 1, thoughts: undefined }),
  );
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  return { services, provider };
}

/** Opens the details panel and its model picker. */
async function openSwitcher() {
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  await userEvent.click(screen.getByRole("tab", { name: "Story" }));
  await userEvent.click(await screen.findByRole("button", { name: "Change model" }));
  return screen.findByRole("form", { name: "Change the model of this story" });
}

async function storedModel(services: Awaited<ReturnType<typeof setup>>["services"]) {
  return (await services.storage.stories.get(STORY_ID))?.modelId;
}

describe("switching the story's model", () => {
  it("starts on the story's own model, and changes nothing until the button is pressed", async () => {
    const { services } = await setup();

    const form = await openSwitcher();

    expect(await within(form).findByRole("radio", { name: /Test model/ })).toBeChecked();
    await userEvent.click(within(form).getByRole("radio", { name: /Other model/ }));
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
  });

  it("moves the story to the chosen model, so the next reply comes from it", async () => {
    const { services, provider } = await setup();
    const form = await openSwitcher();
    await userEvent.click(await within(form).findByRole("radio", { name: /Other model/ }));

    await userEvent.click(within(form).getByRole("button", { name: "Use this model" }));

    expect(await screen.findByText("The next reply comes from Other model.")).toBeVisible();
    expect(screen.queryByRole("form", { name: "Change the model of this story" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("complementary")).getByText("Other model")).toBeVisible();
    expect(screen.getByRole("button", { name: "Model: Other model. Change it" })).toBeVisible();
    expect(await storedModel(services)).toBe(OTHER_MODEL.id);

    provider.stream({ chunks: ["A fishing boat."] });
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await screen.findByText("A fishing boat.");
    expect(new Set(provider.requests.map(({ modelId }) => modelId))).toEqual(new Set([OTHER_MODEL.id]));
  });

  it("remembers the model for the next story the user starts", async () => {
    const { services } = await setup();
    const form = await openSwitcher();
    await userEvent.click(await within(form).findByRole("radio", { name: /Other model/ }));

    await userEvent.click(within(form).getByRole("button", { name: "Use this model" }));

    await screen.findByText("The next reply comes from Other model.");
    expect(await services.preferences.getNextModelId()).toBe(OTHER_MODEL.id);
  });

  it("leaves the story and the preference alone when the user cancels", async () => {
    const { services } = await setup();
    const form = await openSwitcher();
    await userEvent.click(await within(form).findByRole("radio", { name: /Other model/ }));

    await userEvent.click(within(form).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("form", { name: "Change the model of this story" })).not.toBeInTheDocument();
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
    expect(await services.preferences.getNextModelId()).toBeUndefined();
  });

  it("waits for a reply being written, showing the wait as busy and ending when the reply does", async () => {
    const { services, provider } = await setup();
    const held = provider.hold("appraisal");
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await held.reached;
    const form = await openSwitcher();
    await userEvent.click(await within(form).findByRole("radio", { name: /Other model/ }));

    await userEvent.click(within(form).getByRole("button", { name: "Use this model" }));

    expect(await within(form).findByText(/finishes on the model it began with/)).toBeVisible();
    expect(within(form).getByRole("button", { name: "Switching" })).toHaveAttribute("aria-busy", "true");
    expect(within(form).getByRole("button", { name: "Cancel" })).toBeEnabled();
    expect(await storedModel(services)).toBe(TEST_MODEL.id);
    held.release();

    expect(await screen.findByText("The next reply comes from Other model.")).toBeVisible();
    expect(await storedModel(services)).toBe(OTHER_MODEL.id);
  });

  it("says so when the story is gone, and writes nothing", async () => {
    const { services } = await setup();
    const form = await openSwitcher();
    await userEvent.click(await within(form).findByRole("radio", { name: /Other model/ }));
    await services.storage.stories.delete(STORY_ID);

    await userEvent.click(within(form).getByRole("button", { name: "Use this model" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent(/no longer in this browser/);
    expect(await services.storage.stories.get(STORY_ID)).toBeUndefined();
    expect(await services.preferences.getNextModelId()).toBeUndefined();
  });
});

describe("a reply the provider refused", () => {
  function failing(provider: StepProvider, kind: ProviderError["kind"]): StepProvider {
    return {
      ...provider,
      generateObject: async () => {
        throw new ProviderError({ provider: "openrouter", kind });
      },
    };
  }

  it("offers to pick another model, which opens the picker on the story's model", async () => {
    await setup(failing(createStepProvider(), "invalid-request"));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");
    await userEvent.click(within(alert).getByRole("button", { name: "Pick another model" }));

    const form = await screen.findByRole("form", { name: "Change the model of this story" });
    expect(await within(form).findByRole("radio", { name: /Test model/ })).toBeChecked();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Close details" })).toBeVisible();
    });
  });

  it("does not offer it for a failure the model did not cause", async () => {
    await setup(failing(createStepProvider(), "rate-limit"));
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByRole("button", { name: "Try again" })).toBeVisible();
    expect(within(alert).queryByRole("button", { name: "Pick another model" })).not.toBeInTheDocument();
  });
});
