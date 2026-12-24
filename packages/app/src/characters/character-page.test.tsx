import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ScriptedProviderScript } from "../ai/scripted";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { CharacterEditorPage, CharacterPage } from "./character-page";

const dialogs = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: dialogs }));

const DRAFT = {
  traits: "Patient and dry",
  values: "Honesty",
  fears: "Fog",
  wants: "A clear sky",
  voice: "Quiet",
  limits: "Stays near the light",
  underStress: "Counts the waves",
  forgiveness: "Slowly, and brings it up for years",
  temperament: { mood: "Calm", relationship: { trust: 1, affection: 0, tension: -1 } },
};
// An obviously fake value: no provider could have issued it.
const FAKE_KEY = "fake-key-for-tests-0000";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  dialogs.confirm.mockReset();
  dialogs.alert.mockReset();
});

function setup(script: ScriptedProviderScript = {}, { withKey = true, withModel = true } = {}) {
  const services = createTestServices({
    provider: createScriptedProvider({ models: [MODEL], ...script }),
  });
  return { services, ready: prepare(services, withKey, withModel) };
}

const MODEL = {
  id: "acme/haiku",
  name: "Acme Haiku",
  contextLength: 8000,
  pricing: { input: 1, output: 2 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};

async function prepare(services: ReturnType<typeof createTestServices>, withKey: boolean, withModel: boolean) {
  if (withKey) {
    await services.storage.keys.put({ provider: "openrouter", key: FAKE_KEY, addedAt: TEST_NOW });
  }
  if (withModel) {
    await services.preferences.setNextModelId(MODEL.id);
  }
}

function renderEditor(services: ReturnType<typeof createTestServices>, route = "/characters/new") {
  return renderScreen(
    <Routes>
      <Route path="/characters/new" element={<CharacterEditorPage />} />
      <Route path="/characters/:characterId/edit" element={<CharacterEditorPage />} />
      <Route path="/characters/:characterId" element={<CharacterPage />} />
      <Route path="/characters" element={<p>the list</p>} />
    </Routes>,
    { route, services },
  );
}

async function fillBasics() {
  await userEvent.type(screen.getByLabelText("Name"), "Keeper");
  await userEvent.type(screen.getByLabelText("Description"), "Keeps the lighthouse.");
  await userEvent.type(screen.getByLabelText("Scenario"), "A storm is coming.");
}

const SKETCH = {
  name: "Oriel",
  description: "Runs a flower shop.",
  scenario: "Ten minutes before closing.",
  openingMessage: "We're closing.",
  exampleDialogue: "You: Roses?",
};

async function writeFromIdea() {
  await userEvent.click(screen.getByRole("button", { name: "Describe them" }));
  await userEvent.type(screen.getByLabelText("Your idea"), "A retired smuggler{Enter}");
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Use character" })).toBeEnabled();
  });
}

describe("starting from an idea", () => {
  it("fills the form and drafts the personality once the character is accepted, and saves nothing", async () => {
    const { services, ready } = setup({ objectReplies: [SKETCH, DRAFT] });
    await ready;
    renderEditor(services);

    await writeFromIdea();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    await userEvent.click(screen.getByRole("button", { name: "Use character" }));

    expect(await screen.findByLabelText("Traits")).toHaveValue("Patient and dry");
    expect(screen.getByLabelText("Name")).toHaveValue("Oriel");
    expect(screen.getByLabelText("Description")).toHaveValue("Runs a flower shop.");
    expect(screen.getByLabelText("Opening message")).toHaveValue("We're closing.");
    await expect(services.storage.characters.list()).resolves.toEqual([]);
  });

  it("leaves what the author has already written as it is", async () => {
    const { openingMessage, exampleDialogue } = SKETCH;
    const { services, ready } = setup({ objectReplies: [{ openingMessage, exampleDialogue }, DRAFT] });
    await ready;
    renderEditor(services);
    await fillBasics();

    await writeFromIdea();
    await userEvent.click(screen.getByRole("button", { name: "Use character" }));

    await screen.findByLabelText("Traits");
    expect(screen.getByLabelText("Name")).toHaveValue("Keeper");
    expect(screen.getByLabelText("Description")).toHaveValue("Keeps the lighthouse.");
    expect(screen.getByLabelText("Scenario")).toHaveValue("A storm is coming.");
    expect(screen.getByLabelText("Example dialogue")).toHaveValue("You: Roses?");
  });

  it("keeps the idea when the draft fails, and has nothing to start without one", async () => {
    const { services, ready } = setup();
    await ready;
    renderEditor(services);
    await userEvent.click(screen.getByRole("button", { name: "Describe them" }));
    expect(screen.getByRole("button", { name: "Write character" })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Your idea"), "A retired smuggler{Enter}");

    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByLabelText("Your idea")).toHaveValue("A retired smuggler");
  });
});

