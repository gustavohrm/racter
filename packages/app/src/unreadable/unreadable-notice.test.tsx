import { memoryDriver } from "@codenhub/store";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { CharactersPage } from "../characters/characters-page";
import { HomePage } from "../home/home-page";
import { i18n } from "../i18n";
import { ModelsPage } from "../models/models-page";
import { PersonasPage } from "../personas/personas-page";
import { message, story } from "../storage/fixtures";
import { createStoreStorage } from "../storage/store";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { UnreadableNotice } from "./unreadable-notice";

const dialogs = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: dialogs }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

beforeEach(() => {
  dialogs.confirm.mockReset();
});

/** Services over storage that holds, beside `texts`, records no version of the schemas accepts. */
async function servicesWith(texts: Record<string, string>) {
  const driver = memoryDriver();
  const services = createTestServices({ storage: createStoreStorage({ driver }) });
  await Promise.all(Object.entries(texts).map(([key, text]) => driver.set(key, text)));
  return services;
}

describe("records that cannot be read", () => {
  it.each([
    ["stories", <HomePage key="stories" />, { "story:S1": "{}" }, /^1 story is stored/],
    ["characters", <CharactersPage key="characters" />, { "character:C1": "{}", "character:C2": "{" }, /^2 characters/],
    ["personas", <PersonasPage key="personas" />, { "persona:P1": "{}" }, /^1 persona is stored/],
    ["what models did", <ModelsPage key="models" />, { "model-use:U1": "{}" }, /^1 record of what a model did/],
  ])("are reported on the screen that lists %s", async (_, screen_, texts, expected) => {
    renderScreen(screen_, { services: await servicesWith(texts) });

    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  it("are reported in the story they belong to, messages and memory together", async () => {
    const services = await servicesWith({ "message:A:01": "{}", "memory:A:V1": "{}", "message:B:01": "{}" });
    await services.storage.messages.put(message());
    renderScreen(<UnreadableNotice kind="story" storyId="A" />, { services });

    expect(await screen.findByText(/^2 messages or memories/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("are reported in their story when it is a branch", async () => {
    const services = await servicesWith({ "branch:A:03": "{}" });
    renderScreen(<UnreadableNotice kind="story" storyId="A" />, { services });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows nothing when every record can be read", async () => {
    const services = await servicesWith({});
    await services.storage.stories.put(story());
    renderScreen(<HomePage />, { services });

    expect(await screen.findByRole("list", { name: "Your stories" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers no way to delete a character that cannot be read, which would take readable stories along", async () => {
    renderScreen(<CharactersPage />, { services: await servicesWith({ "character:C1": "{}" }) });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("deletes the stories that cannot be read once the user confirms, with their messages, and no other", async () => {
    dialogs.confirm.mockResolvedValue(true);
    const services = await servicesWith({ "story:S1": "{}", "message:S1:01": "{}" });
    await services.storage.stories.put(story());
    renderScreen(<HomePage />, { services });

    await userEvent.click(await screen.findByRole("button", { name: "Delete what cannot be read" }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    await expect(services.storage.stories.listUnreadable()).resolves.toEqual([]);
    await expect(services.storage.messages.listUnreadable("S1")).resolves.toEqual([]);
    await expect(services.storage.stories.get("A")).resolves.toBeDefined();
  });

  it("keeps them when the user cancels", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const services = await servicesWith({ "story:S1": "{}" });
    renderScreen(<HomePage />, { services });

    await userEvent.click(await screen.findByRole("button", { name: "Delete what cannot be read" }));

    expect(dialogs.confirm).toHaveBeenCalledOnce();
    await expect(services.storage.stories.listUnreadable()).resolves.toEqual(["S1"]);
  });
});
