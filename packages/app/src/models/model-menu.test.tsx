import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ModelInfo } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { modelUse } from "../storage/fixtures";
import type { ModelUse } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { ModelButton } from "./model-button";

const onChange = vi.fn();

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  onChange.mockReset();
});

function model(id: string, name: string, overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    id,
    name,
    contextLength: 128_000,
    pricing: { input: 0.15, output: 0.6 },
    supports: { tools: true, structuredOutputs: true, jsonMode: true },
    ...overrides,
  };
}

const EMBER = model("meta/ember", "Meta: Ember");
const LANTERN = model("acme/lantern", "Acme: Lantern", { isForRoleplay: true });
const TINDER = model("acme/tinder", "Acme: Tinder", { isForRoleplay: true, pricing: { input: 0.034, output: 0 } });
const LEDGER = model("other/ledger", "Ledger", { pricing: { input: null, output: null } });
const MODELS = [EMBER, LANTERN, TINDER, LEDGER];
/** Three of the models we tested, in another order than ours. */
const GLM = model("z-ai/glm-5.3-flash", "Z.AI: GLM 5.3 Flash", { isForRoleplay: true });
const MUSE = model("meta/muse-ember-1.1", "Meta: Muse Ember 1.1", { isModerated: true });
const DEEPSEEK = model("deepseek/deepseek-v4.1-flash-1214", "DeepSeek: DeepSeek V4.1 Flash 1214");