it("saves the color chosen for a character, and goes back to the one their name gives", async () => {
  const { services, ready } = setup();
  await ready;
  await services.storage.characters.put(character({ id: "c1" }));
  const first = renderEditor(services, "/characters/c1/edit");
  await userEvent.click(await screen.findByRole("radio", { name: "Teal" }));
  await userEvent.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(async () => {
    expect((await services.storage.characters.get("c1"))?.hue).toBe(190);
  });
  first.unmount();

  renderEditor(services, "/characters/c1/edit");
  expect(await screen.findByRole("radio", { name: "Teal" })).toBeChecked();
  await userEvent.click(screen.getByRole("radio", { name: "Automatic, from the name" }));
  await userEvent.click(screen.getByRole("button", { name: /^Save/ }));

  await waitFor(async () => {
    expect((await services.storage.characters.get("c1"))?.hue).toBeUndefined();
  });
});

describe("drafting a personality", () => {
  it("drafts on the next-new-story model and shows the draft to correct before saving", async () => {
    const { services, ready } = setup({ objectReplies: [DRAFT] });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));

    expect(await screen.findByLabelText("Traits")).toHaveValue("Patient and dry");
    await expect(services.storage.characters.list()).resolves.toEqual([]);
  });

  it("records what the draft cost, with the attempt that did not fit", async () => {
    const { services, ready } = setup({
      objectReplies: [
        { value: {}, cost: 0.25 },
        { value: DRAFT, cost: 0.5 },
      ],
    });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));
    await screen.findByLabelText("Traits");

    await waitFor(async () => {
      expect(await services.storage.uses.list()).toEqual([
        { id: expect.any(String), modelId: MODEL.id, kind: "draft", at: TEST_NOW, cost: 0.75 },
      ]);
    });
  });

  it("drafts how they forgive, and asks again when the draft leaves it out", async () => {
    const { forgiveness, ...incomplete } = DRAFT;
    const { services, ready } = setup({ objectReplies: [incomplete, DRAFT] });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));

    expect(await screen.findByLabelText("How they forgive")).toHaveValue(forgiveness);
  });

  it("keeps everything the author typed when the draft fails", async () => {
    const { services, ready } = setup({ objectReplies: [{ raw: "not json at all" }, { raw: "still not" }] });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The draft failed, and nothing you typed was lost.");
    expect(screen.getByLabelText("Name")).toHaveValue("Keeper");
    expect(screen.getByLabelText("Description")).toHaveValue("Keeps the lighthouse.");
    expect(screen.getByLabelText("Scenario")).toHaveValue("A storm is coming.");
    expect(screen.queryByLabelText("Traits")).not.toBeInTheDocument();
  });

  it("points to Settings, and keeps the form, when no key is saved", async () => {
    const { services, ready } = setup({}, { withKey: false });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("link", { name: "Open Settings in a new tab" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Keeper");
  });

  it("asks for a model first when none is chosen, then drafts with it and remembers the choice for the next story", async () => {
    const { services, ready } = setup({ objectReplies: [DRAFT] }, { withModel: false });
    await ready;
    renderEditor(services);
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));
    await userEvent.click(await screen.findByRole("button", { name: "Choose a model" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Acme Haiku[^:]*$/ }));

    await waitFor(async () => {
      await expect(services.preferences.getNextModelId()).resolves.toBe("acme/haiku");
    });
    expect(await screen.findByLabelText("Traits")).toBeInTheDocument();
  });

  it("saves the corrected character, with optional fields left empty stored as absent", async () => {
    const { services, ready } = setup({ objectReplies: [DRAFT] });
    await ready;
    renderEditor(services);
    await userEvent.type(screen.getByLabelText("Name"), "Keeper");
    await userEvent.type(screen.getByLabelText("Description"), "Keeps the lighthouse.");
    await userEvent.click(screen.getByRole("button", { name: "Draft personality" }));
    const traits = await screen.findByLabelText("Traits");
    await userEvent.clear(traits);
    await userEvent.type(traits, "Corrected");
    await userEvent.click(screen.getByRole("button", { name: "Save character" }));

    await waitFor(async () => {
      const [saved] = await services.storage.characters.list();
      expect(saved).toMatchObject({ name: "Keeper", personality: { traits: "Corrected" } });
      expect(saved?.scenario).toBeUndefined();
      expect(saved?.openingMessage).toBeUndefined();
    });
  });
});

