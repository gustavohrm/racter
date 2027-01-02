import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { createStepProvider, mara, STORY_ID, turn, type StepProvider } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { USER, firstBranch, type Message, type Story } from "../stories/schema";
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
});

/* The Keeper is `C` and Mara `M`; the player is the Sailor. */

const BOTH: Story["cast"] = [{ characterId: "C" }, { characterId: "M" }];

function said(position: number, author: string, text: string, heardBy: string[]): Message {
  return message({ id: `a-${position}`, author, text, heardBy, createdAt: position, thoughts: undefined });
}

const OPENING = said(1, "C", "See that sail?", ["M"]);
const QUESTION = said(2, USER, "Who sails it?", ["C", "M"]);
const ANSWER = said(3, "M", "Nobody I know.", ["C"]);

async function setup(options: { messages?: Message[]; story?: Partial<Story>; provider?: StepProvider } = {}) {
  const provider = options.provider ?? createStepProvider();
  const services = createTestServices({ provider });
  await Promise.all([
    services.storage.characters.put(character()),
    services.storage.characters.put(mara()),
    services.storage.characters.put(character({ id: "J", name: "Jo" })),
    services.storage.personas.put(persona()),
    services.storage.stories.put(story({ cast: BOTH, ...options.story })),
  ]);
  for (const item of options.messages ?? [OPENING]) {
    // oxlint-disable-next-line no-await-in-loop -- saved in order, as a story is written.
    await services.storage.messages.put(item);
  }
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  return { services, provider };
}

const box = () => screen.findByRole("textbox", { name: "Your message" });
const log = () => screen.getByRole("log", { name: "The story so far" });
const saved = async ({ storage }: ReturnType<typeof createTestServices>) =>
  (await storage.messages.list(firstBranch(STORY_ID))).map(({ author, text }) => [author, text]);

async function openDetails(tab?: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  if (tab) {
    await userEvent.click(screen.getByRole("tab", { name: tab }));
  }
  return screen.getByRole("complementary");
}

