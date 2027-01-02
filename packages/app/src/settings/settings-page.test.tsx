import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, persona, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { SettingsPage } from "./settings-page";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: { confirm, alert: vi.fn() } }));

// Obviously fake values: none could have been issued by a provider.
const SAVED_KEY = "sk-or-fake-saved-key-for-tests-a3f9";
const GOOD_KEY = "fake-good-key-for-tests-0001";
const REFUSED_KEY = "fake-refused-key-for-tests-0002";
const BROKE_KEY = "fake-broke-key-for-tests-0003";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  confirm.mockReset();
});

function servicesWithKeys() {
  return createTestServices({
    provider: createScriptedProvider({
      keyAnswers: {
        [GOOD_KEY]: { valid: true },
        [REFUSED_KEY]: { valid: false, reason: "rejected" },
        [BROKE_KEY]: { valid: false, reason: "no-credit" },
        "fake-offline-key-for-tests-0004": "network",
      },
    }),
  });
}

async function saveKey(services: ReturnType<typeof createTestServices>, key = SAVED_KEY) {
  await services.storage.keys.put({ provider: "openrouter", key, addedAt: TEST_NOW });
}

describe("the saved key", () => {
  it("is shown masked, and the full key is nowhere on the page", async () => {
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });

    expect(await screen.findByText("sk-or-…a3f9")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SAVED_KEY);
  });

  it("says no key is saved when there is none", async () => {
    renderScreen(<SettingsPage />, { services: servicesWithKeys() });

    expect(await screen.findByText(/No key is saved/)).toBeInTheDocument();
  });
});

describe("pasting a key", () => {
  it("saves a key the provider accepts, and shows it masked", async () => {
    const services = servicesWithKeys();
    renderScreen(<SettingsPage />, { services });
    await userEvent.type(await screen.findByLabelText("OpenRouter key"), GOOD_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    expect(await screen.findByText(/The key is saved in this browser/)).toBeInTheDocument();
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: GOOD_KEY });
    expect(document.body.textContent).not.toContain(GOOD_KEY);
  });

  it("does not save a key the provider refuses", async () => {
    const services = servicesWithKeys();
    renderScreen(<SettingsPage />, { services });
    await userEvent.type(await screen.findByLabelText("OpenRouter key"), REFUSED_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("OpenRouter refused this key. Nothing was saved.");
    await expect(services.storage.keys.get("openrouter")).resolves.toBeUndefined();
  });

  it("saves a key that spent its own limit, and says so without blaming the account", async () => {
    const services = servicesWithKeys();
    renderScreen(<SettingsPage />, { services });
    await userEvent.type(await screen.findByLabelText("OpenRouter key"), BROKE_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    expect(await screen.findByText(/reached its own spending limit/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Continue/ })).not.toBeInTheDocument();
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: BROKE_KEY });
  });

  it("saves nothing when the provider cannot be reached, and says why", async () => {
    const services = servicesWithKeys();
    renderScreen(<SettingsPage />, { services });
    await userEvent.type(await screen.findByLabelText("OpenRouter key"), "fake-offline-key-for-tests-0004");
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nothing was saved\. The provider could not be reached/);
    await expect(services.storage.keys.get("openrouter")).resolves.toBeUndefined();
  });

  it("asks for a key before checking an empty field", async () => {
    renderScreen(<SettingsPage />, { services: servicesWithKeys() });
    await userEvent.click(await screen.findByRole("button", { name: "Check and save" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Paste a key first.");
  });
});

describe("replacing the key", () => {
  it("keeps the old key when the new one is refused", async () => {
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Replace key" }));
    await userEvent.type(screen.getByLabelText("OpenRouter key"), REFUSED_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    await screen.findByRole("alert");
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: SAVED_KEY });
  });

  it("swaps the key once the new one is valid", async () => {
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Replace key" }));
    await userEvent.type(screen.getByLabelText("OpenRouter key"), GOOD_KEY);
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    await waitFor(async () => {
      await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: GOOD_KEY });
    });
  });

  it("goes back to the current key when asked to keep it", async () => {
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Replace key" }));
    await userEvent.click(screen.getByRole("button", { name: "Keep the current key" }));

    expect(screen.queryByLabelText("OpenRouter key")).not.toBeInTheDocument();
    expect(screen.getByText("sk-or-…a3f9")).toBeInTheDocument();
  });
});

