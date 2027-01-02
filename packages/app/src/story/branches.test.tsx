import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, STORY_ID } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { FIRST_BRANCH_ID, firstBranch, USER, type CastMember, type Message } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

/* Starting a branch, moving between them, and the panel that lists them, as docs/specs/branches.md says. */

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

const seeded = (position: number, author: string, text: string, extra: Partial<Message> = {}): Message =>
  message({
    id: `a-${position}`,
    author,
    text,
    heardBy: author === USER ? ["C"] : [],
    createdAt: position,
    thoughts: undefined,
    ...extra,
  });

const SAID = [
  seeded(1, "C", "See that sail?"),
  seeded(2, USER, "Who sails it?"),
  seeded(3, "C", "A fishing boat."),
  seeded(4, USER, "Where from?"),
  seeded(5, "C", "Up the coast."),
];
const FIRST_PATH = `/stories/${STORY_ID}/branches/${FIRST_BRANCH_ID}`;
const SECOND = { storyId: STORY_ID, branchId: "a-8" };
const SECOND_PATH = `/stories/${STORY_ID}/branches/a-8`;

/** Where the screen is, and the browser's own Back. */
function Browser() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Address">{pathname}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

interface Options {
  messages?: Message[];
  cast?: CastMember[];
  /** Whether a second branch was made after "Who sails it?", and played last. */
  isBranched?: boolean;
  route?: string;
}

async function setup({
  messages = SAID,
  cast = [{ characterId: "C" }],
  isBranched = false,
  route = `/stories/${STORY_ID}`,
}: Options = {}) {
  const provider = createStepProvider();
  const services = createTestServices({ provider });
  const { storage } = services;
  await storage.characters.put(character());
  await storage.characters.put(character({ id: "M", name: "Mara" }));
  await storage.personas.put(persona());
  await storage.stories.put(story({ cast }));
  for (const item of messages) {
    // Saved in order, as a story is written.
    // oxlint-disable-next-line no-await-in-loop
    await storage.messages.put(item);
  }
  // Every reply but the opening is reflected on, so nothing is left to catch up with.
  const reflect = (id: string, mood = "Calm") =>
    storage.memory.add([
      version({
        id: `${id}s`,
        entryId: "emotions",
        afterMessageId: id,
        embedding: undefined,
        entry: { kind: "emotions", mood, relationships: [] },
      }),
    ]);
  await Promise.all(messages.filter(({ author, id }) => author !== USER && id !== "a-1").map(({ id }) => reflect(id)));
  if (isBranched) {
    const settings = (await storage.stories.get(STORY_ID))!;
    await storage.branches.split(firstBranch(STORY_ID), {
      id: SECOND.branchId,
      name: "",
      splitId: "a-2",
      settings,
      createdAt: 1,
    });
    await storage.messages.put(seeded(9, "C", "Smugglers, I think.", { branchId: SECOND.branchId, parentId: "a-2" }));
    await reflect("a-9", "Alarmed");
    await storage.branches.putStory(SECOND, { ...settings, updatedAt: settings.updatedAt + 1 });
  }
  renderScreen(
    <>
      <Browser />
      <Routes>
        <Route path="/stories/:storyId" element={<StoryPage />} />
        <Route path="/stories/:storyId/branches/:branchId" element={<StoryPage />} />
      </Routes>
    </>,
    { services, route },
  );
  return { provider, services };
}

const log = () => screen.findByRole("log", { name: "The story so far" });
/** Looked for afresh each time, since opening a branch puts another log in the place of this one. */
const findSaid = (text: string) =>
  waitFor(() => within(screen.getByRole("log", { name: "The story so far" })).getByText(text));
const address = () => screen.getByRole("status", { name: "Address" }).textContent;
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole("button", { name }));
const line = async (text: string) => {
  const said = await findSaid(text);
  return within(said.closest("li")!);
};
const onLine = async (text: string, name: string | RegExp) =>
  userEvent.click((await line(text)).getByRole("button", { name }));
