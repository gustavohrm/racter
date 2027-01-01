import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ProviderError } from "../ai/types";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, STORY_ID, type StepProvider } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { USER, firstBranch, type Message } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

const dialogs = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn() }));
vi.mock("@codenhub/toaster/dialog", () => ({ dialog: dialogs }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

beforeEach(() => {
  dialogs.confirm.mockReset();
  dialogs.confirm.mockResolvedValue(true);
  dialogs.alert.mockReset();
});

/*
 * Seeded ids start with "a-", which sorts before the "id-" ids the test services make, so a message the story
 * writes comes after the seeded ones, as it does in the app.
 */
function seeded(position: number, author: Message["author"], text: string, overrides: Partial<Message> = {}) {
  const heardBy = author === USER ? ["C"] : [];
  return message({
    id: `a-${position}`,
    author,
    text,
    heardBy,
    createdAt: position,
    thoughts: undefined,
    ...overrides,
  });
}

const OPENING = seeded(1, "C", "See that sail?");
const QUESTION = seeded(2, "user", "Who sails it?");
const ANSWER = seeded(3, "C", "A fishing boat.");
const FOLLOW_UP = seeded(4, "user", "Where from?");
const SECOND_ANSWER = seeded(5, "C", "Up the coast.");

/** An opening, then two exchanges: two replies that memory has not reflected yet. */
const TWO_EXCHANGES = [OPENING, QUESTION, ANSWER, FOLLOW_UP, SECOND_ANSWER];
/** An opening and one message of the user's: nothing has replied, so nothing is reflected. */
const WAITING_FOR_A_REPLY = [OPENING, QUESTION];

interface Options {
  messages?: Message[];
  provider?: StepProvider;
  /** Keeps the background catch-up from finishing, so replies stay unreflected as they were seeded. */
  isCatchUpHeld?: boolean;
  withCharacter?: boolean;
}

async function setup(options: Options = {}) {
  const provider = options.provider ?? createStepProvider();
  if (options.isCatchUpHeld) {
    provider.hold("reflection");
  }
  const services = createTestServices({ provider });
  if (options.withCharacter !== false) {
    await services.storage.characters.put(character());
  }
  await services.storage.personas.put(persona());
  await services.storage.stories.put(story());
  for (const item of options.messages ?? WAITING_FOR_A_REPLY) {
    // Saved in order, as a story is written.
    // oxlint-disable-next-line no-await-in-loop
    await services.storage.messages.put(item);
  }
  return { services, provider };
}

function renderStory(services: ReturnType<typeof createTestServices>) {
  return renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
}

async function write(text: string) {
  await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), `${text}{Enter}`);
}

function log() {
  return screen.getByRole("log", { name: "The story so far" });
}

async function savedTexts(services: ReturnType<typeof createTestServices>) {
  return (await services.storage.messages.list(firstBranch(STORY_ID))).map(({ text }) => text);
}

/** A provider whose reply writes `first` and then waits, so a test can stop it with text on the screen. */
function stalling(provider: StepProvider, first: string): StepProvider {
  return {
    ...provider,
    streamText(request) {
      return (async function* () {
        yield { type: "text" as const, text: first };
        await new Promise<void>((_, reject) => {
          request.signal?.addEventListener(
            "abort",
            () => {
              reject(new ProviderError({ provider: "openrouter", kind: "aborted" }));
            },
            { once: true },
          );
        });
      })();
    },
  };
}

describe("a story with branches", () => {
  it("opens on the one last played, and goes on there alone", async () => {
    const { services, provider } = await setup();
    const { branches, messages } = services.storage;
    const before = await savedTexts(services);
    const settings = (await services.storage.stories.get(STORY_ID))!;
    const splitId = (await messages.list(firstBranch(STORY_ID)))[0]!.id;
    const id = services.ids(splitId);
    await branches.split(firstBranch(STORY_ID), { id, name: "Other", splitId, settings, createdAt: 1 });
    await messages.put({ ...QUESTION, id: services.ids(id), parentId: splitId, branchId: id, text: "The other way." });
    const ref = { storyId: STORY_ID, branchId: id };
    await branches.putStory(ref, { ...settings, updatedAt: settings.updatedAt + 1 });
    provider.stream({ chunks: ["This way, then."] });
    renderStory(services);

    expect(await within(await screen.findByRole("log")).findByText("The other way.")).toBeInTheDocument();
    await write("Go on.");

    expect(await within(log()).findByText("This way, then.")).toBeInTheDocument();
    await services.engine.whenIdle(ref);
    expect((await messages.list(ref)).slice(-2).map(({ text }) => text)).toEqual(["Go on.", "This way, then."]);
    expect(await savedTexts(services)).toEqual(before);
  });
});

