import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { PINS_MAX } from "../memory/pins";
import { createStepProvider, mara, STORY_ID, TEST_MODEL } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { USER, firstBranch, type Message } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

/* What a character must not forget, as docs/specs/pinned-memories.md says. */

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

const said = (position: number, author: string, text: string, heardBy: string[]): Message =>
  message({ id: `a-${position}`, author, text, heardBy, createdAt: position, thoughts: undefined });

const OPENING = said(1, "C", "See that sail?", ["M"]);
const QUESTION = said(2, USER, "My brother sails it.", ["C", "M"]);
const ANSWER = said(3, "M", "Then light the lamp.", ["C"]);

interface Setup {
  messages?: Message[];
  isAlone?: boolean;
  contextLength?: number;
}

async function setup({
  isAlone = false,
  messages = isAlone ? [OPENING, QUESTION] : [OPENING, QUESTION, ANSWER],
  contextLength,
}: Setup = {}) {
  const provider = createStepProvider(contextLength ? { ...TEST_MODEL, contextLength } : undefined);
  const services = createTestServices({ provider });
  await services.storage.characters.put(character());
  await services.storage.characters.put(mara());
  await services.storage.personas.put(persona());
  await services.storage.stories.put(
    story({ cast: isAlone ? [{ characterId: "C" }] : [{ characterId: "C" }, { characterId: "M" }] }),
  );
  for (const item of messages) {
    // oxlint-disable-next-line no-await-in-loop -- saved in order, as a story is written.
    await services.storage.messages.put(item);
  }
  await services.engine.catchUp(firstBranch(STORY_ID));
  return { services, provider };
}
type Opened = Awaited<ReturnType<typeof setup>>;

async function open({ services }: Opened) {
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  await screen.findByRole("log", { name: "The story so far" });
}

const log = () => screen.getByRole("log", { name: "The story so far" });
const row = (at: number) => within(within(log()).getAllByRole("listitem")[at]!);
const dialog = async (name: string) => within(await screen.findByRole("dialog", { name }));

async function openMemory(name?: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  const panel = within(screen.getByRole("complementary"));
  await userEvent.click(panel.getByRole("tab", { name: "Memory" }));
  if (name) {
    await userEvent.click(panel.getByRole("radio", { name }));
  }
  return panel;
}

const factsIn = (panel: ReturnType<typeof within>) =>
  within(panel.getByRole("heading", { name: /^Facts/ }).closest("section")!)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("p")!.textContent);

/** What a character has pinned, in the order it goes with a reply. */
async function pinsOf({ services }: Opened, characterId = "C") {
  const { facts, episodes } = await services.engine.readMemory(firstBranch(STORY_ID), characterId);
  return [...facts, ...episodes].filter(({ entry }) => entry.isPinned).map(({ entry }) => entry.text);
}

const fact = (id: string, text: string, overrides: object = {}) =>
  version({ id, entryId: id, afterMessageId: OPENING.id, entry: { kind: "fact", text }, ...overrides });

const remember = ({ services }: Opened, characterIds: string[], text: string, messageId?: string) =>
  services.engine.remember(firstBranch(STORY_ID), {
    ...(messageId ? { messageId } : {}),
    memories: characterIds.map((characterId) => ({ characterId, text })),
  });

const fillUp = (opened: Opened, characterId: string) =>
  opened.services.engine.remember(firstBranch(STORY_ID), {
    memories: Array.from({ length: PINS_MAX }, (_, at) => ({ characterId, text: `Fact ${at}` })),
  });

