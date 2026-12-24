import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, message, persona, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { HomePage } from "./home-page";

const saveFile = vi.hoisted(() => vi.fn<(file: Blob, name: string) => void>());
vi.mock("../ui/save-file", () => ({ saveFile }));
const { confirm, alert } = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: { confirm, alert } }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  vi.resetAllMocks();
});

async function openMenu() {
  const services = createTestServices();
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona());
  await services.storage.stories.put(story());
  await services.storage.messages.put(message());
  renderScreen(<HomePage />, { services });
  await userEvent.click(await screen.findByRole("button", { name: "More for Landfall" }));
  return services;
}

it("exports the story from its menu, once the player has read what the file holds", async () => {
  confirm.mockResolvedValue(true);
  await openMenu();
  await userEvent.click(screen.getByRole("menuitem", { name: "Export story" }));

  await waitFor(() => {
    expect(saveFile).toHaveBeenCalledOnce();
  });
  expect(confirm.mock.calls[0]![0]).toMatch(/Your key is left out. The file is not encrypted/);
  const [file, name] = saveFile.mock.calls[0]!;
  expect(name).toMatch(/^racter-landfall-/);
  expect(await file.text()).toContain("The light is out.");
  expect(alert).not.toHaveBeenCalled();
});

it("exports nothing when the player thinks better of it", async () => {
  confirm.mockResolvedValue(false);
  await openMenu();
  await userEvent.click(screen.getByRole("menuitem", { name: "Export story" }));

  await waitFor(() => {
    expect(confirm).toHaveBeenCalledOnce();
  });
  expect(saveFile).not.toHaveBeenCalled();
});

it("says how many records the file misses, and why there is no file", async () => {
  confirm.mockResolvedValue(true);
  const services = await openMenu();
  vi.spyOn(services.storage.messages, "listUnreadable").mockResolvedValue(["X"]);
  await userEvent.click(screen.getByRole("menuitem", { name: "Export story" }));
  await waitFor(() => {
    expect(alert).toHaveBeenCalledOnce();
  });
  expect(alert.mock.calls[0]![0]).toMatch(/1 item could not be read, and is not in it/);

  await services.storage.stories.delete("A");
  await userEvent.click(screen.getByRole("button", { name: "More for Landfall" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Export story" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/no longer in this browser/);
});