describe("a story that is not there", () => {
  it("says so, with a way back", async () => {
    const services = createTestServices();
    renderScreen(
      <Routes>
        <Route path="/stories/:storyId" element={<StoryPage />} />
      </Routes>,
      { route: "/stories/missing", services },
    );

    expect(await screen.findByRole("heading", { name: "This story is not here" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to your stories" })).toHaveAttribute("href", "/");
  });
});

describe("the story's messages", () => {
  it("shows the title, then the messages oldest first, each under its author", async () => {
    const { services } = await setup({ messages: TWO_EXCHANGES });
    renderStory(services);

    expect(await screen.findByRole("heading", { level: 1, name: "Landfall" })).toBeVisible();
    const items = within(log()).getAllByRole("listitem");
    expect(items.map((item) => item.getAttribute("data-author"))).toEqual(["C", "user", "C", "user", "C"]);
    expect(within(items[1]!).getByText("Sailor")).toBeVisible();
    expect(within(items[2]!).getByText("Keeper")).toBeVisible();
  });

  it("says who writes first when the story has no messages, and not once it has any", async () => {
    const empty = await setup({ messages: [] });
    const first = renderStory(empty.services);

    expect(await screen.findByText("Nothing has been said yet. Write the first line, or let them.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ask Keeper to open the scene" })).toBeVisible();
    first.unmount();

    const started = await setup();
    renderStory(started.services);
    await screen.findByRole("heading", { level: 1, name: "Landfall" });
    expect(screen.queryByText(/Nothing has been said yet/)).not.toBeInTheDocument();
  });

  it("shows the character's name when the story has no title", async () => {
    const { services } = await setup();
    await services.storage.stories.put(story({ title: "" }));
    renderStory(services);

    expect(await screen.findByRole("heading", { level: 1, name: "Keeper" })).toBeVisible();
  });

  it("opens with a deleted character, and says it cannot reply", async () => {
    const { services } = await setup({ withCharacter: false });
    renderStory(services);

    expect(await screen.findByText(/character of this story was deleted/)).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Your message" })).toBeDisabled();
    expect(within(log()).getByText("See that sail?")).toBeVisible();
  });
});

describe("sending a message", () => {
  it("streams the reply after the user's message", async () => {
    const { services, provider } = await setup();
    provider.stream({ chunks: ["A fishing", " boat."] });
    renderStory(services);

    await write("Who is it?");

    expect(await within(log()).findByText("A fishing boat.")).toBeVisible();
    expect(within(log()).getByText("Who is it?")).toBeVisible();
    expect(await savedTexts(services)).toEqual(["See that sail?", "Who sails it?", "Who is it?", "A fishing boat."]);
  });

  it("starts a new line on Shift+Enter instead of sending", async () => {
    const { services, provider } = await setup();
    renderStory(services);

    const box = await screen.findByRole("textbox", { name: "Your message" });
    await userEvent.type(box, "One{Shift>}{Enter}{/Shift}Two");

    expect(box).toHaveValue("One\nTwo");
    expect(provider.requests).toHaveLength(0);
  });

  it("keeps what was typed and not sent while the reader is away", async () => {
    const { services } = await setup();
    const first = renderStory(services);
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Half a thought");
    first.unmount();
    renderStory(services);

    expect(await screen.findByRole("textbox", { name: "Your message" })).toHaveValue("Half a thought");
  });

  it("says the provider bills each reply", async () => {
    const { services } = await setup();
    renderStory(services);

    expect(await screen.findByText(/provider bills each reply and draft/)).toBeVisible();
  });

  it("keeps the words written so far when stopped, and marks the reply as stopped", async () => {
    const { services } = await setup({ provider: stalling(createStepProvider(), "Wait for") });
    renderStory(services);

    await write("Hold on.");
    expect(await within(log()).findByText("Wait for")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));

    expect(await screen.findByText(/Stopped here/)).toBeVisible();
    expect(within(log()).getByText("Wait for")).toBeVisible();
    await waitFor(async () => {
      expect((await services.storage.messages.list(firstBranch(STORY_ID))).at(-1)).toMatchObject({
        text: "Wait for",
        isStopped: true,
      });
    });
  });

  it("says plainly when the provider's filter ended the reply", async () => {
    const { services, provider } = await setup();
    provider.stream({ chunks: ["Some"], finishReason: "content-filter" });
    renderStory(services);

    await write("Tell me.");

    expect(await screen.findByText(/content filter ended this reply/)).toBeVisible();
  });
});

describe("a reply that fails", () => {
  it("keeps the user's message, shows the failure, and replies when tried again", async () => {
    const { services, provider } = await setup();
    provider.answer("appraisal", { raw: "not an answer" });
    renderStory(services);

    await write("Who is it?");

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(/did not fit what Racter asked/)).toBeVisible();
    expect(within(log()).getByText("Who is it?")).toBeVisible();
    provider.stream({ chunks: ["A fishing boat."] });
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await within(log()).findByText("A fishing boat.")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers to try again when a story is opened with the user's message unanswered", async () => {
    const { services, provider } = await setup();
    provider.stream({ chunks: ["A fishing boat."] });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Try the reply again" }));

    expect(await within(log()).findByText("A fishing boat.")).toBeVisible();
  });
});

