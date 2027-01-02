import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { appraisal, createStepProvider, STORY_ID, turn } from "../simulation/fixtures";
import { character, message, persona, story } from "../storage/fixtures";
import { firstBranch, USER, type Message } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

/* Writing a reply again, and moving between what came of it, as docs/specs/branches.md#versions-of-a-reply says. */

const dialogs = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: dialogs }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  dialogs.confirm.mockReset();
  dialogs.confirm.mockResolvedValue(true);
});

const seeded = (position: number, author: string, text: string, others: string[] = []): Message =>
  message({
    id: `a-${position}`,
    author,
    text,
    heardBy: ["C", ...others].filter((id) => id !== author),
    createdAt: position,
    thoughts: undefined,
  });

const QUESTION = seeded(2, USER, "Who sails it?");
const FIRST = seeded(3, "C", "A fishing boat.");

/** A story with a reply to write again, and, with `isCast`, somebody who answered it. */
async function setup({
  messages = [QUESTION, FIRST],
  isCast = false,
}: { messages?: Message[]; isCast?: boolean } = {}) {
  const provider = createStepProvider();
  const services = createTestServices({ provider });
  await services.storage.characters.put(character());
  await services.storage.personas.put(persona());
  const cast = [{ characterId: "C", isActive: true }];
  if (isCast) {
    await services.storage.characters.put(character({ id: "M", name: "Mara" }));
    cast.push({ characterId: "M", isActive: true });
  }
  await services.storage.stories.put(story({ cast }));
  for (const item of messages) {
    // Saved in order, as a story is written.
    // oxlint-disable-next-line no-await-in-loop
    await services.storage.messages.put(item);
  }
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { services, route: `/stories/${STORY_ID}` },
  );
  await screen.findByRole("log", { name: "The story so far" });
  return { provider, services };
}

const log = () => screen.getByRole("log", { name: "The story so far" });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => userEvent.click(await button(name));

/** Writes the latest reply again, and waits for the arrows that come with a second version. */
async function writeAgain({ provider }: Awaited<ReturnType<typeof setup>>, text: string) {
  provider.stream({ chunks: [text] });
  await press("Another version");
  await within(log()).findByText(text);
  await waitFor(async () => expect(await button("Previous version")).toBeEnabled());
}

