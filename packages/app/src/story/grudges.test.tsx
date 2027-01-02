import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import type { MemoryEntryOf } from "../memory/schema";
import type { Appraisal } from "../simulation";
import { appraisal, createStepProvider, mara, STORY_ID } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { USER, firstBranch } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

vi.mock("@codenhub/toaster/dialog", () => ({ dialog: { confirm: async () => true, alert: vi.fn() } }));

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

type Grudge = MemoryEntryOf<"grudge">;

const LETTER: Grudge = {
  kind: "grudge",
  person: USER,
  text: "Read the letter aloud.",
  episodeIds: ["E"],
  depth: "betrayal",
  mends: "Burning it.",
  status: "open",
};
const BOAT: Grudge = {
  ...LETTER,
  person: "M",
  text: "Sold the boat.",
  depth: "slight",
  mends: "",
  status: "forgiven",
};

async function setup({
  grudges = [],
  moved,
  heardBy = ["C", "M"],
}: { grudges?: Grudge[]; moved?: Appraisal["grudges"]; heardBy?: string[] } = {}) {
  const services = createTestServices({ provider: createStepProvider() });
  const thoughts = { appraisal: JSON.stringify(appraisal({ grudges: moved })), recalled: [] };
  await Promise.all([
    services.storage.characters.put(character()),
    services.storage.characters.put(mara()),
    services.storage.personas.put(persona()),
    services.storage.stories.put(story({ cast: [{ characterId: "C" }, { characterId: "M" }] })),
    services.storage.messages.put(message({ id: "a-0", author: USER, heardBy, text: "I read it to them." })),
    services.storage.messages.put(message({ id: "a-1", author: "M", heardBy: ["C"], text: "The boat is gone." })),
    services.storage.messages.put(message({ id: "a-2", author: "C", heardBy: ["M"], text: "Get out.", thoughts })),
    services.storage.memory.add([
      ...grudges.map((entry, index) =>
        version({ id: `0-${index}`, entryId: `G${index}`, afterMessageId: "a-2", entry, embedding: undefined }),
      ),
      // The emotional state marks the reply reflected, so opening the story has nothing to catch up on.
      version({
        id: "0-9",
        entryId: "emotions",
        afterMessageId: "a-2",
        entry: { kind: "emotions", mood: "Bitter", relationships: [] },
        embedding: undefined,
      }),
    ]),
  ]);
  renderScreen(
    <Routes>
      <Route path="/stories/:storyId" element={<StoryPage />} />
    </Routes>,
    { route: `/stories/${STORY_ID}`, services },
  );
  await userEvent.click(await screen.findByRole("button", { name: "Details" }));
  return { services, panel: within(screen.getByRole("complementary")) };
}

describe("the grudges in the details", () => {
  it("say who they are against, how deep, where they stand, and what would mend them, the forgiven ones last", async () => {
    const { panel } = await setup({ grudges: [BOAT, LETTER] });

    await panel.findByText("Sold the boat.");
    const section = panel.getByRole("heading", { name: "Grudges" }).closest("section")!;
    const items = within(section).getAllByRole("listitem");

    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Read the letter aloud.HeldA betrayal by SailorWhat could mend it: Burning it.");
    expect(items[1]).toHaveTextContent("Sold the boat.ForgivenA slight from Mara");
    expect(items[1]).not.toHaveTextContent("mend");
  });

  it("say what they do to the story and what moves them, while one is not forgiven", async () => {
    const { panel } = await setup({ grudges: [BOAT, LETTER] });

    expect(await panel.findByText(/Keeper does not get over a grudge with time alone/)).toBeVisible();
  });

  it("explain nothing when every one is forgiven", async () => {
    const { panel } = await setup({ grudges: [BOAT] });

    await panel.findByText("Sold the boat.");

    expect(panel.queryByText(/with time alone/)).not.toBeInTheDocument();
  });

  it("say so when there are none", async () => {
    const { panel } = await setup();

    expect(await panel.findByText("Keeper holds nothing against anybody.")).toBeVisible();
  });

  it.each([
    [LETTER, "I read it to them."],
    [BOAT, "The boat is gone."],
  ])(
    "take the reader to what the person last said before them, past the panel that covers it",
    async (grudge, said) => {
      const { panel } = await setup({ grudges: [grudge] });

      await userEvent.click(await panel.findByRole("button", { name: `Began after “${said}”` }));

      expect(screen.getByText(said).closest("li")).toHaveFocus();
      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    },
  );

  it("take the reader to the reply they began with when they heard nothing from that person", async () => {
    const { panel } = await setup({ grudges: [LETTER], heardBy: ["M"] });

    await userEvent.click(await panel.findByRole("button", { name: "Began after “Get out.”" }));

    expect(screen.getByText("Get out.").closest("li")).toHaveFocus();
  });

  it("can be corrected, keeping the episodes behind them", async () => {
    const { panel, services } = await setup({ grudges: [LETTER] });

    await userEvent.click(await panel.findByRole("button", { name: "Edit Read the letter aloud." }));
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "Who it is against" }), "Mara");
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "How deep it goes" }), "Hurt");
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "Status" }), "Softened");
    const mends = panel.getByRole("textbox", { name: "What could mend it" });
    await userEvent.clear(mends);
    await userEvent.type(mends, "Time.");
    await userEvent.click(panel.getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      const { grudges } = await services.engine.readMemory(firstBranch(STORY_ID), "C");
      expect(grudges.map(({ entry }) => entry)).toEqual([
        { ...LETTER, person: "M", depth: "hurt", mends: "Time.", status: "softened" },
      ]);
    });
  });

  it("can be deleted", async () => {
    const { panel, services } = await setup({ grudges: [LETTER] });

    await userEvent.click(await panel.findByRole("button", { name: "Delete Read the letter aloud." }));

    await waitFor(async () => {
      expect((await services.engine.readMemory(firstBranch(STORY_ID), "C")).grudges).toEqual([]);
    });
  });

  it("are in the last reply's thoughts when it moved one, and not otherwise", async () => {
    const { person, text, depth, mends } = LETTER;
    const { panel } = await setup({
      moved: [{ id: "G", isNew: false, person, text, depth, mends, status: "softened" }],
    });

    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));

    expect(panel.getByText("Softened toward Sailor: Read the letter aloud.")).toBeVisible();
  });

  it.each([
    [{ isNew: true, status: "open" }, "New, against Sailor: Read the letter aloud."],
    [{ isNew: false, status: "open" }, "Back, against Sailor: Read the letter aloud."],
    [{ isNew: false, status: "forgiven" }, "Forgave Sailor: Read the letter aloud."],
  ] as const)("say in the last reply's thoughts how one moved: %o", async (move, said) => {
    const { person, text, depth, mends } = LETTER;
    const { panel } = await setup({ moved: [{ id: "G", person, text, depth, mends, ...move }] });

    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));

    expect(panel.getByText(said)).toBeVisible();
  });

  it("are left out of the last reply's thoughts when none moved", async () => {
    const { panel } = await setup({ moved: [] });

    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));

    expect(panel.getByText("Noticed")).toBeVisible();
    expect(panel.queryByText("Grudges")).not.toBeInTheDocument();
  });
});
