import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, persona, story } from "../storage/fixtures";
import { CAST_MAX, MODEL_ID_MAX, firstBranch } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { NewStoryPage } from "./new-story-page";

const MODELS = [
  {
    id: "acme/haiku",
    name: "Acme Haiku",
    contextLength: 8000,
    pricing: { input: 1, output: 2 },
    supports: { tools: true, structuredOutputs: true, jsonMode: true },
  },
  {
    id: "acme/sonnet",
    name: "Acme Sonnet",
    contextLength: 8000,
    pricing: { input: 3, output: 6 },
    supports: { tools: true, structuredOutputs: true, jsonMode: true },
  },
];

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

async function setup(options: { preferred?: string; drafts?: readonly string[] } = {}) {
  const services = createTestServices({
    provider: createScriptedProvider({
      models: MODELS,
      streamReplies: options.drafts ? [{ chunks: options.drafts }] : [],
    }),
  });
  await services.storage.characters.put(
    character({ id: "c1", name: "Keeper", scenario: "A storm is coming.", openingMessage: "See that sail?" }),
  );
  await services.storage.characters.put(
    character({ id: "c2", name: "Baker", scenario: undefined, openingMessage: undefined }),
  );
  await services.storage.personas.put(persona({ id: "p1", name: "Sailor", isDefault: true }));
  await services.storage.personas.put(persona({ id: "p2", name: "Cook", isDefault: false }));
  if (options.drafts) {
    // Obviously not a key any provider issued.
    await services.storage.keys.put({ provider: "openrouter", key: "fake-key-for-tests-0000", addedAt: TEST_NOW });
  }
  if (options.preferred) {
    await services.preferences.setNextModelId(options.preferred);
  }
  return services;
}

function renderPage(services: Awaited<ReturnType<typeof setup>>, route = "/stories/new") {
  return renderScreen(
    <Routes>
      <Route path="/stories/new" element={<NewStoryPage />} />
      <Route path="/stories/:storyId" element={<p>the story</p>} />
    </Routes>,
    { route, services },
  );
}

describe("starting a story", () => {
  it("copies the character's scenario and opening message, and the default persona", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1");

    expect(await screen.findByLabelText("Scenario")).toHaveValue("A storm is coming.");
    expect(screen.getByLabelText("Opening message")).toHaveValue("See that sail?");
    expect(screen.getByRole("radio", { name: "Sailor" })).toBeChecked();
  });

  it("starts with the model the address names, whatever was used last", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1&model=acme%2Fsonnet");

    expect(await screen.findByRole("button", { name: "Model: Acme Sonnet. Change it" })).toBeVisible();
  });

  it.each([
    ["an empty model", ""],
    ["one too long to be a model", "x".repeat(MODEL_ID_MAX + 1)],
  ])("ignores %s in the address", async (_, asked) => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, `/stories/new?character=c1&model=${asked}`);

    expect(await screen.findByRole("button", { name: "Model: Acme Haiku. Change it" })).toBeVisible();
  });

  it("refills the scenario and opening when another character comes first", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Baker" }));
    expect(screen.getByLabelText("Scenario")).toHaveValue("A storm is coming.");

    await userEvent.click(screen.getByRole("checkbox", { name: "Keeper" }));

    expect(screen.getByLabelText("Scenario")).toHaveValue("");
    expect(screen.getByLabelText("Opening message")).toHaveValue("");
  });

  it("saves the story with the edited scenario and the opening as the character's first message", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1");
    const scenario = await screen.findByLabelText("Scenario");
    await userEvent.clear(scenario);
    await userEvent.type(scenario, "Calm seas.");
    await userEvent.click(screen.getByRole("button", { name: "Model: Acme Haiku. Change it" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Acme Sonnet[^:]*$/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    expect(await screen.findByText("the story")).toBeInTheDocument();
    const [saved] = await services.storage.stories.list();
    expect(saved).toMatchObject({
      cast: [{ characterId: "c1" }],
      personaId: "p1",
      scenario: "Calm seas.",
      modelId: "acme/sonnet",
      title: "",
    });
    await expect(services.storage.messages.list(firstBranch(saved!.id))).resolves.toMatchObject([
      { author: "c1", heardBy: [], text: "See that sail?" },
    ]);
    await expect(services.preferences.getNextModelId()).resolves.toBe("acme/sonnet");
  });

  it("says where stories are kept on the first one, and not again", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    const first = renderPage(services, "/stories/new?character=c1");
    expect(await screen.findByText(/kept in this browser and nowhere else/)).toBeVisible();
    first.unmount();
    await services.storage.stories.put(story());

    renderPage(services, "/stories/new?character=c1");

    await screen.findByRole("button", { name: "Start story" });
    await waitFor(() => {
      expect(screen.queryByText(/kept in this browser/)).not.toBeInTheDocument();
    });
  });

  it("drafts the scenario from the character's", async () => {
    const services = await setup({ preferred: "acme/haiku", drafts: ["The lamp ", "is out."] });
    renderPage(services, "/stories/new?character=c1");

    await userEvent.click(await screen.findByRole("button", { name: "Improve: Scenario" }));
    const use = await screen.findByRole("button", { name: "Use this" });
    await waitFor(() => {
      expect(use).toBeEnabled();
    });
    await userEvent.click(use);

    expect(screen.getByLabelText("Scenario")).toHaveValue("The lamp is out.");
  });

  it("saves no first message when the opening is empty", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c2");
    await screen.findByLabelText("Scenario");
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    await screen.findByText("the story");
    const [saved] = await services.storage.stories.list();
    await expect(services.storage.messages.list(firstBranch(saved!.id))).resolves.toEqual([]);
  });

  it("asks for a model when none is chosen, and saves nothing", async () => {
    const services = await setup();
    renderPage(services, "/stories/new?character=c1");
    await screen.findByLabelText("Scenario");
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a model.");
    await waitFor(async () => {
      await expect(services.storage.stories.list()).resolves.toEqual([]);
    });
  });

  it("asks a player with no persona for a name, and keeps it as their default persona", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    await services.storage.personas.delete("p1");
    await services.storage.personas.delete("p2");
    renderPage(services, "/stories/new?character=c1");
    await userEvent.click(await screen.findByRole("button", { name: "Start story" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Give yourself a name");

    await userEvent.type(screen.getByLabelText("Your name in the story"), "Sailor");
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    await screen.findByText("the story");
    const [saved] = await services.storage.personas.list();
    expect(saved).toMatchObject({ name: "Sailor", isDefault: true });
    await expect(services.storage.stories.list()).resolves.toMatchObject([{ personaId: saved!.id }]);
  });

  it("points to creating a character when there are none", async () => {
    renderPage(createTestServices());

    expect(await screen.findByText(/needs a character/)).toBeInTheDocument();
  });
});