describe("a memory in the details", () => {
  it("is pinned, marked, and first in its list, and goes back when it is unpinned", async () => {
    const opened = await setup({ isAlone: true });
    await opened.services.storage.memory.add([fact("0-1", "The oil is low."), fact("0-2", "The boat is hers.")]);
    await open(opened);
    const panel = await openMemory();
    await panel.findByText("The boat is hers.");
    expect(factsIn(panel)).toEqual(["The oil is low.", "The boat is hers."]);
    expect(panel.queryByText("Pinned")).not.toBeInTheDocument();

    await userEvent.click(panel.getByRole("button", { name: "Remember this: The boat is hers." }));

    expect(await panel.findByText("Pinned")).toBeVisible();
    expect(factsIn(panel)).toEqual(["The boat is hers.", "The oil is low."]);
    expect(panel.getByRole("button", { name: "Unpin: The boat is hers." })).toHaveFocus();
    expect(panel.getByText(/^1 of 20 pinned/)).toBeVisible();
    await expect(pinsOf(opened)).resolves.toEqual(["The boat is hers."]);

    await userEvent.click(panel.getByRole("button", { name: "Unpin: The boat is hers." }));

    await waitFor(() => expect(panel.queryByText("Pinned")).not.toBeInTheDocument());
    expect(factsIn(panel)).toEqual(["The oil is low.", "The boat is hers."]);
    await expect(pinsOf(opened)).resolves.toEqual([]);
  });

  it("stays pinned when it is edited", async () => {
    const opened = await setup({ isAlone: true });
    await remember(opened, ["C"], "The oil is low.");
    await open(opened);
    const panel = await openMemory();

    await userEvent.click(await panel.findByRole("button", { name: "Edit The oil is low." }));
    await userEvent.type(panel.getByRole("textbox", { name: "Text" }), " Very low.");
    await userEvent.click(panel.getByRole("button", { name: "Save" }));

    await panel.findByText("The oil is low. Very low.");
    expect(panel.getByText("Pinned")).toBeVisible();
  });

  it("is not pinned past the limit, which says to unpin one first", async () => {
    const opened = await setup({ isAlone: true });
    await fillUp(opened, "C");
    await opened.services.storage.memory.add([fact("zz-9", "The boat is hers.")]);
    await open(opened);
    const panel = await openMemory();

    await userEvent.click(await panel.findByRole("button", { name: "Remember this: The boat is hers." }));

    expect(await panel.findByRole("alert")).toHaveTextContent("keeps at most 20 pinned memories. Unpin one");
    await expect(pinsOf(opened)).resolves.toHaveLength(PINS_MAX);
  });

  it("does not offer it for what cannot be pinned", async () => {
    const opened = await setup({ isAlone: true });
    await opened.services.storage.memory.add([
      fact("0-1", "", { entry: { kind: "belief", text: "The sailor lies.", episodeIds: [] } }),
    ]);
    await open(opened);
    const panel = await openMemory();

    await panel.findByText("The sailor lies.");
    expect(panel.queryByRole("button", { name: /^Remember this/ })).not.toBeInTheDocument();
  });
});