describe("changing a message", () => {
  it("asks first, with how many replies are reflected again, before an edit", async () => {
    const { services } = await setup({ messages: TWO_EXCHANGES, isCatchUpHeld: true });
    renderStory(services);

    await userEvent.click((await screen.findAllByRole("button", { name: "Edit the message from Sailor" }))[0]!);
    const box = screen.getByRole("textbox", { name: "Edit the message from Sailor" });
    await userEvent.clear(box);
    await userEvent.type(box, "Who sails that?");
    await userEvent.click(screen.getByRole("button", { name: "Save change" }));

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalledTimes(1);
    });
    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/2 replies follow this message/);
    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/bills/);
    await waitFor(async () => {
      expect(await savedTexts(services)).toContain("Who sails that?");
    });
  });

  it("leaves the message as it was when the user backs out of an edit", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = await setup({ messages: TWO_EXCHANGES, isCatchUpHeld: true });
    renderStory(services);

    await userEvent.click((await screen.findAllByRole("button", { name: "Edit the message from Sailor" }))[0]!);
    const box = screen.getByRole("textbox", { name: "Edit the message from Sailor" });
    await userEvent.type(box, " again");
    await userEvent.click(screen.getByRole("button", { name: "Save change" }));

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalled();
    });
    expect(await savedTexts(services)).toContain("Who sails it?");
    expect(screen.getByRole("textbox", { name: "Edit the message from Sailor" })).toBeVisible();
  });

  it("changes a message nothing has replied to without asking", async () => {
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Edit the message from Sailor" }));
    const box = screen.getByRole("textbox", { name: "Edit the message from Sailor" });
    await userEvent.clear(box);
    await userEvent.type(box, "Who is it?");
    await userEvent.click(screen.getByRole("button", { name: "Save change" }));

    expect(await within(log()).findByText("Who is it?")).toBeVisible();
    expect(dialogs.confirm).not.toHaveBeenCalled();
    expect(await savedTexts(services)).toContain("Who is it?");
  });

  it("asks first, with the count, before deleting a message replies follow", async () => {
    const { services } = await setup({ messages: TWO_EXCHANGES, isCatchUpHeld: true });
    renderStory(services);

    await userEvent.click((await screen.findAllByRole("button", { name: "Delete the message from Sailor" }))[0]!);

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalledTimes(1);
    });
    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/1 reply follows it|\d+ replies follow it/);
    await waitFor(async () => {
      expect(await savedTexts(services)).not.toContain("Who sails it?");
    });
  });

  it("keeps the message when the user declines the deletion", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = await setup({ messages: TWO_EXCHANGES, isCatchUpHeld: true });
    renderStory(services);

    await userEvent.click((await screen.findAllByRole("button", { name: "Delete the message from Sailor" }))[0]!);

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalled();
    });
    expect(await savedTexts(services)).toContain("Who sails it?");
  });

  it("asks before deleting a message nothing has replied to, and says nothing follows it", async () => {
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Delete the message from Sailor" }));

    await waitFor(() => {
      expect(screen.queryByText("Who sails it?")).not.toBeInTheDocument();
    });
    expect(dialogs.confirm).toHaveBeenCalledTimes(1);
    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/No reply follows it/);
    expect(dialogs.confirm.mock.calls[0]![1]).toMatchObject({ type: "error" });
    expect(await savedTexts(services)).toEqual(["See that sail?"]);
  });

  it("keeps a message nothing has replied to when the user declines the deletion", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Delete the message from Sailor" }));

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalled();
    });
    expect(screen.getByText("Who sails it?")).toBeVisible();
    expect(await savedTexts(services)).toContain("Who sails it?");
  });

  it("replaces the latest reply when it is written again", async () => {
    const { services, provider } = await setup({ messages: [OPENING, QUESTION, ANSWER] });
    provider.stream({ chunks: ["A coast guard cutter."] });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Write it again" }));

    expect(await within(log()).findByText("A coast guard cutter.")).toBeVisible();
    expect(within(log()).queryByText("A fishing boat.")).not.toBeInTheDocument();
    expect(await savedTexts(services)).toEqual(["See that sail?", "Who sails it?", "A coast guard cutter."]);
  });

  it("offers to write again on the latest reply only", async () => {
    const { services } = await setup({ messages: TWO_EXCHANGES });
    renderStory(services);

    await screen.findByText("Up the coast.");

    expect(screen.getAllByRole("button", { name: "Write it again" })).toHaveLength(1);
  });
});

