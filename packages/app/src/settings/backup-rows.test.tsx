import { StoreError } from "@codenhub/store";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import { exportEverything } from "../backup";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, message, persona, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { SettingsPage } from "./settings-page";

const saveFile = vi.hoisted(() => vi.fn<(file: Blob, name: string) => void>());
vi.mock("../ui/save-file", () => ({ saveFile }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  saveFile.mockReset();
});

async function servicesWithStory() {
  const services = createTestServices();
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona({ isDefault: true }));
  await services.storage.stories.put(story());
  await services.storage.messages.put(message());
  return services;
}

async function choose(content: Blob) {
  await userEvent.upload(screen.getByLabelText("Import a file"), new File([content], "backup.json"));
}

it("exports everything to a file named for the day, after saying it is not encrypted and has no key", async () => {
  const services = await servicesWithStory();
  renderScreen(<SettingsPage />, { services });

  expect(screen.getByText(/Your key is left out. The file is not encrypted/)).toBeInTheDocument();
  await userEvent.click(await screen.findByRole("button", { name: "Export" }));

  expect(await screen.findByText("The file is ready, and your browser is saving it.")).toBeInTheDocument();
  const [file, name] = saveFile.mock.calls[0]!;
  expect(name).toMatch(/^racter-everything-2023-11-1\d\.json$/);
  expect(await file.text()).toBe(await (await exportEverything(services)).file.text());
  expect(await services.preferences.getLastBackupAt()).toBe(services.now());
});

it("keeps how often to remind, weekly until chosen", async () => {
  const { services } = renderScreen(<SettingsPage />);
  const choice = screen.getByRole("combobox", { name: "Backup reminder" });
  await waitFor(() => {
    expect(choice).toBeEnabled();
  });
  expect(choice).toHaveDisplayValue("Every week");

  await userEvent.selectOptions(choice, "Every month");

  await waitFor(() => {
    expect(choice).toHaveDisplayValue("Every month");
  });
  expect(await services.preferences.getBackupReminder()).toBe("monthly");
});

it("says why a choice of reminder was not kept, and shows the one that still holds", async () => {
  const services = createTestServices();
  vi.spyOn(services.preferences, "setBackupReminder").mockRejectedValue(new StoreError("store.write_failed"));
  renderScreen(<SettingsPage />, { services });
  const choice = screen.getByRole("combobox", { name: "Backup reminder" });
  await waitFor(() => {
    expect(choice).toBeEnabled();
  });

  await userEvent.selectOptions(choice, "Never");

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(choice).toHaveDisplayValue("Every week");
});

it("says how many records an export left out", async () => {
  const services = await servicesWithStory();
  vi.spyOn(services.storage.characters, "listUnreadable").mockResolvedValue(["X", "Y"]);
  renderScreen(<SettingsPage />, { services });

  await userEvent.click(await screen.findByRole("button", { name: "Export" }));

  expect(await screen.findByText(/2 items could not be read, and are not in it/)).toBeInTheDocument();
});

it("imports a file, says what came in, and shows the default persona it brought", async () => {
  const { file } = await exportEverything(await servicesWithStory());
  const { services } = renderScreen(<SettingsPage />);
  await screen.findByText("Nobody yet");

  await choose(file);

  expect(await screen.findByText("Imported 1 story, 1 character, and 1 persona.")).toBeInTheDocument();
  expect(await screen.findByText("Sailor")).toBeInTheDocument();
  await expect(services.storage.stories.list()).resolves.toEqual([story()]);
});

it("says when everything was there already, and when something came in as a copy", async () => {
  const services = await servicesWithStory();
  const { file } = await exportEverything(services);
  renderScreen(<SettingsPage />, { services });

  await choose(file);
  expect(await screen.findByText(/Nothing to add/)).toBeInTheDocument();

  await services.storage.messages.put(message({ id: "03" }));
  await choose(file);
  expect(await screen.findByText(/^Imported 1 story\. 1 of them differs/)).toBeInTheDocument();
});

it("refuses a file that is not Racter's, and says nothing was changed", async () => {
  renderScreen(<SettingsPage />);

  await choose(new Blob(["PRIVATE TEXT"]));

  expect(await screen.findByRole("alert")).toHaveTextContent(/Racter cannot use this file.*Nothing was changed/);
  expect(document.body.textContent).not.toContain("PRIVATE");
});

it("says that what came in stays when the browser stops writing", async () => {
  const { file } = await exportEverything(await servicesWithStory());
  const services = createTestServices();
  vi.spyOn(services.storage.stories, "put").mockRejectedValue(new Error("PRIVATE TEXT"));
  renderScreen(<SettingsPage />, { services });

  await choose(file);

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/stopped before the end.*importing the file again brings in the rest/);
  expect(alert).not.toHaveTextContent("PRIVATE");
});

it("does one thing at a time", async () => {
  const services = await servicesWithStory();
  let finish = () => {};
  vi.spyOn(services.storage.stories, "listUnreadable").mockReturnValue(
    new Promise((resolve) => {
      finish = () => {
        resolve([]);
      };
    }),
  );
  renderScreen(<SettingsPage />, { services });

  await userEvent.click(await screen.findByRole("button", { name: "Export" }));

  expect(screen.getByRole("button", { name: "Exporting" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  finish();
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();
  });
});
