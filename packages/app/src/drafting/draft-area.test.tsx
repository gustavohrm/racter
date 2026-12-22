import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it } from "vitest";

import { createScriptedProvider } from "../ai/scripted";
import type { ScriptedStreamReply } from "../ai/scripted";
import type { TextRequest } from "../ai/types";
import { ProviderError } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { TEST_MODEL } from "../simulation/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
import { DraftArea } from "./draft-area";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <DraftArea
      id="scene"
      label="Scenario"
      value={value}
      max={200}
      onChange={setValue}
      getBrief={() => ({ kind: "scenario", facts: [{ label: "Name", text: "Keeper" }] })}
    />
  );
}

async function setup({
  replies = [] as ScriptedStreamReply[],
  initial = "",
  withKey = true,
  withModel = true,
  /** Lets the second chunk of a reply wait until the test says so, or until the request is stopped. */
  isHeld = false,
} = {}) {
  const requests: TextRequest[] = [];
  const scripted = createScriptedProvider({
    models: [TEST_MODEL],
    streamReplies: replies.map((reply) => (isHeld ? { ...reply, delayMs: 1 } : reply)),
    scheduler: {
      delay: async (_ms, signal) => {
        chunk += 1;
        if (chunk > 1) {
          await new Promise<void>((_, reject) => {
            signal?.addEventListener("abort", () => {
              reject(new ProviderError({ provider: "openrouter", kind: "aborted" }));
            });
          });
        }
      },
    },
  });
  let chunk = 0;
  const services = createTestServices({
    provider: {
      ...scripted,
      streamText(request) {
        requests.push(request);
        return scripted.streamText(request);
      },
    },
  });
  if (withKey) {
    // Obviously not a key any provider issued.
    await services.storage.keys.put({ provider: "openrouter", key: "fake-key-for-tests-0000", addedAt: TEST_NOW });
  }
  if (withModel) {
    await services.preferences.setNextModelId(TEST_MODEL.id);
  }
  renderScreen(<Harness initial={initial} />, { services });
  return { services, requests, field: screen.getByLabelText("Scenario") };
}

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

const dialog = () => screen.getByRole("dialog", { name: "Scenario" });
/** Every button of the dialog waits while a version is being written. */
const isDone = () =>
  waitFor(() => {
    expect(within(dialog()).getByRole("button", { name: "Another take" })).toBeEnabled();
  });