describe("removing the key", () => {
  it("deletes it once the user confirms", async () => {
    confirm.mockResolvedValue(true);
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Remove key" }));

    expect(await screen.findByText(/The key was removed/)).toBeInTheDocument();
    await expect(services.storage.keys.get("openrouter")).resolves.toBeUndefined();
  });

  it("keeps it when the user cancels", async () => {
    confirm.mockResolvedValue(false);
    const services = servicesWithKeys();
    await saveKey(services);
    renderScreen(<SettingsPage />, { services });
    await userEvent.click(await screen.findByRole("button", { name: "Remove key" }));

    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: SAVED_KEY });
  });
});

describe("connecting with OpenRouter", () => {
  it("sends the browser to OpenRouter and keeps the verifier for the way back", async () => {
    const redirect = vi.fn();
    renderScreen(<SettingsPage redirect={redirect} />, { services: servicesWithKeys() });
    await userEvent.click(await screen.findByRole("button", { name: "Connect OpenRouter" }));

    await waitFor(() => {
      expect(redirect).toHaveBeenCalledOnce();
    });
    expect(String(redirect.mock.calls[0]?.[0])).toMatch(/^https:\/\/openrouter\.ai\/auth\?/);
    expect(sessionStorage.getItem("racter:oauth:openrouter:verifier")).toBeTruthy();
    sessionStorage.clear();
  });
});

describe("the way back to the story", () => {
  const CONNECTED = { pathname: "/settings", state: { connect: { status: "saved" } } };

  async function servicesWithStories() {
    const services = servicesWithKeys();
    await services.storage.characters.put(character({ id: "c1", name: "Mara" }));
    await services.storage.stories.put(story({ id: "s1", title: "The ferry", updatedAt: TEST_NOW }));
    await services.storage.stories.put(
      story({ id: "s2", title: "", cast: [{ characterId: "c1" }], updatedAt: TEST_NOW + 1 }),
    );
    return services;
  }

  it("is offered after signing in, for the story played last, by the name it goes by", async () => {
    renderScreen(<SettingsPage />, { services: await servicesWithStories(), route: CONNECTED });

    expect(await screen.findByText(/OpenRouter is connected/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Continue Mara" })).toHaveAttribute("href", "/stories/s2");
  });

  it("is offered after pasting a key", async () => {
    renderScreen(<SettingsPage />, { services: await servicesWithStories() });
    await userEvent.type(await screen.findByLabelText("OpenRouter key"), GOOD_KEY);
    expect(screen.queryByRole("link", { name: /^Continue/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));

    expect(await screen.findByRole("link", { name: "Continue Mara" })).toHaveAttribute("href", "/stories/s2");
  });

  it("is not offered when the sign-in saved nothing", async () => {
    renderScreen(<SettingsPage />, {
      services: await servicesWithStories(),
      route: { pathname: "/settings", state: { connect: { status: "incomplete" } } },
    });

    expect(await screen.findByText(/The sign-in did not finish/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Continue/ })).not.toBeInTheDocument();
  });

  it("is not offered when there is no story", async () => {
    renderScreen(<SettingsPage />, { services: servicesWithKeys(), route: CONNECTED });

    expect(await screen.findByText(/OpenRouter is connected/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Nobody yet/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Continue/ })).not.toBeInTheDocument();
  });
});

describe("the storage notice", () => {
  it("says where everything lives and what deletes it", async () => {
    renderScreen(<SettingsPage />, { services: servicesWithKeys() });

    expect(await screen.findByText(/kept in this browser, and nowhere else/)).toBeInTheDocument();
    expect(screen.getByText(/Clearing this site's data/)).toBeInTheDocument();
  });
});

describe("who new stories are played as", () => {
  it("names the default persona, and leads to the personas", async () => {
    const services = servicesWithKeys();
    await services.storage.personas.put(persona({ id: "p1", name: "Sailor", isDefault: true }));
    renderScreen(<SettingsPage />, { services });

    expect(await screen.findByRole("link", { name: /Sailor/ })).toHaveAttribute("href", "/personas");
  });

  it("says there is nobody yet when no persona is saved", async () => {
    renderScreen(<SettingsPage />, { services: servicesWithKeys() });

    expect(await screen.findByRole("link", { name: /Nobody yet/ })).toHaveAttribute("href", "/personas");
  });
});