describe("a fact the player adds", () => {
  it("is pinned for whoever is chosen, the one whose memory is open to start with", async () => {
    const opened = await setup();
    await open(opened);
    const panel = await openMemory("Keeper");

    await userEvent.click(panel.getByRole("button", { name: "Add a fact" }));
    const form = within(panel.getByRole("form", { name: "Add a fact" }));
    expect(form.getByRole("textbox", { name: "Fact" })).toHaveFocus();
    expect(form.getByRole("button", { name: "Add fact" })).toBeDisabled();
    expect(form.getByRole("checkbox", { name: "Keeper" })).toBeChecked();
    expect(form.getByRole("checkbox", { name: "Mara" })).not.toBeChecked();
    await userEvent.type(form.getByRole("textbox", { name: "Fact" }), "The light went out in 1911.");
    await userEvent.click(form.getByRole("checkbox", { name: "Mara" }));
    await userEvent.click(form.getByRole("button", { name: "Add fact" }));

    expect(await panel.findByText("The light went out in 1911.")).toBeVisible();
    expect(panel.getByText("Pinned")).toBeVisible();
    expect(panel.getByRole("button", { name: "Add a fact" })).toHaveFocus();
    await expect(pinsOf(opened, "C")).resolves.toEqual(["The light went out in 1911."]);
    await expect(pinsOf(opened, "M")).resolves.toEqual(["The light went out in 1911."]);
  });

  it("asks nobody who knows it in a story with one character", async () => {
    const opened = await setup({ isAlone: true });
    await open(opened);
    const panel = await openMemory();

    await userEvent.click(panel.getByRole("button", { name: "Add a fact" }));

    expect(panel.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.type(panel.getByRole("textbox", { name: "Fact" }), "The oil is low.{Escape}");
    expect(panel.queryByRole("textbox", { name: "Fact" })).not.toBeInTheDocument();
    await expect(pinsOf(opened)).resolves.toEqual([]);
  });

  it("is not offered for whoever has no room, and says what to do", async () => {
    const opened = await setup({ isAlone: true });
    await fillUp(opened, "C");
    await open(opened);
    const panel = await openMemory();

    expect(await panel.findByText(/Unpin one to add a fact/)).toBeVisible();
    expect(panel.queryByRole("button", { name: "Add a fact" })).not.toBeInTheDocument();
    await userEvent.click(panel.getByRole("button", { name: "Unpin: Fact 0" }));
    expect(await panel.findByRole("button", { name: "Add a fact" })).toBeVisible();
  });

  it("stays in the form, for everybody, when one of them has no room", async () => {
    const opened = await setup();
    await fillUp(opened, "M");
    await open(opened);
    const panel = await openMemory("Keeper");

    await userEvent.click(panel.getByRole("button", { name: "Add a fact" }));
    await userEvent.type(panel.getByRole("textbox", { name: "Fact" }), "The light went out in 1911.");
    await userEvent.click(panel.getByRole("checkbox", { name: "Mara" }));
    await userEvent.click(panel.getByRole("button", { name: "Add fact" }));

    const form = within(panel.getByRole("form", { name: "Add a fact" }));
    expect(await form.findByRole("alert")).toHaveTextContent("at most 20");
    expect(panel.getByRole("textbox", { name: "Fact" })).toHaveValue("The light went out in 1911.");
    await expect(pinsOf(opened, "C")).resolves.toEqual([]);
  });
});

describe("remembering a message", () => {
  it("shows what it says for the player to change, and pins it for who heard it", async () => {
    const opened = await setup();
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: "Remember this" }));
    const asked = await dialog("Remember this");
    expect(asked.getByRole("checkbox", { name: "Keeper" })).toBeChecked();
    expect(asked.getByRole("checkbox", { name: "Mara" })).toBeChecked();
    const text = asked.getByRole("textbox", { name: "What Keeper and Mara remember" });
    expect(text).toHaveValue("Sailor: My brother sails it.");
    await userEvent.clear(text);
    expect(asked.getByRole("button", { name: "Remember" })).toBeDisabled();
    await userEvent.type(text, "The sailor's brother sails that boat.");
    await userEvent.click(asked.getByRole("checkbox", { name: "Mara" }));
    await userEvent.click(asked.getByRole("button", { name: "Remember" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(row(1).getByText(/Pinned for Keeper/)).toBeVisible();
    await expect(pinsOf(opened, "C")).resolves.toEqual(["The sailor's brother sails that boat."]);
    await expect(pinsOf(opened, "M")).resolves.toEqual([]);

    await userEvent.click(row(1).getByRole("button", { name: "Show it in memory" }));
    const panel = within(screen.getByRole("complementary"));
    expect(panel.getByRole("heading", { name: "Inside Keeper" })).toBeVisible();
    expect(await panel.findByText("The sailor's brother sails that boat.")).toBeVisible();
  });

  it("has a text for each who remembers it differently", async () => {
    const opened = await setup();
    await opened.services.storage.memory.add([
      version({
        id: "zz-1",
        entryId: "zz-1",
        characterId: "M",
        afterMessageId: ANSWER.id,
        entry: { kind: "episode", text: "He has a brother.", importance: 3, intensity: 3, messageIds: [QUESTION.id] },
      }),
    ]);
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: "Remember this" }));
    const asked = await dialog("Remember this");

    expect(asked.getByRole("textbox", { name: "What Keeper remembers" })).toHaveValue("Sailor: My brother sails it.");
    expect(asked.getByRole("textbox", { name: "What Mara remembers" })).toHaveValue("He has a brother.");
    await userEvent.click(asked.getByRole("button", { name: "Remember" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(pinsOf(opened, "M")).resolves.toEqual(["He has a brother."]);
  });

  it("leaves out who did not hear it, and is not offered when nobody in the story did", async () => {
    const opened = await setup({ messages: [OPENING, { ...QUESTION, heardBy: ["M"] }, { ...ANSWER, heardBy: [] }] });
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: "Remember this" }));
    const asked = await dialog("Remember this");

    expect(asked.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(asked.getByRole("textbox", { name: "What Mara remembers" })).toBeVisible();
  });

  it("is not offered on what nobody heard", async () => {
    const opened = await setup({ messages: [OPENING, { ...QUESTION, heardBy: [] }] });
    await open(opened);

    expect(row(0).getByRole("button", { name: "Remember this" })).toBeVisible();
    expect(row(1).queryByRole("button", { name: "Remember this" })).not.toBeInTheDocument();
  });

  it("says who has it pinned already, and who has no room", async () => {
    const opened = await setup();
    await remember(opened, ["C"], "The sailor has a brother.", QUESTION.id);
    await fillUp(opened, "M");
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: "Remember this" }));
    const asked = await dialog("Remember this");

    expect(asked.getByText(/Keeper has this pinned already/)).toBeVisible();
    expect(asked.getByRole("textbox", { name: "What Keeper remembers" })).toHaveValue("The sailor has a brother.");
    expect(asked.getByText(/Mara already has 20 pinned/)).toBeVisible();
    expect(asked.getByRole("checkbox", { name: "Mara" })).toBeDisabled();
    await userEvent.click(asked.getByRole("button", { name: "Open Mara's memory" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Inside Mara" })).toBeVisible();
    expect(await screen.findByText(/^20 of 20 pinned/)).toBeVisible();
  });

  it("changes nothing when the player backs out", async () => {
    const opened = await setup();
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: "Remember this" }));
    const asked = await dialog("Remember this");
    await userEvent.click(asked.getAllByRole("button", { name: "Cancel" })[0]!);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await expect(pinsOf(opened)).resolves.toEqual([]);
  });
});