describe("drafting a field", () => {
  it("writes an empty field from what is known, and changes it only when the draft is used", async () => {
    const { field, requests } = await setup({ replies: [{ chunks: ["The lamp ", "is out."] }] });

    await press("Draft: Scenario");
    await isDone();

    expect(dialog()).toHaveTextContent("The lamp is out.");
    expect(field).toHaveValue("");
    await press("Use this");
    expect(field).toHaveValue("The lamp is out.");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(requests[0]!.messages[0]!.content).toContain("Keeper");
  });

  it("records what each version cost, also one the provider's filter left empty", async () => {
    const { services } = await setup({
      replies: [
        { chunks: ["First."], cost: 0.25 },
        { chunks: [], finishReason: "content-filter", cost: 0.5 },
      ],
    });
    await press("Draft: Scenario");
    await isDone();
    await press("Another take");
    await isDone();

    await waitFor(async () => {
      const use = { id: expect.any(String), modelId: TEST_MODEL.id, kind: "draft", at: TEST_NOW };
      expect(await services.storage.uses.list()).toEqual([
        { ...use, cost: 0.25 },
        { ...use, cost: 0.5 },
      ]);
    });
  });

  it("makes a new version for each change, from the one in view and the author's notes", async () => {
    const { requests } = await setup({
      initial: "storm, late",
      replies: [{ chunks: ["First."] }, { chunks: ["Second."] }, { chunks: ["Third."] }],
    });
    await press("Improve: Scenario");
    await isDone();
    await press("Another take");
    await isDone();
    await press("Previous version");
    expect(dialog()).toHaveTextContent("First.");

    await userEvent.type(screen.getByLabelText("Ask for a change"), "Name the ship{Enter}");
    await isDone();

    expect(dialog()).toHaveTextContent("Name the ship");
    expect(dialog()).toHaveTextContent("Third.");
    expect(dialog()).toHaveTextContent("4 of 4");
    expect(requests.map(({ messages }) => messages[0]!.content)).toEqual(
      requests.map(() => expect.stringContaining("storm, late")),
    );
    expect(requests[2]!.messages.map(({ content }) => content).slice(1)).toEqual([
      "First.",
      expect.stringContaining("Name the ship"),
    ]);
  });

  it("keeps what the author wrote as a version, which can be put back after a draft was used", async () => {
    const { field } = await setup({ initial: "storm", replies: [{ chunks: ["First."] }] });
    await press("Improve: Scenario");
    await isDone();
    await press("Use this");
    expect(field).toHaveValue("First.");

    await press("Back to draft: Scenario");
    await press("Previous version");
    expect(dialog()).toHaveTextContent("What you wrote");
    await press("Use this");

    expect(field).toHaveValue("storm");
  });

  it("keeps every version when it is closed, and forgets them when they are discarded", async () => {
    const { field, requests } = await setup({ replies: [{ chunks: ["First."] }, { chunks: ["Second."] }] });
    await press("Draft: Scenario");
    await isDone();

    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await press("Back to draft: Scenario");
    expect(dialog()).toHaveTextContent("First.");
    expect(requests).toHaveLength(1);

    await press("Discard");
    expect(field).toHaveValue("");
    await press("Draft: Scenario");
    await isDone();
    expect(dialog()).toHaveTextContent("Second.");
    expect(dialog()).not.toHaveTextContent("of 2");
  });

  it("starts over from a text the author changed since", async () => {
    const { field, requests } = await setup({ replies: [{ chunks: ["First."] }, { chunks: ["Second."] }] });
    await press("Draft: Scenario");
    await isDone();
    await press("Use this");
    await userEvent.type(field, " More.");

    await press("Improve: Scenario");
    await isDone();

    expect(requests[1]!.messages).toHaveLength(1);
    expect(requests[1]!.messages[0]!.content).toContain("First. More.");
  });

  it("keeps what had come when stopped", async () => {
    const { field } = await setup({
      initial: "storm",
      isHeld: true,
      replies: [{ chunks: ["The lamp", " never comes"] }],
    });
    await press("Improve: Scenario");
    await within(dialog()).findByText("The lamp");

    await press("Stop writing");
    await isDone();

    expect(field).toHaveValue("storm");
    await press("Use this");
    expect(field).toHaveValue("The lamp");
  });

  it("closes on a press outside it, but not on a selection that ends there", async () => {
    await setup({ replies: [{ chunks: ["First."] }] });
    await press("Draft: Scenario");
    await isDone();

    fireEvent.pointerDown(screen.getByText("First."));
    fireEvent.click(dialog());
    expect(dialog()).toBeVisible();

    fireEvent.pointerDown(dialog());
    fireEvent.click(dialog());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("a draft that cannot be written", () => {
  it("says so, leaves the field alone, and tries again", async () => {
    const { field } = await setup({
      initial: "storm",
      replies: [
        { chunks: ["The lamp", " is"], failure: { kind: "unavailable", at: 1 } },
        { chunks: ["The lamp is out."] },
      ],
    });

    await press("Improve: Scenario");

    expect(await screen.findByRole("alert")).toHaveTextContent(/nothing you had was lost/);
    expect(field).toHaveValue("storm");
    await press("Try again");
    await isDone();
    expect(dialog()).toHaveTextContent("The lamp is out.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("names the provider's filter when it let nothing through", async () => {
    await setup({ initial: "storm", replies: [{ chunks: [], finishReason: "content-filter" }] });

    await press("Improve: Scenario");

    expect(await screen.findByRole("alert")).toHaveTextContent(/provider's content filter/);
  });

  it("points to Settings without a key, and asks the provider for nothing", async () => {
    const { requests } = await setup({ withKey: false });

    await press("Draft: Scenario");

    expect(await screen.findByRole("link", { name: "Open Settings in a new tab" })).toBeVisible();
    expect(requests).toEqual([]);
  });

  it("asks for a model without one, and drafts as soon as it is chosen", async () => {
    const { services } = await setup({ withModel: false, replies: [{ chunks: ["The lamp is out."] }] });
    await press("Draft: Scenario");

    await userEvent.click(await screen.findByRole("button", { name: "Choose a model" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Test model[^:]*$/ }));

    await isDone();
    expect(dialog()).toHaveTextContent("The lamp is out.");
    expect(await services.preferences.getNextModelId()).toBe(TEST_MODEL.id);
  });
});
