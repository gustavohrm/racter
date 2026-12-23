import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { TEST_MODEL } from "../simulation/fixtures";
import { character, persona, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { PersonasPage } from "./personas-page";

const dialogs = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: dialogs }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  dialogs.confirm.mockReset();
  dialogs.alert.mockReset();
  dialogs.alert.mockResolvedValue(undefined);
});

describe("deleting a persona", () => {
  it("refuses while a story uses it, and lists those stories instead of asking", async () => {
    const services = createTestServices();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.personas.put(persona({ id: "p1", name: "Sailor" }));
    await services.storage.stories.put(
      story({ id: "s1", cast: [{ characterId: "c1" }], personaId: "p1", title: "Landfall" }),
    );
    await services.storage.stories.put(story({ id: "s2", cast: [{ characterId: "c1" }], personaId: "p1", title: "" }));
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Delete Sailor" }));

    await waitFor(() => {
      expect(dialogs.alert).toHaveBeenCalledOnce();
    });
    const [message, options] = dialogs.alert.mock.calls[0] as [string, { title: string }];
    expect(options.title).toBe("Sailor is still in use");
    expect(message).toContain("Landfall");
    expect(message).toContain("Keeper");
    expect(dialogs.confirm).not.toHaveBeenCalled();
    await expect(services.storage.personas.get("p1")).resolves.toBeDefined();
  });

  it("deletes a persona nobody uses once the user confirms", async () => {
    dialogs.confirm.mockResolvedValue(true);
    const services = createTestServices();
    await services.storage.personas.put(persona({ id: "p1", name: "Sailor" }));
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Delete Sailor" }));

    await waitFor(async () => {
      await expect(services.storage.personas.get("p1")).resolves.toBeUndefined();
    });
  });

  it("keeps a persona when the user cancels", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const services = createTestServices();
    await services.storage.personas.put(persona({ id: "p1", name: "Sailor" }));
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Delete Sailor" }));

    await expect(services.storage.personas.get("p1")).resolves.toBeDefined();
  });
});

describe("creating and editing", () => {
  it("fills a new persona from an idea, and saves nothing by itself", async () => {
    const services = createTestServices({
      provider: createScriptedProvider({
        models: [TEST_MODEL],
        objectReplies: [{ name: "Marek", description: "A tired detective." }],
      }),
    });
    // Obviously not a key any provider issued.
    await services.storage.keys.put({ provider: "openrouter", key: "fake-key-for-tests-0000", addedAt: TEST_NOW });
    await services.preferences.setNextModelId(TEST_MODEL.id);
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "New persona" }));

    await userEvent.click(screen.getByRole("button", { name: "From an idea" }));
    await userEvent.type(screen.getByLabelText("Who you want to be"), "a detective{Enter}");
    const use = await screen.findByRole("button", { name: "Use persona" });
    await waitFor(() => {
      expect(use).toBeEnabled();
    });
    await userEvent.click(use);

    expect(screen.getByLabelText("Name")).toHaveValue("Marek");
    expect(screen.getByLabelText("Description")).toHaveValue("A tired detective.");
    expect(screen.queryByRole("button", { name: "From an idea" })).not.toBeInTheDocument();
    await expect(services.storage.personas.list()).resolves.toEqual([]);
  });

  it("makes the first persona the default", async () => {
    const services = createTestServices();
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "New persona" }));
    await userEvent.type(screen.getByLabelText("Name"), "Sailor");
    await userEvent.click(screen.getByRole("button", { name: "Save persona" }));

    const list = await screen.findByRole("list", { name: "Your personas" });
    expect(within(list).getByText("Default")).toBeInTheDocument();
    await expect(services.storage.personas.list()).resolves.toMatchObject([{ name: "Sailor", isDefault: true }]);
  });

  it("asks for a name before saving", async () => {
    const services = createTestServices();
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "New persona" }));
    await userEvent.click(screen.getByRole("button", { name: "Save persona" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Give the persona a name.");
    await expect(services.storage.personas.list()).resolves.toEqual([]);
  });

  it("moves the default to the persona the user marks", async () => {
    const services = createTestServices();
    await services.storage.personas.put(persona({ id: "p1", name: "Sailor", isDefault: true }));
    await services.storage.personas.put(persona({ id: "p2", name: "Baker", isDefault: false }));
    renderScreen(<PersonasPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Edit Baker" }));
    await userEvent.click(screen.getByLabelText("Use for new stories"));
    await userEvent.click(screen.getByRole("button", { name: "Save persona" }));

    await waitFor(async () => {
      const all = await services.storage.personas.list();
      expect(all.find((p) => p.isDefault)?.id).toBe("p2");
    });
  });
});
