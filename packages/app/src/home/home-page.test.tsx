import { screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { i18n } from "../i18n";
import { character, story } from "../storage/fixtures";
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
      story({ id: "old", characterId: "c1", title: "Old tale", updatedAt: TEST_NOW - 48 * HOUR }),
    );
    await services.storage.stories.put(
      story({ id: "new", characterId: "c2", title: "", updatedAt: TEST_NOW - 2 * HOUR }),
    );
    await services.storage.stories.put(
      story({ id: "mid", characterId: "c1", title: "Middle tale", updatedAt: TEST_NOW - 24 * HOUR }),
    );
    renderScreen(<HomePage />, { services });

    const list = await screen.findByRole("list", { name: "Your stories" });
    const rows = within(list).getAllByRole("link");
    expect(rows.map((row) => row.getAttribute("href"))).toEqual(["/stories/new", "/stories/mid", "/stories/old"]);
    expect(within(rows[0]!).getByText("Baker")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Played 2 hours ago")).toBeInTheDocument();
    expect(within(rows[2]!).getByText("Played 2 days ago")).toBeInTheDocument();
  });

  it("points to creating a character when there are no stories", async () => {
    renderScreen(<HomePage />);

    expect(await screen.findByText(/No stories yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a character" })).toHaveAttribute("href", "/characters/new");
  });
});
