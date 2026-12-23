import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ModelInfo } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { character, modelUse, story } from "../storage/fixtures";
import type { ModelUse } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { DEEPSEEK, LANTERN, LEDGER, MUSE } from "./fixtures";
import { ModelPage } from "./model-page";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

async function setup({
  id = LANTERN.id,
  models = [DEEPSEEK, MUSE, LANTERN, LEDGER] as ModelInfo[],
  uses = [] as ModelUse[],
} = {}) {
  const services = createTestServices({ provider: createScriptedProvider({ models }) });
  await services.storage.characters.put(character({ id: "c1", name: "Keeper" }));
  await services.storage.stories.put(story({ id: "s1", cast: [{ characterId: "c1" }], title: "The Night Heron" }));
  await services.storage.stories.put(story({ id: "s2", cast: [{ characterId: "c1" }], title: "" }));
  await Promise.all(uses.map((use) => services.storage.uses.put(use)));
  renderScreen(
    <Routes>
      <Route path="/models" element={<p>the list</p>} />
      <Route path="/models/*" element={<ModelPage />} />
    </Routes>,
    { route: `/models/${id}`, services },
  );
  return services;
}

const DAY = 86_400_000;

function use(id: string, overrides: Partial<ModelUse> = {}): ModelUse {
  return modelUse({
    id,
    modelId: LANTERN.id,
    storyId: "s1",
    at: TEST_NOW,
    cost: 0.1,
    refusal: undefined,
    ...overrides,
  });
}

describe("what a model did for the player", () => {
  it("counts its replies, what they cost, and how often it refused", async () => {
    await setup({
      uses: [
        use("1", { at: TEST_NOW - 3 * DAY }),
        use("2", { storyId: "s2" }),
        use("3", { refusal: "player" }),
        use("4"),
        use("5", { kind: "memory" }),
        use("6", { modelId: MUSE.id, refusal: "player" }),
      ],
    });

    const you = await screen.findByRole("region", { name: "With you" });

    expect(you).toHaveTextContent("4replies, in 2 stories");
    expect(you).toHaveTextContent(/\$0\.50spent since November 1\d/);
    expect(you).toHaveTextContent("1refused, about 1 in 4");
  });

  it("lists the refusals, newest first, with the story each happened in and who said so", async () => {
    await setup({
      uses: [
        use("1", { at: TEST_NOW - 2 * DAY, refusal: "provider" }),
        use("2", { at: TEST_NOW - DAY, refusal: "player", storyId: "s2" }),
        use("3", { at: TEST_NOW, refusal: "provider", storyId: "deleted" }),
      ],
    });

    const items = within(await screen.findByRole("region", { name: "With you" })).getAllByRole("listitem");

    expect(items[0]).toHaveTextContent(/A deleted story.*The provider stopped the reply/);
    expect(within(items[0]!).queryByRole("link")).not.toBeInTheDocument();
    expect(items[1]).toHaveTextContent(/Keeper.*You marked the reply as a refusal/);
    expect(within(items[2]!).getByRole("link", { name: "The Night Heron" })).toHaveAttribute("href", "/stories/s1");
  });

  it("shows the last five refusals until the rest are asked for", async () => {
    await setup({ uses: Array.from({ length: 7 }, (_, index) => use(`${index}`, { refusal: "player" })) });
    const you = await screen.findByRole("region", { name: "With you" });
    expect(within(you).getAllByRole("listitem")).toHaveLength(5);

    await userEvent.click(within(you).getByRole("button", { name: "Show 2 more" }));

    expect(within(you).getAllByRole("listitem")).toHaveLength(7);
  });

  it("does not call a cost nobody reported nothing", async () => {
    await setup({ uses: [use("1", { cost: undefined })] });

    const you = await screen.findByRole("region", { name: "With you" });

    expect(you).toHaveTextContent("OpenRouter has not said");
    expect(you).not.toHaveTextContent("$0.00");
  });

  it("says that nothing is counted yet", async () => {
    await setup();

    expect(await screen.findByText(/You have not played with this model/)).toBeVisible();
  });
});

