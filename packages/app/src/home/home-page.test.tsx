import { screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { i18n } from "../i18n";
import { branch, character, message, story } from "../storage/fixtures";
import { FIRST_BRANCH_ID } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { HomePage } from "./home-page";

const HOUR = 60 * 60_000;

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

describe("the home screen", () => {
  it("lists stories most recently played first, each under its title or the character's name", async () => {
    const services = createTestServices();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.characters.put(character({ id: "c2", name: "Baker" }));
    await services.storage.stories.put(
      story({ id: "old", cast: [{ characterId: "c1" }], title: "Old tale", updatedAt: TEST_NOW - 48 * HOUR }),
    );
    await services.storage.stories.put(
      story({ id: "new", cast: [{ characterId: "c2" }], title: "", updatedAt: TEST_NOW - 2 * HOUR }),
    );
    await services.storage.stories.put(
      story({ id: "mid", cast: [{ characterId: "c1" }], title: "Middle tale", updatedAt: TEST_NOW - 24 * HOUR }),
    );
    renderScreen(<HomePage />, { services });

    const list = await screen.findByRole("list", { name: "Your stories" });
    const rows = within(list).getAllByRole("link");
    expect(rows.map((row) => row.getAttribute("href"))).toEqual(["/stories/new", "/stories/mid", "/stories/old"]);
    expect(within(rows[0]!).getByText("Baker")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Played 2 hours ago")).toBeInTheDocument();
    expect(within(rows[2]!).getByText("Played 2 days ago")).toBeInTheDocument();
  });

  it("quotes where the story played last stopped, without the marks around an action", async () => {
    const services = createTestServices();
    await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
    await services.storage.stories.put(story({ id: "s1", cast: [{ characterId: "c1" }] }));
    await services.storage.messages.put(message({ storyId: "s1", text: "*She lifts the lamp.* Watch your step." }));
    renderScreen(<HomePage />, { services });

    expect(await screen.findByText("She lifts the lamp. Watch your step.")).toBeInTheDocument();
  });

  it("quotes the branch played last", async () => {
    const services = createTestServices();
    const { storage } = services;
    await storage.characters.put(character());
    await storage.stories.put(story({ lastBranchId: "03" }));
    await storage.messages.put(message({ id: "01", text: "Shared." }));
    await storage.messages.put(message({ id: "02", parentId: "01", text: "One way." }));
    await storage.messages.put(message({ id: "04", parentId: "01", branchId: "03", text: "The other way." }));
    await storage.branches.put(branch({ id: FIRST_BRANCH_ID, latestId: "02" }));
    await storage.branches.put(branch({ latestId: "04", splitId: "01" }));
    renderScreen(<HomePage />, { services });

    expect(await screen.findByText("The other way.")).toBeInTheDocument();
  });

  it("marks what a new player has done, and makes the next step the one that stands out", async () => {
    const services = createTestServices();
    await services.storage.keys.put({ provider: "openrouter", key: "fake-key-for-tests-0000", addedAt: TEST_NOW });
    renderScreen(<HomePage />, { services });

    const steps = within(await screen.findByRole("list", { name: "Before your first story" })).getAllByRole("listitem");
    expect(within(steps[0]!).getByRole("heading")).toHaveTextContent("Connect OpenRouter Done");
    expect(within(steps[0]!).queryByRole("link")).not.toBeInTheDocument();
    expect(steps.map((step) => step.hasAttribute("data-next"))).toEqual([false, true, false]);
  });

  it("points to creating a character when there are no stories", async () => {
    renderScreen(<HomePage />);

    expect(await screen.findByText(/No stories yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a character" })).toHaveAttribute("href", "/characters/new");
  });
});