describe("a character written before how they forgive was asked", () => {
  it("opens as it is, and keeps it once it is written", async () => {
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1" }));
    const { unmount } = renderEditor(services, "/characters/c1");
    expect(await screen.findByText("Under stress")).toBeVisible();
    expect(screen.queryByText("How they forgive")).not.toBeInTheDocument();
    unmount();

    renderEditor(services, "/characters/c1/edit");
    const field = await screen.findByLabelText("How they forgive");
    expect(field).toHaveValue("");
    await userEvent.type(field, "Never.");
    await userEvent.click(screen.getByRole("button", { name: "Save character" }));

    expect(await screen.findByText("Never.")).toBeVisible();
    expect((await services.storage.characters.get("c1"))?.personality.forgiveness).toBe("Never.");
  });
});

describe("deleting a character", () => {
  it("names the character and counts the stories that go with them", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.stories.put(story({ id: "s1", cast: [{ characterId: "c1" }] }));
    await services.storage.stories.put(story({ id: "s2", cast: [{ characterId: "c1" }] }));
    renderEditor(services, "/characters/c1");
    await userEvent.click(await screen.findByRole("button", { name: /^More for/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete character" }));

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalledOnce();
    });
    const [message, options] = dialogs.confirm.mock.calls[0] as [string, { title: string }];
    expect(options.title).toBe("Delete Keeper?");
    expect(message).toContain("2 stories");
    await expect(services.storage.characters.get("c1")).resolves.toBeDefined();
  });

  it("refuses while they share a story with others, and lists those stories instead of asking", async () => {
    dialogs.alert.mockResolvedValue(undefined);
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.characters.put(character({ id: "c2", name: "Baker" }));
    const cast = [{ characterId: "c1" }, { characterId: "c2", isSetAside: true }];
    await services.storage.stories.put(story({ id: "s1", cast, title: "Landfall" }));
    await services.storage.stories.put(story({ id: "s2", cast, title: "" }));
    renderEditor(services, "/characters/c1");
    await userEvent.click(await screen.findByRole("button", { name: /^More for/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete character" }));

    await waitFor(() => {
      expect(dialogs.alert).toHaveBeenCalledOnce();
    });
    const [message, options] = dialogs.alert.mock.calls[0] as [string, { title: string }];
    expect(options.title).toBe("Keeper shares a story with others");
    expect(message).toContain("Landfall");
    expect(message).toContain("Keeper and Baker");
    expect(dialogs.confirm).not.toHaveBeenCalled();
    await expect(services.storage.characters.get("c1")).resolves.toBeDefined();
    await expect(services.storage.stories.list()).resolves.toHaveLength(2);
  });

  it("deletes the character and their stories once confirmed, and returns to the list", async () => {
    dialogs.confirm.mockResolvedValue(true);
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1" }));
    await services.storage.stories.put(story({ id: "s1", cast: [{ characterId: "c1" }] }));
    renderEditor(services, "/characters/c1");
    await userEvent.click(await screen.findByRole("button", { name: /^More for/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete character" }));

    expect(await screen.findByText("the list")).toBeInTheDocument();
    await expect(services.storage.characters.get("c1")).resolves.toBeUndefined();
    await expect(services.storage.stories.get("s1")).resolves.toBeUndefined();
  });
});

describe("a saved character's page", () => {
  it("lists their stories, and offers a new one", async () => {
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.stories.put(story({ id: "s1", cast: [{ characterId: "c1" }], title: "Landfall" }));
    renderEditor(services, "/characters/c1");

    const list = await screen.findByRole("list", { name: "Stories with this character" });
    expect(within(list).getByRole("link", { name: "Landfall" })).toHaveAttribute("href", "/stories/s1");
    expect(screen.getByRole("link", { name: "New story" })).toHaveAttribute("href", "/stories/new?character=c1");
  });

  it("shows who they are, and leads to the editor with everything filled in", async () => {
    const { services } = setup();
    await services.storage.characters.put(
      character({ id: "c1", name: "Keeper", description: "Keeps the lighthouse." }),
    );
    renderEditor(services, "/characters/c1");

    expect(await screen.findByText("Keeps the lighthouse.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Edit" }));

    expect(await screen.findByLabelText("Name")).toHaveValue("Keeper");
    expect(screen.getByLabelText("Description")).toHaveValue("Keeps the lighthouse.");
  });

  it("closes the menu on Escape, and gives focus back to its button", async () => {
    const { services } = setup();
    await services.storage.characters.put(character({ id: "c1" }));
    renderEditor(services, "/characters/c1");
    const more = await screen.findByRole("button", { name: /^More for/ });
    await userEvent.click(more);
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });

  it("says so when no character has the address", async () => {
    const { services } = setup();
    renderEditor(services, "/characters/nope");

    expect(await screen.findByRole("heading", { name: "Character not found" })).toBeInTheDocument();
  });
});