describe("what we measured", () => {
  it("has the score, what it forgot, and the other tested models", async () => {
    await setup({ id: DEEPSEEK.id });

    const tests = await screen.findByRole("region", { name: "In our tests" });

    expect(tests).toHaveTextContent("December 22, 2026, on this exact version");
    expect(within(tests).getByRole("heading", { name: "Remembered 28 of 34 small things" })).toBeVisible();
    expect(tests.querySelectorAll(".record-marks .is-missed")).toHaveLength(6);
    expect(tests).toHaveTextContent("What time does it say again?");
    expect(tests).toHaveTextContent("430replies for about $1");
    expect(within(tests).getByRole("link", { name: "Muse Ember 1.1" })).toHaveAttribute("href", `/models/${MUSE.id}`);
  });

  it("says when it was measured on an earlier version", async () => {
    await setup({ id: DEEPSEEK.id, models: [{ ...DEEPSEEK, version: "deepseek/deepseek-v4.1-flash-29990101" }] });

    const tests = await screen.findByRole("region", { name: "In our tests" });

    expect(tests).toHaveTextContent("December 22, 2026, on an earlier version");
    expect(tests).toHaveTextContent("OpenRouter now runs a newer version");
  });

  it("says that a model was not tested instead of guessing", async () => {
    await setup();

    expect(await screen.findByText(/We have not tested this model/)).toBeVisible();
    expect(screen.queryByText(/Remembered/)).not.toBeInTheDocument();
  });
});

describe("what the provider says", () => {
  it("has the filter, the price, the context and the exact version", async () => {
    await setup();

    const provider = await screen.findByRole("region", { name: "From OpenRouter" });

    expect(provider).toHaveTextContent("Content filterOpenRouter adds none");
    expect(provider).toHaveTextContent("$0.15 to read, $0.60 to write");
    expect(provider).toHaveTextContent("128K tokens");
    expect(provider).toHaveTextContent("acme/l-9");
    expect(provider).toHaveTextContent("Listed forRoleplay");
  });

  it("does not say what a model is listed for when it is in no such list", async () => {
    await setup({ models: [{ ...LANTERN, isForRoleplay: undefined }] });

    expect(await screen.findByRole("region", { name: "From OpenRouter" })).not.toHaveTextContent("Listed for");
  });

  it("does not call a model unfiltered when the provider does not say", async () => {
    await setup({ models: [{ ...LANTERN, isModerated: undefined }] });

    expect(await screen.findByText("OpenRouter does not say")).toBeVisible();
  });
});

describe("the page", () => {
  it("starts a story with the model, and marks it as a favorite", async () => {
    const services = await setup();
    expect(await screen.findByRole("link", { name: "New story with it" })).toHaveAttribute(
      "href",
      "/stories/new?model=acme%2Flantern-1.5",
    );

    await userEvent.click(screen.getByRole("button", { name: "Lantern 1.5: favorite", pressed: false }));

    expect(screen.getByRole("button", { name: "Lantern 1.5: favorite", pressed: true })).toBeVisible();
    expect(await services.preferences.getFavoriteModelIds()).toEqual([LANTERN.id]);
  });

  it("goes to the whole list for somebody who did not come from it", async () => {
    await setup();

    await userEvent.click(await screen.findByRole("link", { name: "Models" }));

    expect(await screen.findByText("the list")).toBeVisible();
  });

  it("keeps the record of a model the provider no longer lists, and starts no story with it", async () => {
    await setup({ models: [LEDGER], uses: [use("1")] });

    expect(await screen.findByText(/OpenRouter does not list this model now/)).toBeVisible();
    expect(screen.getByRole("region", { name: "With you" })).toHaveTextContent("1reply, in 1 story");
    expect(screen.queryByRole("link", { name: "New story with it" })).not.toBeInTheDocument();
  });

  it("says so when no model has the address", async () => {
    await setup({ id: "nobody/nothing" });

    expect(await screen.findByRole("heading", { name: "No model has this address" })).toBeVisible();
    expect(screen.getByRole("link", { name: "See all models" })).toHaveAttribute("href", "/models");
  });
});