describe("playing with several characters", () => {
  it("shows a round of replies, each under who gave it", async () => {
    const provider = createStepProvider();
    provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    provider.stream({ chunks: ["Nobody I know."] }, { chunks: ["Then light the lamp."] });
    const { services } = await setup({ provider });

    await userEvent.type(await box(), "Who sails it?{Enter}");

    await within(log()).findByText("Then light the lamp.");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Let them go on" })).toBeVisible();
    });
    expect(
      within(log())
        .getAllByRole("listitem")
        .map((item) => within(item).queryByText(/^(Keeper|Mara|Sailor)$/)?.textContent),
    ).toEqual(["Keeper", "Sailor", "Mara", "Keeper"]);
    await expect(saved(services)).resolves.toHaveLength(4);
  });

  it("cuts in when the player sends while they talk", async () => {
    const provider = createStepProvider();
    provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    const hold = provider.hold("appraisal");
    provider.stream({ chunks: ["What is it now?"] });
    const { services } = await setup({ provider });

    await userEvent.type(await box(), "Who sails it?{Enter}");
    await hold.reached;
    await userEvent.type(await box(), "Wait.{Enter}");
    hold.release();

    await within(log()).findByText("What is it now?");
    await expect(saved(services)).resolves.toEqual([
      ["C", "See that sail?"],
      [USER, "Who sails it?"],
      [USER, "Wait."],
      ["C", "What is it now?"],
    ]);
  });

  it("has the character whose picture is pressed speak next", async () => {
    const provider = createStepProvider();
    provider.stream({ chunks: ["I saw it first."] });
    const { services } = await setup({ provider });

    await userEvent.click(await screen.findByRole("button", { name: "Have Mara answer" }));

    await within(log()).findByText("I saw it first.");
    await waitFor(async () => {
      await expect(saved(services)).resolves.toContainEqual(["M", "I saw it first."]);
    });
  });

  it("sends what is in the box to the character whose picture is pressed", async () => {
    const provider = createStepProvider();
    provider.answer("turn", turn({ next: "Keeper" }), turn());
    provider.stream({ chunks: ["Me?"] });
    const { services } = await setup({ provider });

    await userEvent.type(await box(), "You there.");
    await userEvent.click(screen.getByRole("button", { name: "Have Mara answer" }));

    await within(log()).findByText("Me?");
    await waitFor(async () => {
      await expect(saved(services)).resolves.toEqual([
        ["C", "See that sail?"],
        [USER, "You there."],
        ["M", "Me?"],
      ]);
    });
  });

  it("goes on without a message", async () => {
    const provider = createStepProvider();
    provider.answer("turn", turn({ next: "Mara" }), turn());
    provider.stream({ chunks: ["I see it."] });
    const { services } = await setup({ provider });

    await userEvent.click(await screen.findByRole("button", { name: "Let them go on" }));

    await within(log()).findByText("I see it.");
    await waitFor(async () => {
      await expect(saved(services)).resolves.toEqual([
        ["C", "See that sail?"],
        ["M", "I see it."],
      ]);
    });
  });

  it("offers to pick up a round that a failed reply ended", async () => {
    const provider = createStepProvider();
    provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }));
    provider.stream({ chunks: ["Nobody I know."] }, { chunks: [], failure: { kind: "network", at: 0 } });
    await setup({ provider });

    await userEvent.type(await box(), "Who sails it?{Enter}");
    const alert = await screen.findByRole("alert");
    provider.stream({ chunks: ["Light the lamp."] });
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));

    const words = await within(log()).findByText("Light the lamp.");
    expect(within(words.closest("li")!).getByText("Keeper")).toBeVisible();
  });

  it("has somebody else give the latest reply", async () => {
    const provider = createStepProvider();
    provider.stream({ chunks: ["Ask the harbour."] });
    const { services } = await setup({ provider, messages: [OPENING, QUESTION, ANSWER] });

    await userEvent.click(await screen.findByRole("button", { name: "Have somebody else answer" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Keeper" }));

    await within(log()).findByText("Ask the harbour.");
    await waitFor(async () => {
      expect((await saved(services)).slice(1)).toEqual([
        [USER, "Who sails it?"],
        ["C", "Ask the harbour."],
      ]);
    });
  });
});

describe("who heard a message", () => {
  it("is said on a message somebody missed, and only there", async () => {
    await setup({ messages: [OPENING, { ...QUESTION, heardBy: ["M"] }, { ...ANSWER, heardBy: [] }] });

    await screen.findByText("Heard by Mara");
    expect(screen.getAllByText(/^(Heard by|Nobody else heard)/)).toHaveLength(2);
  });

  it("is corrected, after saying how many replies are reflected on again", async () => {
    const { services } = await setup({ messages: [OPENING, QUESTION, ANSWER] });
    await screen.findByRole("log");
    await services.engine.whenIdle(firstBranch(STORY_ID));

    const [, question] = within(log()).getAllByRole("listitem");
    await userEvent.click(within(question!).getByRole("button", { name: /^Edit/ }));
    await userEvent.click(within(question!).getByRole("button", { name: "Who heard this" }));
    await userEvent.click(within(question!).getByRole("checkbox", { name: "Keeper" }));
    await userEvent.click(within(question!).getByRole("button", { name: "Save change" }));

    expect(await screen.findByText("Heard by Mara")).toBeVisible();
    expect(within(question!).getByRole("button", { name: /^Edit/ })).toHaveFocus();
    expect(dialogs.confirm).toHaveBeenCalledOnce();
    expect(dialogs.confirm.mock.calls[0]![0]).toMatch(/^1 reply is/);
    expect((await services.storage.messages.list(firstBranch(STORY_ID)))[1]!.heardBy).toEqual(["M"]);
  });

  it("is found while editing the message, and leaves its text as it was being written", async () => {
    await setup({ messages: [OPENING, QUESTION, ANSWER] });

    const [, question] = within(await screen.findByRole("log")).getAllByRole("listitem");
    expect(within(question!).queryByRole("button", { name: "Who heard this" })).not.toBeInTheDocument();
    await userEvent.click(within(question!).getByRole("button", { name: /^Edit/ }));
    await userEvent.type(within(question!).getByRole("textbox"), " Tell me.");
    await userEvent.click(within(question!).getByRole("button", { name: "Who heard this" }));
    await userEvent.click(within(question!).getByRole("checkbox", { name: "Keeper" }));
    await userEvent.click(within(question!).getByRole("button", { name: "Save change" }));

    await waitFor(() => {
      expect(within(question!).getByRole("button", { name: "Who heard this" })).toHaveFocus();
    });
    expect(within(question!).getByRole("textbox")).toHaveValue("Who sails it? Tell me.");
  });

  it("stays as it was when the player backs out", async () => {
    dialogs.confirm.mockResolvedValue(false);
    const { services } = await setup({ messages: [OPENING, QUESTION, ANSWER] });

    const [, question] = within(await screen.findByRole("log")).getAllByRole("listitem");
    await userEvent.click(within(question!).getByRole("button", { name: /^Edit/ }));
    await userEvent.click(within(question!).getByRole("button", { name: "Who heard this" }));
    await userEvent.click(within(question!).getByRole("checkbox", { name: "Keeper" }));
    await userEvent.click(within(question!).getByRole("button", { name: "Save change" }));

    await waitFor(() => {
      expect(dialogs.confirm).toHaveBeenCalled();
    });
    expect((await services.storage.messages.list(firstBranch(STORY_ID)))[1]!.heardBy).toEqual(["C", "M"]);
    expect(within(question!).getByRole("checkbox", { name: "Keeper" })).not.toBeChecked();
  });
});

describe("the details of a cast", () => {
  const levels = { trust: 0, affection: 0, tension: 0 };
  const quietReplies = levels;
  const pushes = levels;

  it("open on who spoke last, and show one memory at a time", async () => {
    const { services } = await setup({ messages: [OPENING, QUESTION, ANSWER] });
    await screen.findByRole("log");
    await services.engine.whenIdle(firstBranch(STORY_ID));
    const at = { afterMessageId: ANSWER.id };
    await services.storage.memory.add([
      version({ ...at, id: "0-1", entryId: "one", characterId: "C", entry: { kind: "fact", text: "The oil is low." } }),
      version({
        ...at,
        id: "0-2",
        entryId: "two",
        characterId: "M",
        entry: { kind: "fact", text: "The boat is hers." },
      }),
    ]);

    const panel = await openDetails("Memory");

    expect(within(panel).getByRole("heading", { name: "Inside Mara" })).toBeVisible();
    expect(await within(panel).findByText("The boat is hers.")).toBeVisible();
    expect(within(panel).queryByText("The oil is low.")).not.toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("radio", { name: "Keeper" }));
    expect(await within(panel).findByText("The oil is low.")).toBeVisible();
    expect(within(panel).queryByText("The boat is hers.")).not.toBeInTheDocument();
  });

  it("have a relationship with each person, corrected apart", async () => {
    const { services } = await setup();
    await services.storage.memory.add([
      version({
        id: "0-1",
        entryId: "emotions",
        characterId: "C",
        afterMessageId: OPENING.id,
        entry: { kind: "emotions", mood: "Calm", relationships: [{ person: USER, levels, quietReplies, pushes }] },
      }),
    ]);
    const panel = await openDetails();
    expect(await within(panel).findByRole("list", { name: "Toward Sailor" })).toBeVisible();
    expect(within(panel).getByRole("list", { name: "Toward Mara" })).toBeVisible();

    await userEvent.click(within(panel).getByRole("button", { name: "Edit Mood" }));
    const toMara = within(panel).getByRole("group", { name: "Toward Mara" });
    await userEvent.selectOptions(within(toMara).getByRole("combobox", { name: "Trust" }), "-2");
    await userEvent.click(within(panel).getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      const { emotions } = await services.engine.readMemory(firstBranch(STORY_ID), "C");
      expect(emotions?.entry.relationships.map(({ person, levels: { trust } }) => [person, trust])).toEqual([
        [USER, 0],
        ["M", -2],
      ]);
    });
  });

  it("set a character aside and bring them back, but never the last one", async () => {
    const { services } = await setup();
    const panel = await openDetails("Story");

    await userEvent.click(within(panel).getByRole("button", { name: "Set Mara aside" }));

    await userEvent.click(await within(panel).findByRole("button", { name: "Bring Mara back" }));
    expect(await within(panel).findByRole("button", { name: "Set Mara aside" })).toBeEnabled();
    await userEvent.click(within(panel).getByRole("button", { name: "Set Mara aside" }));
    await within(panel).findByRole("button", { name: "Bring Mara back" });
    expect(within(panel).getByRole("button", { name: "Set Keeper aside" })).toBeDisabled();
    await expect(services.storage.stories.get(STORY_ID)).resolves.toMatchObject({
      cast: [{ characterId: "C" }, { characterId: "M", isSetAside: true }],
    });
  });

  it("add a character, with a line on how the others know them", async () => {
    const { services } = await setup({ story: { relations: "Keeper and Mara are sisters." } });
    const panel = await openDetails("Story");

    await userEvent.click(within(panel).getByRole("button", { name: "Add a character" }));
    expect(within(panel).getByRole("combobox", { name: "Who joins" })).toHaveDisplayValue("Jo");
    await userEvent.type(
      within(panel).getByRole("textbox", { name: "How the others know them" }),
      "Jo is the ferryman.",
    );
    await userEvent.click(within(panel).getByRole("button", { name: "Add" }));

    expect(await screen.findByRole("button", { name: "Have Jo answer" })).toBeVisible();
    await expect(services.storage.stories.get(STORY_ID)).resolves.toMatchObject({
      cast: [...BOTH, { characterId: "J" }],
      relations: "Keeper and Mara are sisters.\nJo is the ferryman.",
    });
  });

  it("change how they know each other and how much they talk", async () => {
    const { services } = await setup();
    const panel = await openDetails("Story");

    await userEvent.type(within(panel).getByRole("textbox", { name: "How they know each other" }), "Sisters.");
    await userEvent.click(within(panel).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(within(panel).queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    });
    await userEvent.click(within(panel).getByRole("radio", { name: "One answer" }));

    await waitFor(async () => {
      await expect(services.storage.stories.get(STORY_ID)).resolves.toMatchObject({
        relations: "Sisters.",
        talk: "once",
      });
    });
  });
});