const textsOf = async ({ storage }: ReturnType<typeof createTestServices>, branchId: string = FIRST_BRANCH_ID) =>
  (await storage.messages.list({ storyId: STORY_ID, branchId })).map(({ text }) => text);
/** What the last dialog said. */
const asked = () => String(dialogs.confirm.mock.lastCall![0]);
const ALL = SAID.map(({ text }) => text);

async function openPanel() {
  await press(/^Branches\. This one is/);
  return within(await screen.findByRole("complementary", { name: "Branches" }));
}

async function choose(label: string, item: string) {
  await press(`More for ${label}`);
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

describe("a story with one branch", () => {
  it("says nothing of branches but how to start one", async () => {
    await setup();
    await log();

    expect(screen.queryByRole("button", { name: /^Branches/ })).not.toBeInTheDocument();
    expect((await line("Up the coast.")).getByRole("button", { name: "Branch from here" })).toBeVisible();
  });
});

describe("where a branch is", () => {
  it("has an address of its own, which the story's leads to when it was played last", async () => {
    await setup({ isBranched: true });

    await findSaid("Smugglers, I think.");
    expect(address()).toBe(SECOND_PATH);
  });

  it("is opened by that address whichever was played last", async () => {
    await setup({ isBranched: true, route: FIRST_PATH });

    await findSaid("Up the coast.");
    expect(address()).toBe(FIRST_PATH);
  });

  it("says so when the branch is gone, and leads to the story", async () => {
    await setup({ isBranched: true, route: `/stories/${STORY_ID}/branches/a-7` });

    expect(await screen.findByRole("heading", { name: "This branch is not here" })).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Open the story" }));
    await findSaid("Smugglers, I think.");
  });
});

describe("branching from a message", () => {
  it("opens a branch that ends there, without a request, and leaves the one there was as it is", async () => {
    const { provider, services } = await setup();

    await onLine("A fishing boat.", "Branch from here");

    await waitFor(async () => expect(within(await log()).queryByText("Up the coast.")).not.toBeInTheDocument());
    expect(within(await log()).getByText("A fishing boat.")).toBeVisible();
    expect(screen.getByText(/^This is a new branch\. What you were playing is kept/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Branches. This one is Unnamed branch" })).toBeVisible();
    expect(provider.names()).toEqual([]);
    expect(await textsOf(services)).toEqual(ALL);
  });

  it("is left with Back, which returns to the one it was made from", async () => {
    await setup();
    await onLine("A fishing boat.", "Branch from here");
    await screen.findByText(/^This is a new branch/);

    await press("Browser back");

    await findSaid("Up the coast.");
    expect(address()).toBe(FIRST_PATH);
  });

  it("waits to be asked before it has the player's message answered", async () => {
    const { provider, services } = await setup();
    await onLine("Who sails it?", "Branch from here");
    await screen.findByText(/^This is a new branch, and nobody has answered your message in it\./);
    expect(provider.names()).toEqual([]);
    provider.stream({ chunks: ["Nobody, by the look of it."] });

    await press("Have it answered");

    await findSaid("Nobody, by the look of it.");
    expect(screen.queryByText(/^This is a new branch/)).not.toBeInTheDocument();
    expect(await textsOf(services)).toEqual(ALL);
  });

  it("goes on in the new one alone", async () => {
    const { provider, services } = await setup();
    await onLine("A fishing boat.", "Branch from here");
    await screen.findByText(/^This is a new branch/);
    provider.stream({ chunks: ["It is turning."] });

    await userEvent.type(screen.getByRole("textbox", { name: "Your message" }), "Is it?{Enter}");

    await findSaid("It is turning.");
    expect(await textsOf(services)).toEqual(ALL);
  });

  it("asks who was there when the story does not say, and does nothing when that is not answered", async () => {
    const { services } = await setup({ cast: [{ characterId: "C" }, { characterId: "M" }] });
    await onLine("See that sail?", "Branch from here");
    const dialog = within(await screen.findByRole("dialog", { name: "Who was there already?" }));
    await userEvent.click(dialog.getAllByRole("button", { name: "Cancel" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await services.storage.branches.list(STORY_ID)).toEqual([]);

    await onLine("See that sail?", "Branch from here");
    expect(await screen.findByRole("checkbox", { name: /Mara/ })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Keeper/ })).not.toBeInTheDocument();
    await press("Start the branch");

    await screen.findByText(/^This is a new branch/);
    const made = (await services.storage.branches.list(STORY_ID)).find(({ id }) => id !== FIRST_BRANCH_ID)!;
    expect(made.cast.map(({ characterId }) => characterId)).toEqual(["C"]);
  });
});

describe("another way of saying a message", () => {
  async function edit(text: string, to: string) {
    await onLine(text, /^Edit the message/);
    const field = await screen.findByRole("textbox", { name: /^Edit the message/ });
    await userEvent.clear(field);
    await userEvent.type(field, to);
  }

  it("can be tried in a new branch, which answers it once", async () => {
    const { provider, services } = await setup();
    provider.stream({ chunks: ["I would not."] });

    await edit("Who sails it?", "Shall I wave?");
    await press("Try it as a new branch");

    await findSaid("I would not.");
    expect(within(await log()).getByText("Shall I wave?")).toBeVisible();
    expect(within(await log()).queryByText("Who sails it?")).not.toBeInTheDocument();
    expect(provider.requests.filter(({ name }) => name === "speak")).toHaveLength(1);
    expect(dialogs.confirm).not.toHaveBeenCalled();
    expect(await textsOf(services)).toEqual(ALL);
  });

  it("is not tried while it says the same, or nothing", async () => {
    await setup();
    await onLine("Who sails it?", /^Edit the message/);
    const offer = await screen.findByRole("button", { name: "Try it as a new branch" });
    expect(offer).toBeDisabled();

    await userEvent.type(screen.getByRole("textbox", { name: /^Edit the message/ }), " And why?");
    expect(offer).toBeEnabled();
    await userEvent.clear(screen.getByRole("textbox", { name: /^Edit the message/ }));
    expect(offer).toBeDisabled();
  });

  it("has nobody answer when it is a character's", async () => {
    const { provider } = await setup();

    await edit("A fishing boat.", "A warship.");
    await press("Try it as a new branch");

    await findSaid("A warship.");
    await screen.findByRole("button", { name: /^Branches\. This one is A warship/ });
    // What the character now said has to be remembered, and that is all.
    await waitFor(() => expect(provider.names()).toEqual(["reflection"]));
    expect(screen.queryByText(/nothing to|try again/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("changing what several branches hold", () => {
  it("says how many of them it changes, and asks even where no reply follows in this one", async () => {
    dialogs.confirm.mockResolvedValue(false);
    await setup({ isBranched: true });
    await onLine("Who sails it?", /^Delete the message/);

    await waitFor(() => expect(dialogs.confirm).toHaveBeenCalledOnce());
    expect(asked()).toMatch(
      /^2 branches hold this message, and it goes from all of them\. What the others remember is built again when you next open them/,
    );

    await onLine("Who sails it?", /^Edit the message/);
    await userEvent.type(screen.getByRole("textbox", { name: /^Edit the message/ }), " And why?");
    await press("Save change");
    await waitFor(() => expect(dialogs.confirm).toHaveBeenCalledTimes(2));
    expect(asked()).toMatch(/^2 branches hold this message, and it changes in all of them\./);
  });

  it("says nothing of it for what only this one holds", async () => {
    dialogs.confirm.mockResolvedValue(false);
    await setup({ isBranched: true });
    await onLine("Smugglers, I think.", /^Delete the message/);

    await waitFor(() => expect(dialogs.confirm).toHaveBeenCalledOnce());
    expect(asked()).not.toMatch(/branches hold/);
  });
});

describe("the list of branches", () => {
  it("shows each under the one it split off from, and which is open", async () => {
    await setup({ isBranched: true });
    const panel = await openPanel();

    const open = panel.getByRole("link", { name: /^Smugglers, I think\./ });
    expect(open).toHaveAttribute("aria-current", "page");
    expect(open).toHaveTextContent("After “Who sails it?”");
    const first = panel.getByRole("link", { name: /^First branch/ });
    expect(first).not.toHaveAttribute("aria-current");
    expect(first.closest("li")).toContainElement(open);
  });

  it("opens another, and Back returns", async () => {
    await setup({ isBranched: true });
    const panel = await openPanel();

    await userEvent.click(panel.getByRole("link", { name: /^First branch/ }));
    await findSaid("Up the coast.");
    expect(address()).toBe(FIRST_PATH);

    await press("Browser back");
    await findSaid("Smugglers, I think.");
  });

  it("gives one a name, and takes it back when the name is emptied", async () => {
    await setup({ isBranched: true });
    await openPanel();

    await choose("Smugglers, I think.", "Rename");
    const field = await screen.findByRole("textbox", { name: "Name of the branch" });
    expect(field).toHaveFocus();
    expect(field).toHaveValue("Smugglers, I think.");
    await userEvent.clear(field);
    await userEvent.type(field, "The smugglers{Enter}");
    expect(await screen.findByRole("button", { name: "Branches. This one is The smugglers" })).toBeVisible();

    await choose("The smugglers", "Rename");
    await userEvent.clear(await screen.findByRole("textbox", { name: "Name of the branch" }));
    await press("Save name");
    expect(await screen.findByRole("button", { name: "Branches. This one is Smugglers, I think." })).toBeVisible();
  });

  it("does not turn the suggested name into a chosen one", async () => {
    const { services } = await setup({ isBranched: true });
    await openPanel();
    await choose("Smugglers, I think.", "Rename");

    await press("Save name");

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Name of the branch" })).not.toBeInTheDocument());
    expect((await services.storage.branches.list(STORY_ID)).find(({ id }) => id === SECOND.branchId)?.name).toBe("");
  });

  it("closes the name with Escape and keeps what it was", async () => {
    await setup({ isBranched: true });
    const panel = await openPanel();
    await choose("First branch", "Rename");

    await userEvent.type(await screen.findByRole("textbox", { name: "Name of the branch" }), "No{Escape}");

    expect(screen.queryByRole("textbox", { name: "Name of the branch" })).not.toBeInTheDocument();
    expect(panel.getByRole("link", { name: /^First branch/ })).toBeVisible();
  });

  it("deletes another, and a story left with one says nothing of branches again", async () => {
    const { services } = await setup({ isBranched: true });
    await openPanel();

    await choose("First branch", "Delete");

    await waitFor(() => expect(screen.queryByRole("button", { name: /^Branches/ })).not.toBeInTheDocument());
    expect(screen.queryByRole("complementary", { name: "Branches" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Your message" })).toHaveFocus());
    expect(asked()).toMatch(/^The branches under it stay\. 3 messages go with it/);
    expect(dialogs.confirm.mock.lastCall![1]).toMatchObject({ title: "Delete “First branch”?" });
    expect(await textsOf(services, SECOND.branchId)).toEqual([
      "See that sail?",
      "Who sails it?",
      "Smugglers, I think.",
    ]);
    expect(within(await log()).getByText("Smugglers, I think.")).toBeVisible();
  });

  it("opens the one that is left when the open one is deleted", async () => {
    const { services } = await setup({ isBranched: true });
    await openPanel();

    await choose("Smugglers, I think.", "Delete");

    await findSaid("Up the coast.");
    expect(await services.storage.branches.list(STORY_ID)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Branches/ })).not.toBeInTheDocument();
  });

  it("is opened from what a new branch says of the one there was", async () => {
    await setup();
    await onLine("A fishing boat.", "Branch from here");

    await press("See the branches");

    const panel = within(await screen.findByRole("complementary", { name: "Branches" }));
    expect(panel.getByRole("link", { name: /^First branch/ })).toBeVisible();
    expect(panel.getByRole("link", { name: /^Unnamed branch/ })).toHaveAttribute("aria-current", "page");
  });

  it("keeps one that was not meant to go", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = await setup({ isBranched: true });
    await openPanel();

    await choose("First branch", "Delete");

    await waitFor(() => expect(dialogs.confirm).toHaveBeenCalledOnce());
    expect(await services.storage.branches.list(STORY_ID)).toHaveLength(2);
  });
});

describe("two branches side by side", () => {
  it("shows what was said, felt and remembered in each from where they part, without a request", async () => {
    const { provider, services } = await setup({ isBranched: true });
    const { memory } = services.storage;
    const known = (id: string, entryId: string, afterMessageId: string, text: string) =>
      version({ id, entryId, afterMessageId, entry: { kind: "fact", text } });
    await memory.add([known("a-1m", "f1", "a-1", "The lamp is lit.")]);
    await memory.add([known("a-5m", "f2", "a-5", "It fishes up the coast.")]);
    await memory.add([known("a-9m", "f3", "a-9", "Smugglers use this bay.")]);
    await openPanel();
    await choose("First branch", "Compare with the open one");

    const dialog = within(await screen.findByRole("dialog", { name: "Compare branches" }));
    await dialog.findByText("They part after “Who sails it?”");
    const here = () => within(dialog.getAllByRole("region", { name: "Smugglers, I think." })[0]!);
    const there = () => within(dialog.getAllByRole("region", { name: "First branch" })[0]!);
    expect(
      here()
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["KeeperSmugglers, I think."]);
    expect(there().getAllByRole("listitem")).toHaveLength(3);

    await userEvent.click(dialog.getByRole("tab", { name: "Feelings" }));
    expect(here().getByText("Alarmed")).toBeVisible();
    expect(there().queryByText("Alarmed")).not.toBeInTheDocument();

    await userEvent.click(dialog.getByRole("tab", { name: "Memory" }));
    expect(here().getByText("Smugglers use this bay.")).toBeVisible();
    expect(there().getByText("It fishes up the coast.")).toBeVisible();
    expect(dialog.queryByText("The lamp is lit.")).not.toBeInTheDocument();
    expect(provider.names()).toEqual([]);
  });

  it("says once what is the same in both", async () => {
    await setup({ isBranched: true, cast: [{ characterId: "C" }, { characterId: "M" }] });
    await openPanel();
    await choose("First branch", "Compare with the open one");

    const dialog = within(await screen.findByRole("dialog", { name: "Compare branches" }));
    await userEvent.click(await dialog.findByRole("tab", { name: "Feelings" }));
    expect(await dialog.findByText("Toward Sailor and Mara, the same in both.")).toBeVisible();
    expect(dialog.getByText(/^The same in both\./)).toBeVisible();
    expect(dialog.queryByRole("list", { name: /^Toward/ })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("tab", { name: "Memory" }));
    expect(dialog.getAllByText("Knows and recalls the same in both.")).toHaveLength(2);
  });
});

describe("a version another branch goes on from", () => {
  it("is continued in a branch of its own", async () => {
    const other = seeded(6, "C", "A coast guard cutter.", { parentId: "a-4", versionOf: "a-5" });
    const next = [seeded(7, USER, "Hide.", { parentId: "a-6" }), seeded(8, "C", "Too late.", { parentId: "a-7" })];
    const { provider, services } = await setup({ messages: [...SAID, other, ...next] });

    await onLine("A coast guard cutter.", "2 versions");
    await press(/^Continue from version 1/);

    await findSaid("Up the coast.");
    await screen.findByText(/^This is a new branch/);
    expect((await textsOf(services)).at(-1)).toBe("Too late.");
    expect(provider.names()).toEqual([]);
  });
});
