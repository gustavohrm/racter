import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { appraisal, createStepProvider, mara, STORY_ID, type StepProvider } from "../simulation/fixtures";
import { character, message, persona, story } from "../storage/fixtures";
import { DIRECTIONS_MAX, type Direction, type Message, type Story } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices, TEST_NOW } from "../test/services";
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

const SLOW = "Slow down, no time skips.";
const SAD = "She gets sad when her brother comes up.";
const PAST = "She has moved on from her brother.";

const OPENING = message({ id: "a-1", author: "C", text: "See that sail?", heardBy: [], thoughts: undefined });

async function setup(options: { messages?: Message[]; story?: Partial<Story>; provider?: StepProvider } = {}) {
  const provider = options.provider ?? createStepProvider();
  const services = createTestServices({ provider });
  await Promise.all([
    services.storage.characters.put(character()),
    services.storage.characters.put(mara()),
    services.storage.personas.put(persona()),
    services.storage.stories.put(story({ cast: [{ characterId: "C" }], ...options.story })),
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
  const directions = async () => (await services.storage.stories.get(STORY_ID))!.directions;
  return { services, provider, directions };
}

async function openTab(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  await userEvent.click(screen.getByRole("tab", { name }));
  return within(screen.getByRole("complementary"));
}

const editing = (direction: Direction, more: Partial<Story> = {}) =>
  setup({ story: { directions: [direction], ...more } });

describe("adding a direction", () => {
  it("starts from the button under the message box, in the box it is written in", async () => {
    const { directions } = await setup();

    await userEvent.click(await screen.findByRole("button", { name: "Direct" }));

    const box = screen.getByRole("textbox", { name: "Direction" });
    expect(box).toHaveFocus();
    expect(box).toHaveAccessibleDescription(/not an event/);
    await userEvent.type(box, `  ${SLOW} `);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText(SLOW)).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Direction" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a direction" })).toHaveFocus();
    await expect(directions()).resolves.toEqual([{ id: expect.any(String) as string, text: SLOW }]);
  });

  it("gives focus back to the button that opened it", async () => {
    await setup();
    const button = await screen.findByRole("button", { name: "Direct" });
    await userEvent.click(button);

    await userEvent.click(screen.getByRole("button", { name: "Close details" }));

    expect(button).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.queryByRole("textbox", { name: "Direction" })).not.toBeInTheDocument();
  });

  it("is for one character and the next reply alone when the user says so", async () => {
    const { directions } = await setup({ story: { cast: [{ characterId: "C" }, { characterId: "M" }] } });
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: "Add a direction" }));
    await userEvent.type(panel.getByRole("textbox", { name: "Direction" }), "Leave now.");
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "Who it is for" }), "Mara");
    expect(panel.getByRole("group", { name: "How long it holds" })).toHaveAccessibleDescription(/not get over it/);
    await userEvent.click(panel.getByRole("radio", { name: "The next reply only" }));
    expect(panel.getByRole("group", { name: "How long it holds" })).not.toHaveAccessibleDescription();
    await userEvent.click(panel.getByRole("button", { name: "Add" }));

    expect(await panel.findByText("For Mara. For the next reply only.")).toBeVisible();
    await expect(directions()).resolves.toMatchObject([{ text: "Leave now.", characterId: "M", isOnce: true }]);
  });

  it("asks nothing about who it is for in a story of one", async () => {
    await setup();
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: "Add a direction" }));

    expect(panel.queryByRole("combobox", { name: "Who it is for" })).not.toBeInTheDocument();
  });

  it("needs something written", async () => {
    await setup();
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: "Add a direction" }));
    expect(panel.getByRole("button", { name: "Add" })).toBeDisabled();
    await userEvent.type(panel.getByRole("textbox", { name: "Direction" }), "   ");

    expect(panel.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("is over once the story holds as many as it can", async () => {
    const full = Array.from({ length: DIRECTIONS_MAX }, (_, index) => ({ id: String(index), text: `Rule ${index}.` }));
    await setup({ story: { directions: full } });
    const panel = await openTab("Story");

    expect(panel.getByText(/holds 20 directions/)).toBeVisible();
    expect(panel.queryByRole("button", { name: "Add a direction" })).not.toBeInTheDocument();
  });

  it("says that it waits for the reply being written", async () => {
    const provider = createStepProvider();
    const hold = provider.hold("appraisal");
    provider.stream({ chunks: ["I see it."] });
    const { directions } = await setup({ provider });
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Look.{Enter}");
    await hold.reached;

    await userEvent.click(screen.getByRole("button", { name: "Direct" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Direction" }), SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText(/once the reply being written is done/)).toBeVisible();
    hold.release();
    await waitFor(async () => {
      await expect(directions()).resolves.toMatchObject([{ text: SLOW }]);
    });
  });
});

describe("changing a direction", () => {
  const sad: Direction = { id: "1", text: SAD };

  async function change(to: string, choice?: string) {
    const panel = await openTab("Story");
    await userEvent.click(panel.getByRole("button", { name: `Edit ${SAD}` }));
    const box = panel.getByRole("textbox", { name: "Direction" });
    expect(box).toHaveFocus();
    expect(panel.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, to);
    if (choice) {
      await userEvent.click(panel.getByRole("radio", { name: choice }));
    }
    await userEvent.click(panel.getByRole("button", { name: "Save" }));
    return panel;
  }

  // The talk choice of a cast has radios too, so these are stories of one.
  it("replaces the old text unless told to keep it", async () => {
    const { directions } = await editing(sad);

    const panel = await change(PAST);

    expect(await panel.findByRole("button", { name: `Edit ${PAST}` })).toHaveFocus();
    await expect(directions()).resolves.toEqual([{ id: "1", text: PAST }]);
  });

  it("keeps how it was under the new one, where it can be deleted", async () => {
    const { directions } = await editing(sad);

    const panel = await change(PAST, "Keep how it was");

    await waitFor(async () => {
      await expect(directions()).resolves.toEqual([{ id: "1", text: PAST, earlier: [{ text: SAD, until: TEST_NOW }] }]);
    });
    await userEvent.click(await panel.findByRole("button", { name: `Delete ${SAD}` }));
    expect(dialogs.confirm).toHaveBeenCalledOnce();
    await waitFor(async () => {
      await expect(directions()).resolves.toEqual([{ id: "1", text: PAST }]);
    });
  });

  it("asks nothing about the old text of one for the next reply only", async () => {
    await editing({ ...sad, isOnce: true });
    const panel = await openTab("Story");
    await userEvent.click(panel.getByRole("button", { name: `Edit ${SAD}` }));

    await userEvent.type(panel.getByRole("textbox", { name: "Direction" }), " A lot.");

    expect(panel.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("is dropped with Escape, which leaves the details open", async () => {
    const { directions } = await editing(sad);
    const panel = await openTab("Story");
    await userEvent.click(panel.getByRole("button", { name: `Edit ${SAD}` }));

    await userEvent.type(panel.getByRole("textbox", { name: "Direction" }), " A lot.{Escape}");

    expect(panel.getByText(SAD)).toBeVisible();
    await expect(directions()).resolves.toEqual([sad]);
  });

  it("is a new one when the reply being written used up the old", async () => {
    const provider = createStepProvider();
    const hold = provider.hold("appraisal");
    provider.stream({ chunks: ["I see it."] });
    const { directions } = await setup({ provider, story: { directions: [{ ...sad, isOnce: true }] } });
    await userEvent.type(await screen.findByRole("textbox", { name: "Your message" }), "Look.{Enter}");
    await hold.reached;

    await change(PAST);
    hold.release();

    await waitFor(async () => {
      await expect(directions()).resolves.toEqual([
        { id: expect.not.stringMatching(/^1$/) as string, text: PAST, isOnce: true },
      ]);
    });
    expect(await screen.findByRole("button", { name: `Edit ${PAST}` })).toBeVisible();
  });
});

describe("removing a direction", () => {
  const sad: Direction = { id: "1", text: SAD };

  it("forgets it unless told to keep it", async () => {
    const { directions } = await editing(sad);
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: `Remove ${SAD}` }));
    expect(panel.getByRole("radio", { name: "Forget it" })).toHaveFocus();
    await userEvent.click(panel.getByRole("button", { name: "Remove" }));

    await waitFor(() => {
      expect(panel.queryByText(SAD)).not.toBeInTheDocument();
    });
    await expect(directions()).resolves.toEqual([]);
  });

  it("keeps it as no longer true, apart from the ones in force", async () => {
    const { directions } = await editing(sad);
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: `Remove ${SAD}` }));
    await userEvent.click(panel.getByRole("radio", { name: "Keep how it was" }));
    await userEvent.click(panel.getByRole("button", { name: "Remove" }));

    const over = await panel.findByRole("list", { name: "No longer true" });
    expect(within(over).getByText(SAD)).toBeVisible();
    expect(panel.queryByRole("button", { name: `Edit ${SAD}` })).not.toBeInTheDocument();
    await expect(directions()).resolves.toEqual([{ id: "1", earlier: [{ text: SAD, until: TEST_NOW }] }]);
  });

  it("only confirms one for the next reply, and leaves it when the user backs out", async () => {
    dialogs.confirm.mockResolvedValueOnce(false);
    const { directions } = await editing({ ...sad, isOnce: true });
    const panel = await openTab("Story");

    await userEvent.click(panel.getByRole("button", { name: `Remove ${SAD}` }));
    await expect(directions()).resolves.toHaveLength(1);
    await userEvent.click(panel.getByRole("button", { name: `Remove ${SAD}` }));

    await waitFor(async () => {
      await expect(directions()).resolves.toEqual([]);
    });
  });
});

