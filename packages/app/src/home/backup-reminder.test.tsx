import { StoreError } from "@codenhub/store";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import { exportEverything } from "../backup";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { HomePage } from "./home-page";

const DAY = 24 * 60 * 60_000;
const NEVER = /You have no backup/;
const SINCE = /Your last backup was/;

const saveFile = vi.hoisted(() => vi.fn<(file: Blob, name: string) => void>());
vi.mock("../ui/save-file", () => ({ saveFile }));
const confirmChange = vi.hoisted(() => vi.fn<(options: { message: string }) => Promise<boolean>>());
vi.mock("../ui/dialogs", async (load) => ({ ...(await load<object>()), confirmChange }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  saveFile.mockReset();
  confirmChange.mockReset().mockResolvedValue(true);
});

/** Somebody who began a story a month ago and played it an hour ago. */
async function servicesWithStory() {
  const services = createTestServices();
  await services.storage.characters.put(character());
  await services.storage.stories.put(story({ createdAt: TEST_NOW - 30 * DAY, updatedAt: TEST_NOW - DAY / 24 }));
  return services;
}

async function openHome(services: Awaited<ReturnType<typeof servicesWithStory>>) {
  const view = renderScreen(<HomePage />, { services });
  await screen.findByRole("list", { name: "Your stories" });
  return view;
}

it("says there is no backup, and makes one of everything after saying what is in the file", async () => {
  const services = await servicesWithStory();
  const view = await openHome(services);
  expect(screen.getByText(NEVER)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Download backup" }));

  expect(await screen.findByText("The file is ready, and your browser is saving it.")).toBeInTheDocument();
  expect(confirmChange.mock.calls[0]![0].message).toMatch(/Your key is left out\. The file is not encrypted/);
  const [file, name] = saveFile.mock.calls[0]!;
  expect(name).toMatch(/^racter-everything-/);
  expect(await file.text()).toBe(await (await exportEverything(services)).file.text());
  expect(screen.queryByRole("button", { name: "Later" })).not.toBeInTheDocument();

  view.unmount();
  await openHome(services);
  expect(screen.queryByRole("button", { name: "Download backup" })).not.toBeInTheDocument();
});

it("says how long ago the last backup was", async () => {
  const services = await servicesWithStory();
  await services.preferences.setLastBackupAt(TEST_NOW - 12 * DAY);
  await openHome(services);

  expect(screen.getByText(/Your last backup was 12 days ago/)).toBeInTheDocument();
});

it("is not there while the last backup is recent", async () => {
  const services = await servicesWithStory();
  await services.preferences.setLastBackupAt(TEST_NOW - 2 * DAY);
  await openHome(services);

  expect(screen.queryByText(SINCE)).not.toBeInTheDocument();
});

it("is not there when Settings turned it off", async () => {
  const services = await servicesWithStory();
  await services.preferences.setBackupReminder("off");
  await openHome(services);

  expect(screen.queryByText(NEVER)).not.toBeInTheDocument();
});

it("goes away for a week after Later", async () => {
  const services = await servicesWithStory();
  const view = await openHome(services);

  await userEvent.click(screen.getByRole("button", { name: "Later" }));

  await waitFor(() => {
    expect(screen.queryByText(NEVER)).not.toBeInTheDocument();
  });
  expect(await services.preferences.getLastBackupAt()).toBeUndefined();

  view.unmount();
  const again = await openHome(services);
  expect(screen.queryByText(NEVER)).not.toBeInTheDocument();

  again.unmount();
  await openHome({ ...services, now: () => TEST_NOW + 8 * DAY });
  expect(screen.getByText(NEVER)).toBeInTheDocument();
});

it("stays when the player backs out, with no file made and no backup noted", async () => {
  confirmChange.mockResolvedValue(false);
  const services = await servicesWithStory();
  await openHome(services);

  await userEvent.click(screen.getByRole("button", { name: "Download backup" }));

  expect(saveFile).not.toHaveBeenCalled();
  expect(await services.preferences.getLastBackupAt()).toBeUndefined();
  expect(screen.getByRole("button", { name: "Download backup" })).toBeEnabled();
});

it("stays when no file could be made, says why, and notes no backup", async () => {
  const services = await servicesWithStory();
  await openHome(services);
  vi.spyOn(services.storage.personas, "list").mockRejectedValue(new Error("PRIVATE TEXT"));

  await userEvent.click(screen.getByRole("button", { name: "Download backup" }));

  expect(await screen.findByRole("alert")).not.toHaveTextContent("PRIVATE");
  expect(screen.getByRole("button", { name: "Download backup" })).toBeEnabled();
  expect(saveFile).not.toHaveBeenCalled();
  expect(await services.preferences.getLastBackupAt()).toBeUndefined();
});

it("says the file is saved when only the note of it could not be kept", async () => {
  const services = await servicesWithStory();
  vi.spyOn(services.preferences, "setLastBackupAt").mockRejectedValue(new StoreError("store.write_failed"));
  await openHome(services);

  await userEvent.click(screen.getByRole("button", { name: "Download backup" }));

  expect(await screen.findByText(/^The file is ready.*could not note the backup/)).toBeInTheDocument();
});

it("says why Later did not work, and stays", async () => {
  const services = await servicesWithStory();
  vi.spyOn(services.preferences, "setBackupPostponedAt").mockRejectedValue(new StoreError("store.write_failed"));
  await openHome(services);

  await userEvent.click(screen.getByRole("button", { name: "Later" }));

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Later" })).toBeEnabled();
});

it("counts what is played while the file is made as played since", async () => {
  const services = await servicesWithStory();
  let clock = TEST_NOW;
  await openHome({ ...services, now: () => clock });
  const { list } = services.storage.personas;
  vi.spyOn(services.storage.personas, "list").mockImplementation(() => {
    clock = TEST_NOW + DAY;
    return list();
  });

  await userEvent.click(screen.getByRole("button", { name: "Download backup" }));
  await screen.findByText(/^The file is ready/);

  expect(await services.preferences.getLastBackupAt()).toBe(TEST_NOW);
});