describe("a story of one", () => {
  const alone = { cast: [{ characterId: "C" }] };

  it("has side characters, who can change at any time", async () => {
    const { services } = await setup({ story: { ...alone, sideCharacters: "Tom, the barman." } });
    const panel = await openDetails("Story");
    const field = within(panel).getByRole("textbox", { name: "Side characters" });
    expect(field).toHaveValue("Tom, the barman.");
    expect(field).toHaveAccessibleDescription(/no secrets/);

    await userEvent.type(field, " Ana, his wife.");
    await userEvent.click(within(panel).getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      await expect(services.storage.stories.get(STORY_ID)).resolves.toMatchObject({
        sideCharacters: "Tom, the barman. Ana, his wife.",
      });
    });
    expect(within(panel).queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("has nothing that is about several", async () => {
    await setup({ story: alone, messages: [{ ...OPENING, heardBy: [] }] });
    await box();

    expect(screen.queryByRole("button", { name: /^(Have|Let them|Who heard)/ })).not.toBeInTheDocument();
  });

  it("asks the character to open the scene when nothing has been said", async () => {
    const provider = createStepProvider();
    provider.stream({ chunks: ["Who goes there?"] });
    const { services } = await setup({ provider, story: alone, messages: [] });

    await userEvent.click(await screen.findByRole("button", { name: "Ask Keeper to open the scene" }));

    await within(log()).findByText("Who goes there?");
    await waitFor(async () => {
      await expect(saved(services)).resolves.toEqual([["C", "Who goes there?"]]);
    });
  });
});