describe("after a reply", () => {
  it("a direction for that reply alone is gone from the list, and the thoughts say what was followed", async () => {
    const provider = createStepProvider();
    provider.answer("appraisal", { ...appraisal(), directions: ["d2"] });
    provider.stream({ chunks: ["I see it."] });
    await setup({
      provider,
      story: {
        directions: [
          { id: "1", text: SLOW },
          { id: "2", text: SAD, isOnce: true },
        ],
      },
    });
    const panel = await openTab("Story");
    expect(panel.getByText(SAD)).toBeVisible();

    await userEvent.type(screen.getByRole("textbox", { name: "Your message" }), "Look.{Enter}");

    await waitFor(() => {
      expect(panel.queryByText(SAD)).not.toBeInTheDocument();
    });
    expect(panel.getByText(SLOW)).toBeVisible();
    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));
    const followed = panel.getByRole("list", { name: "Directions it followed" });
    expect(within(followed).getByText(SAD)).toBeVisible();
    expect(within(followed).queryByText(SLOW)).not.toBeInTheDocument();
  });

  const withThoughts = (directions?: string[]) =>
    setup({
      messages: [{ ...OPENING, thoughts: { appraisal: "{}", recalled: [], ...(directions ? { directions } : {}) } }],
    });

  it("the thoughts say when none was followed", async () => {
    await withThoughts([]);
    const panel = await openTab("Thoughts");

    expect(panel.getByText("It followed none of them.")).toBeVisible();
  });

  it("the thoughts say nothing of directions when there were none", async () => {
    await withThoughts();
    const panel = await openTab("Thoughts");

    expect(panel.queryByText("Directions it followed")).not.toBeInTheDocument();
  });
});