function Harness({ initial }: { initial: string | undefined }) {
  const [value, setValue] = useState(initial);
  return (
    <ModelButton
      look="field"
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}

async function open({
  value = EMBER.id as string | undefined,
  models = MODELS,
  favorites = [] as string[],
  uses = [] as ModelUse[],
  listModels = undefined as undefined | (() => Promise<ModelInfo[]>),
} = {}) {
  const provider = createScriptedProvider({ models });
  const services = createTestServices({ provider: listModels ? { ...provider, listModels } : provider });
  await services.preferences.setFavoriteModelIds(favorites);
  await Promise.all(uses.map((use) => services.storage.uses.put(use)));
  renderScreen(<Harness initial={value} />, { services });
  await userEvent.click(await screen.findByRole("button", { name: /^(Model:|Choose a model)/ }));
  return { services, menu: await screen.findByRole("dialog", { name: "Choose a model" }) };
}

/** The names of the listed models, in order. */
function listed(menu: HTMLElement): (string | null | undefined)[] {
  return [...menu.querySelectorAll("[data-pick]")].map((row) => row.querySelector(".model-name")?.textContent);
}

describe("what the menu opens on", () => {
  it("lists the models we tested while there are no favorites, in our order, under the model in use", async () => {
    const { menu } = await open({ models: [LANTERN, GLM, MUSE, DEEPSEEK, EMBER] });

    expect(await within(menu).findByRole("button", { name: "Tested", pressed: true })).toBeVisible();
    expect(within(menu).getByRole("region", { name: "In use" })).toHaveTextContent("Ember");
    const start = within(menu).getByRole("region", { name: "Start with one of these" });
    expect(listed(start)).toEqual(["DeepSeek V4.1 Flash 1214", "Muse Ember 1.1"]);
    expect(listed(within(menu).getByRole("region", { name: "Also tested" }))).toEqual(["GLM 5.3 Flash"]);
    expect(listed(menu)).toHaveLength(4);
  });

  it("lists the models OpenRouter has for roleplay on request, under the model in use", async () => {
    const { menu } = await open();

    await userEvent.click(await within(menu).findByRole("button", { name: /^Roleplay/, pressed: false }));

    expect(within(menu).getByRole("region", { name: "In use" })).toHaveTextContent("Ember");
    expect(listed(menu)).toEqual(["Ember", "Lantern", "Tinder"]);
  });

  it("lists only the favorites once there are some, until the filter is taken off", async () => {
    const { menu } = await open({ value: LEDGER.id, favorites: [LEDGER.id, TINDER.id] });
    const filter = await within(menu).findByRole("button", { name: "Favorites", pressed: true });
    expect(listed(menu)).toEqual(["Tinder", "Ledger"]);

    await userEvent.click(filter);

    expect(listed(menu)).toEqual(["Ember", "Lantern", "Tinder", "Ledger"]);
  });

  it("shows every model when none of them is tested and there are no favorites", async () => {
    const { menu } = await open({ models: [EMBER, LEDGER] });

    await within(menu).findByRole("button", { name: /Favorites/ });
    expect(within(menu).queryByRole("button", { name: /Tested|Roleplay/ })).not.toBeInTheDocument();
    expect(listed(menu)).toEqual(["Ember", "Ledger"]);
  });

  it("shows all from the foot of a filtered list", async () => {
    const { menu } = await open({ models: [EMBER, LANTERN, DEEPSEEK] });

    await userEvent.click(await within(menu).findByRole("button", { name: "Show all 3 models" }));

    expect(listed(menu)).toEqual(["Ember", "Lantern", "DeepSeek V4.1 Flash 1214"]);
  });
});

describe("finding a model", () => {
  it("searches every model by name, id or maker, with those outside the filter listed after", async () => {
    const { menu } = await open({ favorites: [TINDER.id] });
    await within(menu).findByRole("button", { name: "Favorites", pressed: true });

    await userEvent.type(within(menu).getByRole("searchbox", { name: "Search all models" }), "ACME");

    expect(listed(menu)).toEqual(["Tinder", "Lantern"]);
    expect(within(menu).getByRole("region", { name: "Not in your favorites" })).toHaveTextContent("Lantern");
    expect(within(menu).getByText("2 models.")).toBeInTheDocument();
  });

  it("lists the untested matches after the tested ones", async () => {
    const { menu } = await open({ models: [EMBER, MUSE, DEEPSEEK] });
    await within(menu).findByRole("button", { name: "Tested", pressed: true });

    await userEvent.type(within(menu).getByRole("searchbox"), "ember");

    expect(listed(menu)).toEqual(["Muse Ember 1.1", "Ember"]);
    expect(listed(within(menu).getByRole("region", { name: "Not tested" }))).toEqual(["Ember"]);
  });

  it("says so when nothing has that name", async () => {
    const { menu } = await open();

    await userEvent.type(within(menu).getByRole("searchbox"), "zzz");

    expect(await within(menu).findByText("No model has that name.")).toBeVisible();
  });

  it("goes to the first match on Enter, and chooses only on a second one", async () => {
    const { menu } = await open();
    await within(menu).findByRole("button", { name: /^Lantern[^:]*$/ });

    await userEvent.type(within(menu).getByRole("searchbox"), "tinder{Enter}");
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith(TINDER.id);
  });

  it("draws at most a hundred rows, and says how many more there are", async () => {
    const many = Array.from({ length: 130 }, (_, index) => model(`acme/m-${index}`, `Acme: M ${index}`));
    const { menu } = await open({ value: undefined, models: many });

    expect(await within(menu).findByText("30 more models. Type to find them.")).toBeVisible();
    expect(listed(menu)).toHaveLength(100);
  });
});

describe("a row", () => {
  it("says who made the model, that it is for roleplay, and what it costs", async () => {
    const { menu } = await open({ favorites: [LANTERN.id, TINDER.id, LEDGER.id] });

    const lantern = await within(menu).findByRole("button", { name: /^Lantern[^:]*$/ });
    expect(lantern).toHaveAccessibleName(
      /Acme\s*Roleplay\s*Price 1 of 4\s*\$0\.15 to read and \$0\.60 to write, per million tokens/,
    );
    expect(within(menu).getByRole("button", { name: /^Tinder[^:]*$/ })).toHaveAccessibleName(
      /Price 1 of 4\s*\$0\.034 to read and free to write/,
    );
    expect(within(menu).getByRole("button", { name: /^Ledger[^:]*$/ })).toHaveAccessibleName(
      /varies\s*The price varies\./,
    );
  });

  it("says what a tested model remembered, and which models are filtered", async () => {
    const { menu } = await open({ models: [MUSE, DEEPSEEK, LANTERN], favorites: [MUSE.id, DEEPSEEK.id, LANTERN.id] });

    expect(await within(menu).findByRole("button", { name: /^Muse Ember 1\.1[^:]*$/ })).toHaveAccessibleName(
      /Remembered 31 of 34\s*Filtered/,
    );
    const deepseek = within(menu).getByRole("button", { name: /^DeepSeek V4\.1[^:]*$/ });
    expect(deepseek).toHaveAccessibleName(/Remembered 28 of 34/);
    expect(deepseek).not.toHaveAccessibleName(/Filtered/);
    expect(within(menu).getByRole("button", { name: /^Lantern[^:]*$/ })).not.toHaveAccessibleName(/Remembered/);
  });

  it("says at the foot what the model did for the player", async () => {
    const { menu } = await open({
      uses: [modelUse({ id: "1", modelId: EMBER.id }), modelUse({ id: "2", modelId: EMBER.id, refusal: undefined })],
    });
    const row = await within(menu).findByRole("button", { name: /^Tinder[^:]*$/ });
    const foot = menu.querySelector(".model-menu-foot");
    await waitFor(() => {
      expect(foot).toHaveTextContent("You: 2 replies, 1 refused");
    });

    await userEvent.hover(row);

    expect(foot).toHaveTextContent("Not played yet");
  });

  it("leads to the comparison of all models in a new tab, which leaves the story alone", async () => {
    const { menu } = await open();

    const link = await within(menu).findByRole("link", { name: "Compare models, in a new tab" });

    expect(link).toHaveAttribute("href", "/models");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("has its exact price at the foot of the menu while it is pointed at, and the model in use's otherwise", async () => {
    const { menu } = await open();
    const row = await within(menu).findByRole("button", { name: /^Tinder[^:]*$/ });
    const foot = menu.querySelector(".model-menu-foot");
    expect(foot).toHaveTextContent("Ember128K context");

    await userEvent.hover(row);
    expect(foot).toHaveTextContent("Tinder128K context");
    expect(foot).toHaveTextContent("$0.034 to read");

    await userEvent.unhover(row);
    expect(foot).toHaveTextContent("Ember128K context");
  });

  it("keeps a starred model as a favorite, without moving the list under the pointer", async () => {
    const { services, menu } = await open();
    await userEvent.click(await within(menu).findByRole("button", { name: /^Roleplay/ }));
    const star = await within(menu).findByRole("button", { name: "Tinder: favorite", pressed: false });

    await userEvent.click(star);

    expect(star).toHaveAttribute("aria-pressed", "true");
    expect(listed(menu)).toEqual(["Ember", "Lantern", "Tinder"]);
    expect(onChange).not.toHaveBeenCalled();
    expect(await services.preferences.getFavoriteModelIds()).toEqual([TINDER.id]);
  });

  it("leaves an unstarred favorite where it is until the menu is opened again", async () => {
    const { services, menu } = await open({ favorites: [LANTERN.id, TINDER.id] });

    await userEvent.click(await within(menu).findByRole("button", { name: "Lantern: favorite" }));

    expect(listed(menu)).toEqual(["Ember", "Lantern", "Tinder"]);
    expect(await services.preferences.getFavoriteModelIds()).toEqual([TINDER.id]);
  });
});

it("offers to load the list again when it could not be loaded", async () => {
  let isOffline = true;
  const { menu } = await open({
    listModels: async () => {
      if (isOffline) {
        throw new Error("offline");
      }
      return MODELS;
    },
  });

  const again = await within(menu).findByRole("button", { name: "Try again" });
  isOffline = false;
  await userEvent.click(again);

  expect(await within(menu).findByRole("button", { name: /^Lantern[^:]*$/ })).toBeVisible();
});

it("keeps showing a chosen model the provider no longer lists", async () => {
  await open({ value: "gone/model" });

  expect(await screen.findByText("Not in the provider's list now")).toBeInTheDocument();
});
