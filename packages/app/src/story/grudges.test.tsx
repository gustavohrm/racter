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
import { USER } from "../stories/schema";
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

async function setup({ grudges = [], moved }: { grudges?: Grudge[]; moved?: Appraisal["grudges"] } = {}) {
  const services = createTestServices({ provider: createStepProvider() });
  const thoughts = { appraisal: JSON.stringify(appraisal({ grudges: moved })), recalled: [] };
  await Promise.all([
    services.storage.characters.put(character()),
    services.storage.characters.put(mara()),
    services.storage.personas.put(persona()),
    services.storage.stories.put(story({ cast: [{ characterId: "C" }, { characterId: "M" }] })),
    services.storage.messages.put(message({ id: "a-1", author: "C", heardBy: ["M"], thoughts })),
    services.storage.memory.add(
      grudges.map((entry, index) =>
        version({ id: `0-${index}`, entryId: `G${index}`, afterMessageId: "a-1", entry, embedding: undefined }),
      ),
    ),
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
    expect(items[0]).toHaveTextContent("Read the letter aloud.What would mend it: Burning it.OpenA betrayal by Sailor");
    expect(items[1]).toHaveTextContent("Sold the boat.ForgivenA slight from Mara");
    expect(items[1]).not.toHaveTextContent("mend");
  });

  it("can be corrected, keeping the episodes behind them", async () => {
    const { panel, services } = await setup({ grudges: [LETTER] });

    await userEvent.click(await panel.findByRole("button", { name: "Edit Read the letter aloud." }));
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "Who it is against" }), "Mara");
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "How deep it goes" }), "Hurt");
    await userEvent.selectOptions(panel.getByRole("combobox", { name: "Status" }), "Softened");
    const mends = panel.getByRole("textbox", { name: "What would mend it" });
    await userEvent.clear(mends);
    await userEvent.type(mends, "Time.");
    await userEvent.click(panel.getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      const { grudges } = await services.engine.readMemory(STORY_ID, "C");
      expect(grudges.map(({ entry }) => entry)).toEqual([
        { ...LETTER, person: "M", depth: "hurt", mends: "Time.", status: "softened" },
      ]);
    });
  });

  it("can be deleted", async () => {
    const { panel, services } = await setup({ grudges: [LETTER] });

    await userEvent.click(await panel.findByRole("button", { name: "Delete Read the letter aloud." }));

    await waitFor(async () => {
      expect((await services.engine.readMemory(STORY_ID, "C")).grudges).toEqual([]);
    });
  });

  it("are in the last reply's thoughts when it moved one, and not otherwise", async () => {
    const { person, text, depth, mends } = LETTER;
    const { panel } = await setup({
      moved: [{ id: "G", isNew: false, person, text, depth, mends, status: "softened" }],
    });

    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));

    expect(panel.getByText("Grudges that moved")).toBeVisible();
    expect(panel.getByText("Sailor, softened: Read the letter aloud.")).toBeVisible();
  });

  it("are left out of the last reply's thoughts when none moved", async () => {
    const { panel } = await setup({ moved: [] });

    await userEvent.click(panel.getByRole("tab", { name: "Thoughts" }));

    expect(panel.getByText("Noticed")).toBeVisible();
    expect(panel.queryByText("Grudges that moved")).not.toBeInTheDocument();
  });
});