describe("a story of several", () => {
  async function pickBoth() {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Baker" }));
    return services;
  }

  it("asks a story of one nothing about a cast", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    renderPage(services, "/stories/new?character=c1");
    await screen.findByLabelText("Scenario");

    expect(screen.queryByLabelText("How they know each other")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "How much they talk" })).not.toBeInTheDocument();
  });

  it("saves who is in it, how they know each other, how much they talk, and who says the first line", async () => {
    const services = await pickBoth();
    await userEvent.type(screen.getByLabelText("How they know each other"), "Old rivals.");
    await userEvent.click(screen.getByRole("radio", { name: "A lot" }));
    const opener = screen.getByRole("group", { name: "Who says it" });
    expect(within(opener).getByRole("radio", { name: "Keeper" })).toBeChecked();
    await userEvent.click(within(opener).getByRole("radio", { name: "Baker" }));
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    await screen.findByText("the story");
    const [saved] = await services.storage.stories.list();
    expect(saved).toMatchObject({
      cast: [{ characterId: "c1" }, { characterId: "c2" }],
      relations: "Old rivals.",
      talk: "lot",
    });
    await expect(services.storage.messages.list(firstBranch(saved!.id))).resolves.toMatchObject([
      { author: "c2", heardBy: ["c1"], text: "See that sail?" },
    ]);
  });

  it("saves the side characters, with one character or several", async () => {
    const services = await pickBoth();
    await userEvent.click(screen.getByRole("checkbox", { name: "Baker" }));
    await userEvent.type(screen.getByLabelText("Side characters"), " Tom, the barman. ");
    await userEvent.click(screen.getByRole("button", { name: "Start story" }));

    await screen.findByText("the story");
    const [saved] = await services.storage.stories.list();
    expect(saved).toMatchObject({ cast: [{ characterId: "c1" }], sideCharacters: "Tom, the barman." });
  });

  it("keeps the scene the author wrote when another character comes first", async () => {
    await pickBoth();
    await userEvent.type(screen.getByLabelText("Scenario"), " Soon.");

    await userEvent.click(screen.getByRole("checkbox", { name: "Keeper" }));

    expect(screen.getByLabelText("Scenario")).toHaveValue("A storm is coming. Soon.");
  });

  it("does not take two people with one name, and says why", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    await services.storage.characters.put(character({ id: "c3", name: "keeper " }));
    await services.storage.characters.put(character({ id: "c4", name: "Sailor" }));
    renderPage(services, "/stories/new?character=c1");

    expect(await screen.findByRole("checkbox", { name: "keeper" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Sailor" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Baker" })).toBeEnabled();
    expect(screen.getByText(/tells people apart by name/)).toBeVisible();
  });

  it("does not start with a character who has the player's name", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    await services.storage.characters.put(character({ id: "c4", name: "Sailor" }));
    renderPage(services, "/stories/new?character=c4");
    await userEvent.click(await screen.findByRole("button", { name: "Start story" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("You and a character are both Sailor");
    await expect(services.storage.stories.list()).resolves.toEqual([]);
  });

  it("takes no more than a cast holds", async () => {
    const services = await setup({ preferred: "acme/haiku" });
    for (let index = 0; index < CAST_MAX; index += 1) {
      // oxlint-disable-next-line no-await-in-loop -- a handful of writes to a fake store.
      await services.storage.characters.put(character({ id: `x${index}`, name: `Extra ${index}` }));
    }
    renderPage(services);
    for (let index = 0; index < CAST_MAX; index += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one press after another, as a person does.
      await userEvent.click(await screen.findByRole("checkbox", { name: `Extra ${index}` }));
    }

    expect(screen.getByRole("checkbox", { name: "Baker" })).toBeDisabled();
    expect(screen.getByText(/this one is full/)).toBeVisible();
  });
});