describe("changing a message behind a pin", () => {
  const edit = async (at: number, text: string) => {
    await userEvent.click(row(at).getByRole("button", { name: /^Edit/ }));
    await userEvent.type(row(at).getByRole("textbox"), text);
    await userEvent.click(row(at).getByRole("button", { name: "Save change" }));
  };
  const textOf = async ({ services }: Opened, at: number) =>
    (await services.storage.messages.list(firstBranch(STORY_ID)))[at]?.text;

  it("shows each pin with its character first, to keep, change, or delete", async () => {
    const opened = await setup();
    await remember(opened, ["C", "M"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await edit(1, " He drowned.");
    const asked = await dialog("Change this message?");
    const keeper = within(asked.getByRole("group", { name: "Keeper" }));
    const other = within(asked.getByRole("group", { name: "Mara" }));
    expect(asked.getByText(/costs requests/)).toBeVisible();
    await userEvent.type(keeper.getByRole("textbox"), " He drowned.");
    await userEvent.click(other.getByRole("checkbox", { name: "Keep it" }));
    expect(other.queryByRole("textbox")).not.toBeInTheDocument();
    await userEvent.click(asked.getByRole("button", { name: "Change message" }));

    await waitFor(() => expect(row(1).queryByRole("textbox")).not.toBeInTheDocument());
    expect(dialogs.confirm).not.toHaveBeenCalled();
    await expect(textOf(opened, 1)).resolves.toBe("My brother sails it. He drowned.");
    await expect(pinsOf(opened, "C")).resolves.toEqual(["The sailor has a brother. He drowned."]);
    await expect(pinsOf(opened, "M")).resolves.toEqual([]);
  });

  it("leaves the message and the pins as they were when the player backs out", async () => {
    const opened = await setup();
    await remember(opened, ["C"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await edit(1, " He drowned.");
    const asked = await dialog("Change this message?");
    await userEvent.click(asked.getByRole("checkbox", { name: "Keep it" }));
    await userEvent.click(asked.getAllByRole("button", { name: "Cancel" })[0]!);

    expect(row(1).getByRole("textbox")).toHaveValue("My brother sails it. He drowned.");
    await expect(textOf(opened, 1)).resolves.toBe("My brother sails it.");
    await expect(pinsOf(opened)).resolves.toEqual(["The sailor has a brother."]);
  });

  it("does not let a pin be kept with nothing in it", async () => {
    const opened = await setup();
    await remember(opened, ["C"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: /^Delete/ }));
    const asked = await dialog("Delete this message?");
    await userEvent.clear(asked.getByRole("textbox"));

    expect(asked.getByRole("button", { name: "Delete message" })).toBeDisabled();
  });

  it("keeps a pin when the message it came from is deleted", async () => {
    const opened = await setup();
    await remember(opened, ["C"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: /^Delete/ }));
    const asked = await dialog("Delete this message?");
    await userEvent.click(asked.getByRole("button", { name: "Delete message" }));

    await waitFor(() => expect(within(log()).queryByText("My brother sails it.")).not.toBeInTheDocument());
    await expect(pinsOf(opened)).resolves.toEqual(["The sailor has a brother."]);
  });

  it("changes and deletes pins as chosen when the message is deleted", async () => {
    const opened = await setup();
    await remember(opened, ["C", "M"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: /^Delete/ }));
    const asked = await dialog("Delete this message?");
    const other = within(asked.getByRole("group", { name: "Mara" }));
    await userEvent.type(asked.getByRole("textbox", { name: "What Keeper remembers" }), " He drowned.");
    await userEvent.click(other.getByRole("checkbox", { name: "Keep it" }));
    expect(other.getByText("Mara will no longer remember this.")).toBeVisible();
    await userEvent.click(asked.getByRole("button", { name: "Delete message" }));

    await waitFor(() => expect(within(log()).queryByText("My brother sails it.")).not.toBeInTheDocument());
    await expect(pinsOf(opened)).resolves.toEqual(["The sailor has a brother. He drowned."]);
    await expect(pinsOf(opened, "M")).resolves.toEqual([]);
  });

  it("asks only about who no longer heard it when that is corrected", async () => {
    const opened = await setup();
    await remember(opened, ["C", "M"], "The sailor has a brother.", QUESTION.id);
    await open(opened);

    await userEvent.click(row(1).getByRole("button", { name: /^Edit/ }));
    await userEvent.click(row(1).getByRole("button", { name: "Who heard this" }));
    await userEvent.click(row(1).getByRole("checkbox", { name: "Keeper" }));
    await userEvent.click(row(1).getByRole("button", { name: "Save change" }));
    const asked = await dialog("Change who heard this?");

    expect(asked.queryByRole("group", { name: "Mara" })).not.toBeInTheDocument();
    await userEvent.click(asked.getByRole("checkbox", { name: "Keep it" }));
    await userEvent.click(asked.getByRole("button", { name: "Change who heard it" }));
    expect(await screen.findByText("Heard by Mara")).toBeVisible();
    await expect(pinsOf(opened, "C")).resolves.toEqual([]);
    await expect(pinsOf(opened, "M")).resolves.toEqual(["The sailor has a brother."]);
  });
});

it("says when what is pinned does not fit the model, and leads to it", async () => {
  const opened = await setup({ messages: [OPENING], contextLength: 8_000 });
  await opened.services.engine.remember(firstBranch(STORY_ID), {
    memories: Array.from({ length: PINS_MAX }, (_, at) => ({ characterId: "M", text: `${at} ${"x".repeat(1_900)}` })),
  });
  await open(opened);

  await userEvent.click(await screen.findByRole("button", { name: "Have Mara answer" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("does not fit this model");
  expect(screen.getByRole("button", { name: "Pick another model" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Open Mara's memory" }));
  const panel = within(screen.getByRole("complementary"));
  expect(panel.getByRole("heading", { name: "Inside Mara" })).toBeVisible();
  expect(await panel.findByText(/^20 of 20 pinned/)).toBeVisible();
});
