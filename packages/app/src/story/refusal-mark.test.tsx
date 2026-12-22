import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, STORY_ID, TEST_MODEL } from "../simulation/fixtures";
import { character, message, modelUse, persona, story } from "../storage/fixtures";
import type { Message, ModelUse } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

vi.mock("@codenhub/toaster/dialog", () => ({ dialog: { confirm: vi.fn(async () => true), alert: vi.fn() } }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

/** A story with two replies of one model: the first with a plain record, the last with whatever `last` says. */
async function setup(last: { use?: Partial<ModelUse>; message?: Partial<Message> } = {}) {
  const provider = createStepProvider();
  const services = createTestServices({ provider });
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona());
  await services.storage.stories.put(story());
  const plain = { modelId: TEST_MODEL.id, storyId: STORY_ID, refusal: undefined };
  await services.storage.uses.put(modelUse({ ...plain, id: "u0" }));
  await services.storage.uses.put(modelUse({ ...plain, id: "u1", ...last.use }));
  const reply = { author: "character", thoughts: undefined } as const;
  await services.storage.messages.put(message({ ...reply, id: "a-0", text: "Go on.", createdAt: 1, useId: "u0" }));
  await services.storage.messages.put(
    message({ ...reply, id: "a-1", text: "I can't continue.", createdAt: 2, useId: "u1", ...last.message }),
  );
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  await screen.findByText("I can't continue.");
  return { services, provider };
}

const MARK = "Mark as a refusal";

/** The marks on offer, once the record is read. The last is on the last reply. */
async function marks(count: number): Promise<HTMLElement[]> {
  await waitFor(() => {
    expect(screen.getAllByRole("button", { name: MARK })).toHaveLength(count);
  });
  return screen.getAllByRole("button", { name: MARK });
}

it("marks a reply as a refusal, says how often the model refuses, and takes it back", async () => {
  const { services } = await setup();

  await userEvent.click((await marks(2))[1]!);

  expect(await screen.findByText("Marked as a refusal: 1 of 2 from this model.")).toBeVisible();
  expect(screen.getByRole("button", { name: MARK, pressed: true })).toBeVisible();
  expect(await services.storage.uses.get("u1")).toMatchObject({ refusal: "player" });

  await userEvent.click(screen.getByRole("button", { name: "Undo" }));

  await waitFor(() => {
    expect(screen.queryByText(/Marked as a refusal/)).not.toBeInTheDocument();
  });
  expect(await services.storage.uses.get("u1")).not.toHaveProperty("refusal");
});

it("leads from a refusal to another model", async () => {
  await setup({ use: { refusal: "player" } });

  await userEvent.click(await screen.findByRole("button", { name: "Try another model" }));

  expect(await screen.findByRole("dialog", { name: "Choose a model" })).toBeVisible();
});

it("can mark a reply that just arrived", async () => {
  const { provider } = await setup();
  provider.stream({ chunks: ["As I said, no."] });

  await userEvent.type(screen.getByRole("textbox", { name: "Your message" }), "Why not?{Enter}");
  await screen.findByText("As I said, no.");
  await userEvent.click((await marks(3))[2]!);

  expect(await screen.findByText("Marked as a refusal: 1 of 3 from this model.")).toBeVisible();
});

it.each<[string, Parameters<typeof setup>[0]]>([
  ["written before the record began", { message: { useId: undefined } }],
  ["whose record is gone", { message: { useId: "gone" } }],
  ["the provider's filter ended", { use: { refusal: "provider" } }],
])("offers no mark on a reply %s", async (_, options) => {
  await setup(options);

  const [only] = await marks(1);

  expect(screen.getByText("Go on.").closest("article, li")).toContainElement(only!);
});

it("says so when the mark could not be saved", async () => {
  const { services } = await setup();
  vi.spyOn(services.storage.uses, "put").mockRejectedValue(new Error("full"));

  await userEvent.click((await marks(2))[1]!);

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText(/Marked as a refusal/)).not.toBeInTheDocument();
});
