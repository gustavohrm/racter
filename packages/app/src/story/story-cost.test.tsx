import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, reflection, STORY_ID } from "../simulation/fixtures";
import { character, message, modelUse, persona, story } from "../storage/fixtures";
import type { Message, ModelUse } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

const charge = (overrides: Partial<ModelUse>): ModelUse =>
  modelUse({ storyId: STORY_ID, refusal: undefined, ...overrides });
const reply = (overrides: Partial<Message>): Message => message({ author: "C", thoughts: undefined, ...overrides });

async function setup({ uses = [] as ModelUse[], messages = [] as Message[] } = {}) {
  const provider = createStepProvider();
  const services = createTestServices({ provider });
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona());
  await services.storage.stories.put(story());
  for (const item of messages) {
    // oxlint-disable-next-line no-await-in-loop -- saved in order, as a story is written.
    await services.storage.messages.put(item);
  }
  await Promise.all(uses.map((item) => services.storage.uses.put(item)));
  return { services, provider };
}

async function open({ services }: Awaited<ReturnType<typeof setup>>) {
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  await userEvent.click(screen.getByRole("tab", { name: "Story" }));
  return within(await screen.findByRole("region", { name: "What it has cost" }));
}

describe("what a story has cost", () => {
  it("shows the total, what a reply costs lately, and what is not in it", async () => {
    const cost = await open(
      await setup({
        messages: [reply({ id: "a-1", useId: "a-1" })],
        uses: [
          charge({ id: "a-1", at: 1, cost: 0.004 }),
          charge({ id: "m", at: 2, kind: "memory", cost: 0.002 }),
          charge({ id: "u", at: 0, kind: "unanswered", cost: 1.5 }),
        ],
      }),
    );

    expect(await cost.findByText("$1.51 so far")).toBeVisible();
    expect(cost.getByText("About $0.006 a reply lately, memory included")).toBeVisible();
    expect(cost.getByText(/Drafts belong to no story/)).toBeVisible();
    expect(cost.queryByText(/not counted in full/)).not.toBeInTheDocument();
  });

  it("says how many replies have no full price", async () => {
    const cost = await open(
      await setup({
        messages: [reply({ id: "a-1", useId: "a-1" }), reply({ id: "a-2", useId: "a-2", isStopped: true })],
        uses: [charge({ id: "a-2", at: 1, cost: 0.25 })],
      }),
    );

    expect(await cost.findByText(/^2 replies are not counted in full/)).toBeVisible();
  });

  it("says that nothing is known, rather than that it was free, when no price was reported", async () => {
    const cost = await open(await setup({ messages: [reply({ id: "a-1", useId: "a-1" })] }));

    expect(await cost.findByText("Not known")).toBeVisible();
    expect(cost.getByText(/^1 reply is not counted in full/)).toBeVisible();
  });

  it("says that a story with no replies has cost nothing yet", async () => {
    const cost = await open(await setup());

    expect(await cost.findByText("Nothing yet")).toBeVisible();
  });

  it("counts a reply as it is written, and its memory once that is saved", async () => {
    const opened = await setup();
    opened.provider.stream({ chunks: ["Aye."], cost: 0.25 });
    opened.provider.answer("reflection", { value: reflection(), cost: 0.5 });
    const memory = opened.provider.hold("reflection");
    const cost = await open(opened);

    await userEvent.type(screen.getByRole("textbox", { name: /message/i }), "Hello.");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await cost.findByText("$0.25 so far")).toBeVisible();
    memory.release();
    expect(await cost.findByText("$0.75 so far")).toBeVisible();
  });

  it("says so when the record cannot be read", async () => {
    const opened = await setup();
    vi.spyOn(opened.services.storage.uses, "list").mockRejectedValue(new Error("gone"));
    const cost = await open(opened);

    expect(await cost.findByRole("alert")).toBeVisible();
    expect(cost.queryByText("Nothing yet")).not.toBeInTheDocument();
  });
});
