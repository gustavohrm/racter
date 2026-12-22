import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ModelInfo } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { modelUse } from "../storage/fixtures";
import type { ModelUse } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { DEEPSEEK, GLM, LANTERN, LEDGER, MUSE } from "./fixtures";
import { ModelPage } from "./model-page";
import { ModelsPage } from "./models-page";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{pathname + search}</p>;
}

async function setup({
  models = [LEDGER, GLM, LANTERN, MUSE, DEEPSEEK] as ModelInfo[],
  uses = [] as ModelUse[],
  favorites = [] as string[],
  route = "/models",
  listModels = undefined as undefined | (() => Promise<ModelInfo[]>),
} = {}) {
  const provider = createScriptedProvider({ models });
  const services = createTestServices({ provider: listModels ? { ...provider, listModels } : provider });
  await services.preferences.setFavoriteModelIds(favorites);
  await Promise.all(uses.map((use) => services.storage.uses.put(use)));
  renderScreen(
    <>
      <Address />
      <Routes>
        <Route path="/models" element={<ModelsPage />} />
        <Route path="/models/*" element={<ModelPage />} />
      </Routes>
    </>,
    { route, services },
  );
  return services;
}

/** The names of the models in a group, in order, or nothing without the group. */
function listed(group: string): (string | null)[] {
  const region = screen.queryByRole("region", { name: group });
  return region ? [...region.querySelectorAll("li a")].map((link) => link.textContent) : [];
}

function row(name: string): HTMLElement {
  return screen.getByRole("link", { name }).closest("li")!;
}

const REST = "Everything else";

describe("the list", () => {
  it("has the models to start with first, in our order, then the others we tested, then the rest", async () => {
    await setup();
    await screen.findByRole("region", { name: "Start with one of these" });

    expect(listed("Start with one of these")).toEqual(["DeepSeek V4.1 Flash 1214", "Muse Ember 1.1"]);
    expect(listed("Also tested")).toEqual(["GLM 5.3 Flash"]);
    expect(listed(REST)).toEqual(["Ledger", "Lantern 1.5"]);
  });

  it("says what each model remembered, or that we have not tested it", async () => {
    await setup();
    await screen.findByRole("region", { name: REST });

    expect(row("Muse Ember 1.1")).toHaveTextContent("Remembered 31 of 34");
    expect(row("Ledger")).toHaveTextContent("Not tested");
    expect(row("Ledger")).not.toHaveTextContent("Remembered");
  });

  it("says which models OpenRouter lists for roleplay, tested or not", async () => {
    await setup({ models: [{ ...DEEPSEEK, isForRoleplay: true }, MUSE, LANTERN, LEDGER] });
    await screen.findByRole("region", { name: REST });

    expect(row("DeepSeek V4.1 Flash 1214")).toHaveTextContent("Roleplay");
    expect(row("Lantern 1.5")).toHaveTextContent("Roleplay");
    expect(within(row("Muse Ember 1.1")).queryByText("Roleplay")).not.toBeInTheDocument();
    expect(within(row("Ledger")).queryByText("Roleplay")).not.toBeInTheDocument();
  });

  it("says how many replies a dollar buys of a tested model, and only the price level of another", async () => {
    await setup();
    await screen.findByRole("region", { name: REST });

    expect(row("Muse Ember 1.1")).toHaveTextContent("About 460 replies for $1");
    expect(row("Ledger")).not.toHaveTextContent("replies for $1");
    expect(within(row("Ledger")).getAllByText(/^Price \d of 4$/)).not.toHaveLength(0);
  });

  it("says when our test was of an earlier version than the one listed", async () => {
    await setup({ models: [DEEPSEEK, { ...MUSE, version: "meta/muse-ember-1.1-29990101" }] });
    await screen.findByRole("region", { name: "Start with one of these" });

    expect(row("Muse Ember 1.1")).toHaveTextContent("Earlier version");
    expect(row("DeepSeek V4.1 Flash 1214")).not.toHaveTextContent("Earlier version");
  });

  it("says nothing of the player's own record until there is one", async () => {
    await setup();
    await screen.findByRole("region", { name: REST });

    expect(screen.queryByText("Not played")).not.toBeInTheDocument();
  });

  it("has what each model did for the player", async () => {
    await setup({
      uses: [modelUse({ id: "1", modelId: MUSE.id }), modelUse({ id: "2", modelId: MUSE.id, refusal: undefined })],
    });
    await screen.findByRole("region", { name: REST });

    expect(row("Muse Ember 1.1")).toHaveTextContent("You: 2 replies, 1 refused");
    expect(row("Ledger")).toHaveTextContent("Not played");
  });

  it("offers to load the models again when they could not be loaded", async () => {
    let isOffline = true;
    await setup({
      listModels: async () => {
        if (isOffline) {
          throw new Error("offline");
        }
        return [LEDGER];
      },
    });
    const again = await screen.findByRole("button", { name: "Try again" });
    isOffline = false;

    await userEvent.click(again);

    expect(await screen.findByRole("link", { name: "Ledger" })).toBeVisible();
  });
});

describe("finding a model", () => {
  it("searches every group, and says when nothing has that name", async () => {
    await setup();
    const box = await screen.findByRole("searchbox", { name: "Search all models" });

    await userEvent.type(box, "l");
    await userEvent.type(box, "antern");
    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });
    expect(listed(REST)).toEqual(["Lantern 1.5"]);

    await userEvent.type(box, "zzz");
    expect(await screen.findByText("No model has that name.")).toBeVisible();
  });

  it("narrows the untested models by every filter that is on, and leaves the tested ones", async () => {
    await setup({ favorites: [LEDGER.id] });
    await userEvent.click(await screen.findByRole("button", { name: /^Not filtered/, pressed: false }));
    expect(listed(REST)).toEqual(["Lantern 1.5"]);
    expect(listed("Start with one of these")).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: /^Favorites/ }));

    expect(screen.getByText("No model fits all of these.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Not filtered", pressed: true }));
    expect(listed(REST)).toEqual(["Ledger"]);
  });

  it("keeps a model whose star is taken off until the filter is", async () => {
    const services = await setup({ favorites: [LEDGER.id], route: "/models?only=favorites" });

    await userEvent.click(await screen.findByRole("button", { name: "Ledger: favorite", pressed: true }));

    expect(listed(REST)).toEqual(["Ledger"]);
    expect(await services.preferences.getFavoriteModelIds()).toEqual([]);
  });

  it("does not count a model whose filtering is unknown as not filtered", async () => {
    await setup({ models: [{ ...LEDGER, isModerated: undefined }, LANTERN], route: "/models?only=open" });

    await screen.findByRole("link", { name: "Lantern 1.5" });

    expect(listed(REST)).toEqual(["Lantern 1.5"]);
  });

  it("finds the search and the filters as they were on the way back from a model", async () => {
    await setup();
    await userEvent.click(await screen.findByRole("button", { name: /^Roleplay/ }));
    await userEvent.type(screen.getByRole("searchbox"), "acme");
    await userEvent.click(await screen.findByRole("link", { name: "Lantern 1.5" }));
    await screen.findByRole("heading", { name: "Lantern 1.5" });

    await userEvent.click(screen.getByRole("link", { name: "Models" }));

    expect(await screen.findByRole("searchbox")).toHaveValue("acme");
    expect(screen.getByRole("button", { name: "Roleplay", pressed: true })).toBeVisible();
    expect(screen.getByTestId("address")).toHaveTextContent("/models?only=roleplay&q=acme");
  });
});
