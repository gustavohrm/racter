import { screen, waitFor } from "@testing-library/react";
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

describe("drafting a field", () => {
  it("writes an empty field from what is known, and leaves it to the author on Keep", async () => {
    const { field, requests } = await setup({ replies: [{ chunks: ["The lamp ", "is out."] }] });

    await press("Draft: Scenario");

    await userEvent.click(await screen.findByRole("button", { name: "Keep" }));
    expect(field).toHaveValue("The lamp is out.");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Improve: Scenario" })).toBeVisible();
    expect(requests[0]!.messages[0]!.content).toContain("Keeper");
  });

  it("writes a new take from the author's notes, and undo goes back to them past every take", async () => {
    const { field, requests } = await setup({
      initial: "storm, late",
      replies: [{ chunks: ["First."] }, { chunks: ["Second."] }, { chunks: ["Third."] }],
    });
    await press("Improve: Scenario");
    await userEvent.click(await screen.findByRole("button", { name: "Another take: Scenario" }));
    await waitFor(() => {
      expect(field).toHaveValue("Second.");
    });
    await userEvent.type(await screen.findByLabelText("What should change?"), "Name the ship{Enter}");
    await waitFor(() => {
      expect(field).toHaveValue("Third.");
    });

    expect(requests.map(({ messages }) => messages[0]!.content)).toEqual(
      requests.map(() => expect.stringContaining("storm, late")),
    );
    expect(requests[2]!.messages.map(({ content }) => content).slice(1)).toEqual([
      "Second.",
      expect.stringContaining("Name the ship"),
    ]);
    await press("Undo");
    expect(field).toHaveValue("storm, late");
  });

  it("takes a draft changed by hand as the author's own", async () => {
    const { field } = await setup({ replies: [{ chunks: ["First."] }] });
    await press("Draft: Scenario");
    await screen.findByRole("button", { name: "Undo" });

    await userEvent.type(field, " More.");

    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Improve: Scenario" })).toBeVisible();
  });

  it("keeps what had come when stopped, with the notes one press away", async () => {
    const { field } = await setup({
      initial: "storm",
      isHeld: true,
      replies: [{ chunks: ["The lamp", " never comes"] }],
    });
    await press("Improve: Scenario");
    await waitFor(() => {
      expect(field).toHaveValue("The lamp");
    });
    expect(field).toHaveAttribute("aria-busy", "true");

    await press("Stop drafting: Scenario");

    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(field).toHaveValue("storm");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("a draft that cannot be written", () => {
  it("puts back what the author had when the provider fails", async () => {
    const { field } = await setup({
      initial: "storm",
      replies: [{ chunks: ["The lamp", " is"], failure: { kind: "unavailable", at: 1 } }],
    });

    await press("Improve: Scenario");

    expect(await screen.findByRole("alert")).toHaveTextContent(/what you had is back/);
    expect(field).toHaveValue("storm");
  });

  it("names the provider's filter when it let nothing through", async () => {
    const { field } = await setup({ initial: "storm", replies: [{ chunks: [], finishReason: "content-filter" }] });

    await press("Improve: Scenario");

    expect(await screen.findByRole("alert")).toHaveTextContent(/provider's content filter/);
    expect(field).toHaveValue("storm");
  });

  it("points to Settings without a key, and asks the provider for nothing", async () => {
    const { requests } = await setup({ withKey: false });

    await press("Draft: Scenario");

    expect(await screen.findByRole("link", { name: "Open Settings in a new tab" })).toBeVisible();
    expect(requests).toEqual([]);
  });

  it("asks for a model without one, and drafts as soon as it is chosen", async () => {
    const { field, services } = await setup({ withModel: false, replies: [{ chunks: ["The lamp is out."] }] });
    await press("Draft: Scenario");

    await userEvent.click(await screen.findByRole("button", { name: "Choose a model" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Test model[^:]*$/ }));

    await waitFor(() => {
      expect(field).toHaveValue("The lamp is out.");
    });
    expect(await services.preferences.getNextModelId()).toBe(TEST_MODEL.id);
  });
});