describe("another version of a reply", () => {
  it("is kept beside the one there was, with arrows between them", async () => {
    const opened = await setup();
    expect(screen.queryByRole("button", { name: "Previous version" })).not.toBeInTheDocument();

    await writeAgain(opened, "A coast guard cutter.");

    expect(dialogs.confirm).not.toHaveBeenCalled();
    expect(within(log()).queryByText("A fishing boat.")).not.toBeInTheDocument();
    expect(log()).toHaveTextContent("2 of 2");
    const previous = await button("Previous version");
    await userEvent.click(previous);
    expect(await within(log()).findByText("A fishing boat.")).toBeVisible();
    expect(log()).toHaveTextContent("1 of 2");
    expect(within(log()).queryByText("A coast guard cutter.")).not.toBeInTheDocument();
    // The arrow stays where it is, so the next press is another step and not a search for it.
    expect(previous).toHaveFocus();
    expect(previous).toHaveAttribute("aria-disabled", "true");
    await press("Next version");
    await within(log()).findByText("A coast guard cutter.");
    expect(await button("Next version")).toHaveAttribute("aria-disabled", "true");
  });

  it("takes the one there was off the page while it is written", async () => {
    const { provider } = await setup();
    const { reached, release } = provider.hold("appraisal");

    await press("Another version");
    await reached;

    expect(within(log()).queryByText("A fishing boat.")).not.toBeInTheDocument();
    expect(within(log()).getByText("Who sails it?")).toBeVisible();
    release();
    await button("Previous version");
  });

  it("is not offered on an opening nobody generated", async () => {
    await setup({ messages: [seeded(1, "C", "See that sail?")] });

    expect(await within(log()).findByText("See that sail?")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Another version" })).not.toBeInTheDocument();
  });

  it("says what it changed in how its speaker feels, once that is known", async () => {
    const opened = await setup();
    opened.provider.answer("appraisal", appraisal({ relationshipChange: { trust: -1, affection: 0, tension: 1 } }));

    await writeAgain(opened, "None of your business.");

    expect(
      await within(log()).findByText(/Keeper trusts you a little less and is a little tenser with you/),
    ).toBeVisible();
    await press("Previous version");
    await within(log()).findByText("A fishing boat.");
    expect(within(log()).queryByText(/trusts you/)).not.toBeInTheDocument();
  });

  it("does not say of one version what another changed, while that is still read", async () => {
    const opened = await setup();
    const change = { trust: -1, affection: 0, tension: 0 };
    const read = vi.spyOn(opened.services.engine, "readFeelingsChange").mockResolvedValue(change);
    await writeAgain(opened, "None of your business.");
    await within(log()).findByText(/trusts you a little less/);
    read.mockReturnValue(new Promise(() => {}));

    await press("Previous version");

    await within(log()).findByText("A fishing boat.");
    expect(within(log()).queryByText(/trusts you/)).not.toBeInTheDocument();
  });

  it("is offered on each reply since the player's last message, and takes the later ones with it", async () => {
    const messages = [
      seeded(1, "C", "See that sail?", ["M"]),
      seeded(2, USER, "Who sails it?", ["M"]),
      seeded(3, "C", "A fishing boat.", ["M"]),
      seeded(4, "M", "It is no fishing boat."),
    ];
    const { provider } = await setup({ messages, isCast: true });
    await screen.findByText("It is no fishing boat.");
    const offers = screen.getAllByRole("button", { name: "Another version" });
    expect(offers).toHaveLength(2);
    // Only the last keeps its buttons in view.
    expect(offers.map((offer) => offer.closest(".message")!.hasAttribute("data-latest"))).toEqual([false, true]);
    provider.stream({ chunks: ["A cutter."] });
    provider.answer("turn", turn());

    await userEvent.click(offers[0]!);

    expect(await within(log()).findByText("A cutter.")).toBeVisible();
    expect(within(log()).queryByText("It is no fishing boat.")).not.toBeInTheDocument();
    await waitFor(async () => expect(await button("Previous version")).toBeEnabled());
    await press("Previous version");
    expect(await within(log()).findByText("It is no fishing boat.")).toBeVisible();
  });
});

describe("the list of versions", () => {
  it("shows each in full, puts one on show, and deletes one that is not", async () => {
    const opened = await setup();
    await writeAgain(opened, "A coast guard cutter.");

    await press("See all 2 versions");
    const list = await screen.findByRole("dialog", { name: "Versions of this reply" });
    expect(within(list).getByText("A fishing boat.")).toBeVisible();
    expect(within(list).getByText("A coast guard cutter.")).toBeVisible();
    expect(within(list).queryByRole("button", { name: "Delete version 2" })).not.toBeInTheDocument();

    await userEvent.click(within(list).getByRole("button", { name: "Show version 1" }));
    expect(await within(log()).findByText("A fishing boat.")).toBeVisible();

    await press("See all 2 versions");
    await press("Delete version 2");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(dialogs.confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Previous version" })).not.toBeInTheDocument();
    const kept = await opened.services.storage.messages.listAll(STORY_ID);
    expect(kept.map(({ text }) => text)).toEqual(["Who sails it?", "A fishing boat."]);
    // Nor does it come back by itself once there is a second version again.
    await writeAgain(opened, "A tug.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says why a version another branch shows stays", async () => {
    const opened = await setup();
    await writeAgain(opened, "A coast guard cutter.");
    vi.spyOn(opened.services.engine, "deleteVersion").mockResolvedValue(false);

    await press("See all 2 versions");
    await press("Delete version 1");

    expect(await screen.findByText("Another branch shows this version, so it stays.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays on a reply the player has answered, where the arrows are gone", async () => {
    const opened = await setup();
    await writeAgain(opened, "A coast guard cutter.");
    opened.provider.stream({ chunks: ["Up the coast."] });

    await userEvent.type(await screen.findByLabelText("Your message"), "Where from?{Enter}");
    await within(log()).findByText("Up the coast.");

    // The one reply since has a single version, and no list.
    expect(screen.queryByRole("button", { name: /1 versions/ })).not.toBeInTheDocument();
    await press("2 versions");
    expect(screen.queryByRole("button", { name: "Previous version" })).not.toBeInTheDocument();
    const list = await screen.findByRole("dialog", { name: "Versions of this reply" });
    expect(within(list).queryByRole("button", { name: /Show version/ })).not.toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Delete version 1" })).toBeVisible();
  });
});

describe("deleting a reply with versions", () => {
  it("says its other versions go too", async () => {
    const opened = await setup();
    await writeAgain(opened, "A coast guard cutter.");

    await press("Delete the message from Keeper");

    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/other versions/);
    await waitFor(async () => {
      expect((await opened.services.storage.messages.list(firstBranch(STORY_ID))).map(({ text }) => text)).toEqual([
        "Who sails it?",
      ]);
    });
    expect(await opened.services.storage.messages.listAll(STORY_ID)).toHaveLength(1);
  });
});