describe("what a reply can contain", () => {
  it("does not render raw HTML from a reply", async () => {
    const hostile = seeded(3, "C", 'Hello <b>there</b> <img src="x" onerror="alert(1)"> <script>boom()</script>');
    const { services } = await setup({ messages: [OPENING, QUESTION, hostile] });
    renderStory(services);

    await screen.findByRole("heading", { level: 1, name: "Landfall" });

    const list = log();
    expect(list.querySelector("b")).toBeNull();
    expect(list.querySelector("img")).toBeNull();
    expect(list.querySelector("script")).toBeNull();
  });

  it("opens a link in a new tab without handing over the opener", async () => {
    const withLink = seeded(3, "C", "See [the chart](https://example.com/chart).");
    const { services } = await setup({ messages: [OPENING, QUESTION, withLink] });
    renderStory(services);

    const link = await screen.findByRole("link", { name: "the chart" });

    expect(link).toHaveAttribute("href", "https://example.com/chart");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows an image as its description, and loads nothing", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const withImage = seeded(3, "C", "![a lighthouse at dusk](https://example.com/light.png)");
    const { services } = await setup({ messages: [OPENING, QUESTION, withImage] });
    renderStory(services);

    expect(await screen.findByText("a lighthouse at dusk")).toBeVisible();
    expect(log().querySelector("img")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it("styles an action between asterisks apart from the speech around it", async () => {
    const withAction = seeded(3, "C", "*She lifts the lamp.* Watch your step.");
    const { services } = await setup({ messages: [OPENING, QUESTION, withAction] });
    renderStory(services);

    const action = await screen.findByText("She lifts the lamp.");

    expect(action.tagName).toBe("EM");
  });
});

describe("the details panel", () => {
  it("is closed until it is opened, and shows what the character remembers", async () => {
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    await services.storage.memory.add([version({ afterMessageId: QUESTION.id })]);
    renderStory(services);

    const toggle = await screen.findByRole("button", { name: "Details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("The lamp is broken.")).not.toBeInTheDocument();
    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("complementary");
    await userEvent.click(within(panel).getByRole("tab", { name: "Memory" }));
    expect(await within(panel).findByText("The lamp is broken.")).toBeVisible();
    await userEvent.click(within(panel).getByRole("tab", { name: "Story" }));
    expect(within(panel).getByText("The tide is rising.")).toBeVisible();
  });

  it("finds a memory by the words in it once there are many", async () => {
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    await services.storage.memory.add([
      version({ afterMessageId: QUESTION.id }),
      ...Array.from({ length: 12 }, (_, index) =>
        version({
          id: `v-${index}`,
          entryId: `fact-${index}`,
          afterMessageId: QUESTION.id,
          entry: { kind: "fact", text: `Gull number ${index}.` },
        }),
      ),
    ]);
    renderStory(services);
    await userEvent.click(await screen.findByRole("button", { name: "Details" }));
    await userEvent.click(screen.getByRole("tab", { name: "Memory" }));
    expect(await screen.findByText("Gull number 3.")).toBeVisible();

    await userEvent.type(screen.getByRole("searchbox", { name: "Search what they remember" }), "lamp");

    expect(screen.getByText("The lamp is broken.")).toBeVisible();
    expect(screen.queryByText("Gull number 3.")).not.toBeInTheDocument();
  });

  it("changes whose plan it is, and what they feel toward the player and nobody else", async () => {
    const { services } = await setup({ messages: WAITING_FOR_A_REPLY });
    const quietReplies = { trust: 2, affection: 2, tension: 2 };
    const levels = { trust: -1, affection: 1, tension: 0 };
    const pushes = { trust: 1, affection: 1, tension: 0 };
    const toBaker = { person: "B", levels, quietReplies, pushes };
    await services.storage.memory.add([
      version({
        id: "0-1",
        entryId: "plan",
        afterMessageId: QUESTION.id,
        entry: { kind: "intention", text: "Mend the lamp.", holder: "C", status: "open" },
      }),
      version({
        id: "0-2",
        entryId: "emotions",
        afterMessageId: QUESTION.id,
        entry: {
          kind: "emotions",
          mood: "Calm",
          relationships: [{ person: USER, levels, quietReplies, pushes }, toBaker],
        },
      }),
    ]);
    renderStory(services);
    await userEvent.click(await screen.findByRole("button", { name: "Details" }));

    await userEvent.click(await screen.findByRole("button", { name: "Edit Mend the lamp." }));
    const holder = screen.getByRole("combobox", { name: "Who holds it" });
    expect(holder).toHaveDisplayValue("The character");
    await userEvent.selectOptions(holder, "You");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Edit Mood" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Trust" }), "2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    });

    const { intentions, emotions } = await services.engine.readMemory(firstBranch(STORY_ID), "C");
    expect(intentions[0]?.entry.holder).toBe(USER);
    expect(emotions?.entry.relationships).toEqual([
      { person: USER, levels: { ...levels, trust: 2 }, quietReplies, pushes: { ...pushes, trust: 0 } },
      toBaker,
    ]);
  });

  it("uses a correction in the next reply", async () => {
    const { services, provider } = await setup({ messages: WAITING_FOR_A_REPLY });
    await services.storage.memory.add([version({ afterMessageId: QUESTION.id })]);
    renderStory(services);
    await userEvent.click(await screen.findByRole("button", { name: "Details" }));
    await userEvent.click(screen.getByRole("tab", { name: "Memory" }));

    await userEvent.click(await screen.findByRole("button", { name: "Edit The lamp is broken." }));
    const box = screen.getByRole("textbox", { name: "Text" });
    await userEvent.clear(box);
    await userEvent.type(box, "The lamp was mended.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The lamp was mended.")).toBeVisible();
    provider.answer("recall", { queries: ["the lamp"] });
    provider.stream({ chunks: ["Bright, isn't it."] });
    await write("How is the lamp?");

    expect(await within(log()).findByText("Bright, isn't it.")).toBeVisible();
    const prompts = provider.requests.map(({ instructions, messages }) => JSON.stringify([instructions, messages]));
    expect(prompts.some((prompt) => prompt.includes("The lamp was mended."))).toBe(true);
    expect(prompts.some((prompt) => prompt.includes("The lamp is broken."))).toBe(false);
  });
});

describe("what the character remembers", () => {
  it("says memory is behind when catching up fails, and clears it when the user catches up", async () => {
    const { services, provider } = await setup({ messages: [OPENING, QUESTION, ANSWER] });
    provider.answer("reflection", { raw: "not an answer" });
    renderStory(services);

    expect(await screen.findByText(/behind by 1 reply/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Catch up" }));

    await waitFor(() => {
      expect(screen.queryByText(/behind by/)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Catch up" })).not.toBeInTheDocument();
  });

  it("says the story so far could not be updated when the summary fails, without saying memory is behind", async () => {
    const long = Array.from({ length: 15 }, (_, index) =>
      seeded(index + 1, index % 2 === 0 ? "C" : "user", `${index} ${"x".repeat(1000)}`, {
        id: `a-${String(index + 1).padStart(2, "0")}`,
      }),
    );
    const { services, provider } = await setup({ messages: long });
    provider.answer("summary", { raw: "not an answer" });
    renderStory(services);

    expect(await screen.findByText(/could not update the story so far/)).toBeVisible();
    expect(screen.queryByText(/behind/)).not.toBeInTheDocument();
  });
});

describe("drafting the player's message", () => {
  async function setupWithKey(options: Options = {}) {
    const made = await setup(options);
    // Obviously not a key any provider issued.
    await made.services.storage.keys.put({ provider: "openrouter", key: "fake-key-for-tests-0000", addedAt: 1 });
    return made;
  }

  const box = () => screen.getByRole("textbox", { name: "Your message" });
  const isDone = () =>
    waitFor(() => {
      expect(screen.getByRole("button", { name: "Use message" })).toBeEnabled();
    });

  it("writes it from the story so far, over what it answers, and sends nothing", async () => {
    const { services, provider } = await setupWithKey({ messages: [OPENING, QUESTION, ANSWER] });
    provider.stream({ chunks: ["*squints* ", "Whose boat?"] });
    renderStory(services);

    await userEvent.click(await screen.findByRole("button", { name: "Draft: Your message" }));
    expect(screen.getByRole("dialog", { name: "Your next message" })).toHaveTextContent("A fishing boat.");
    await isDone();
    await userEvent.click(screen.getByRole("button", { name: "Use message" }));

    expect(box()).toHaveValue("*squints* Whose boat?");
    expect(await services.storage.messages.list(firstBranch(STORY_ID))).toHaveLength(3);
    const drafts = provider.requests.filter(({ operation }) => operation === "stream");
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.messages[0]!.content).toContain("A fishing boat.");
  });

  it("asks for the draft again on Enter in the change, and does not send the message", async () => {
    const { services, provider } = await setupWithKey({ messages: [OPENING, QUESTION, ANSWER] });
    provider.stream({ chunks: ["Whose boat?"] }, { chunks: ["Whose is it?"] });
    renderStory(services);
    await userEvent.click(await screen.findByRole("button", { name: "Draft: Your message" }));
    await isDone();

    await userEvent.type(screen.getByLabelText("Ask for a change"), "Softer{Enter}");

    await isDone();
    expect(screen.getByRole("dialog")).toHaveTextContent("Whose is it?");
    expect(await services.storage.messages.list(firstBranch(STORY_ID))).toHaveLength(3);
  });

  it("writes a sent message again from what came before it, and leaves saving to the player", async () => {
    const { services, provider } = await setupWithKey({ messages: [OPENING, QUESTION, ANSWER] });
    provider.stream({ chunks: ["Whose sail is that?"] });
    renderStory(services);
    const [edit] = await screen.findAllByRole("button", { name: "Edit the message from Sailor" });
    await userEvent.click(edit!);

    await userEvent.click(screen.getByRole("button", { name: "Improve: Your message" }));
    await isDone();
    await userEvent.click(screen.getByRole("button", { name: "Use message" }));

    expect(screen.getByRole("textbox", { name: "Edit the message from Sailor" })).toHaveValue("Whose sail is that?");
    const [request] = provider.requests.filter(({ operation }) => operation === "stream");
    expect(request!.messages[0]!.content).toContain(QUESTION.text);
    expect(request!.messages[0]!.content).not.toContain("A fishing boat.");
    expect((await services.storage.messages.list(firstBranch(STORY_ID)))[1]!.text).toBe(QUESTION.text);
  });

  it("waits while a reply is being written", async () => {
    const { services, provider } = await setupWithKey({ messages: [OPENING] });
    const held = provider.hold("appraisal");
    renderStory(services);
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Who sails it?{Enter}");
    await held.reached;

    expect(screen.getByRole("button", { name: /Your message$/ })).toBeDisabled();
    held.release();
  });
});
