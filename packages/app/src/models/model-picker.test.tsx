import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { ModelInfo } from "../ai/types";
import { i18n } from "../i18n";
import { ModelPicker } from "./model-picker";
import { searchModels, indexModels } from "./search-models";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

function model(id: string, overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    id,
    name: id.split("/")[1] ?? id,
    contextLength: 128_000,
    pricing: { input: 3, output: 15 },
    supports: { tools: true, structuredOutputs: true, jsonMode: true },
    ...overrides,
  };
}

const MODELS = [
  model("acme/sonnet", { name: "Acme Sonnet" }),
  model("acme/haiku", { name: "Acme Haiku", pricing: { input: 0.25, output: 1.25 } }),
  model("other/free-chat", { name: "Free Chat", pricing: { input: 0, output: 0 } }),
  model("other/router", {
    name: "Router",
    contextLength: 2_000_000,
    pricing: { input: null, output: null },
    supports: { tools: false, structuredOutputs: false, jsonMode: false },
  }),
];

describe("the model picker's search", () => {
  it("lists every model while the search is empty", () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("status")).toHaveTextContent("4 models.");
  });

  it("narrows the list to the models whose name or id matches", async () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    await userEvent.type(screen.getByRole("searchbox", { name: "Search models" }), "acme");

    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "acme/sonnet",
      "acme/haiku",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("2 models.");
  });

  it("matches in any case, and on every word typed", async () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    await userEvent.type(screen.getByRole("searchbox", { name: "Search models" }), "OTHER chat");

    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["other/free-chat"]);
  });

  it("says so when nothing matches", async () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    await userEvent.type(screen.getByRole("searchbox", { name: "Search models" }), "zzz");

    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("No model matches.");
  });

  it("does not search by what a model supports", async () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    // The router supports nothing, and is listed like any other model.
    expect(screen.getByRole("radio", { name: /Router/ })).toBeInTheDocument();
  });

  it("shows the first hundred of a long list, and says how many there are", async () => {
    const many = Array.from({ length: 500 }, (_, index) => model(`lab/model-${index}`));
    render(<ModelPicker models={many} value={undefined} onChange={vi.fn()} />);

    expect(screen.getAllByRole("radio")).toHaveLength(100);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 100 of 500 models");

    await userEvent.type(screen.getByRole("searchbox", { name: "Search models" }), "model-49");

    expect(screen.getAllByRole("radio").length).toBeLessThan(100);
    expect(screen.getByRole("radio", { name: /lab\/model-49 / })).toBeInTheDocument();
  });

  it("does not submit a form around it when Enter is pressed in the search", async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />
      </form>,
    );

    await userEvent.type(screen.getByRole("searchbox", { name: "Search models" }), "acme{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("a model in the picker", () => {
  it("shows its name, id, context window, and price per million tokens", () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);
    const row = screen.getByRole("radio", { name: /Acme Haiku/ }).closest("label");

    expect(row).toHaveTextContent("Acme Haiku");
    expect(row).toHaveTextContent("acme/haiku");
    expect(row).toHaveTextContent("128K tokens of context");
    expect(row).toHaveTextContent("Input $0.25, output $1.25");
    expect(screen.getByRole("status")).toHaveTextContent("Prices are per million tokens.");
  });

  it("says free for a price of 0", () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: /Free Chat/ }).closest("label")).toHaveTextContent(
      "Input free, output free",
    );
  });

  it("says unknown for a price the provider does not list", () => {
    render(<ModelPicker models={MODELS} value={undefined} onChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: /Router/ }).closest("label")).toHaveTextContent(
      "Input unknown, output unknown",
    );
  });

  it("reports the id of the model that is chosen", async () => {
    const onChange = vi.fn();
    render(<ModelPicker models={MODELS} value={undefined} onChange={onChange} />);

    await userEvent.click(screen.getByRole("radio", { name: /Acme Sonnet/ }));

    expect(onChange).toHaveBeenCalledWith("acme/sonnet");
  });

  it("marks the chosen model, and names it under the list", () => {
    render(<ModelPicker models={MODELS} value="acme/haiku" onChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: /Acme Haiku/ })).toBeChecked();
    expect(screen.getByText(/Chosen model/).parentElement).toHaveTextContent("Acme Haiku (acme/haiku)");
  });

  it("keeps naming a chosen model that the provider no longer lists", () => {
    render(<ModelPicker models={MODELS} value="gone/model" onChange={vi.fn()} />);

    expect(screen.getByText(/Chosen model/).parentElement).toHaveTextContent("gone/model");
    expect(screen.getByText(/not in the provider's list/)).toBeInTheDocument();
  });

  it("moves between models with the arrow keys", async () => {
    const onChange = vi.fn();
    render(<ModelPicker models={MODELS} value="acme/sonnet" onChange={onChange} />);

    screen.getByRole("radio", { name: /Acme Sonnet/ }).focus();
    await userEvent.keyboard("{ArrowDown}");

    expect(onChange).toHaveBeenCalledWith("acme/haiku");
  });
});

describe("searching a model list", () => {
  it("returns every model for a blank query, in the provider's order", () => {
    expect(searchModels(indexModels(MODELS), "   ").map((found) => found.id)).toEqual(MODELS.map((m) => m.id));
  });
});
