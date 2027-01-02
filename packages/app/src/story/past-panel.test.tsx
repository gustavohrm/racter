import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import type { MemoryVersion } from "../memory/schema";
import { appraisal, createStepProvider, STORY_ID } from "../simulation/fixtures";
import { character, message, persona, story, version } from "../storage/fixtures";
import { FIRST_BRANCH_ID, firstBranch, USER, type Message } from "../stories/schema";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { StoryPage } from "./story-page";

/* Finding what was said, what one character heard, and the ways to a message and back, as docs/specs/past.md says. */

vi.mock("@codenhub/toaster/dialog", () => ({
  dialog: { confirm: vi.fn(() => Promise.resolve(true)), alert: vi.fn() },
}));

/** Whether the panel covers the story, as it does below the width that fits both. */
function setNarrow(isNarrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isNarrow && query.startsWith("(max-width"),
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => {
  setNarrow(false);
});

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document.documentElement, "scrollHeight");
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

const said = (position: number, author: string, text: string, extra: Partial<Message> = {}): Message =>
  message({
    id: `a-${String(position).padStart(3, "0")}`,
    author,
    text,
    heardBy: ["C", "M"].filter((id) => id !== author),
    createdAt: position,
    thoughts: undefined,
    ...extra,
  });

const THOUGHT = {
  appraisal: JSON.stringify(appraisal({ feeling: "Afraid of the answer", wants: "To be believed" })),
  recalled: [],
};
const SAID = [
  said(1, "C", "The ferry sank that night."),
  said(2, USER, "Did José see the ferry go down?"),
  said(3, "C", "He *lit the lamp* too late.", { thoughts: THOUGHT, heardBy: [] }),
  said(4, "M", "Nobody warned the ferry."),
  said(5, USER, "Where is he now?"),
];
const SECOND = { storyId: STORY_ID, branchId: "b-2" };

interface Options {
  messages?: Message[];
  memory?: MemoryVersion[];
  /** Whether another branch, "What if he lied", goes on from the player's first message. */
  isBranched?: boolean;
  route?: string;
}

async function setup({ messages = SAID, memory = [], isBranched = false, route }: Options = {}) {
  const services = createTestServices({ provider: createStepProvider() });
  const { storage } = services;
  await storage.characters.put(character({ id: "C", name: "Ada" }));
  await storage.characters.put(character({ id: "M", name: "Mara" }));
  await storage.personas.put(persona());
  await storage.stories.put(story({ cast: [{ characterId: "C" }, { characterId: "M" }] }));
  for (const item of messages) {
    // Saved in order, as a story is written.
    // oxlint-disable-next-line no-await-in-loop
    await storage.messages.put(item);
  }
  if (memory.length > 0) {
    await storage.memory.add(memory);
  }
  if (isBranched) {
    const settings = (await storage.stories.get(STORY_ID))!;
    await storage.branches.split(firstBranch(STORY_ID), {
      id: SECOND.branchId,
      name: "What if he lied",
      splitId: "a-002",
      settings,
      createdAt: 10,
    });
    await storage.messages.put(
      said(20, "C", "The ferry never sailed.", { branchId: SECOND.branchId, parentId: "a-002" }),
    );
  }
  renderScreen(
    <>
      <Address />
      <Routes>
        <Route path="/stories/:storyId" element={<StoryPage />} />
        <Route path="/stories/:storyId/branches/:branchId" element={<StoryPage />} />
      </Routes>
    </>,
    { services, route: route ?? `/stories/${STORY_ID}/branches/${FIRST_BRANCH_ID}` },
  );
  await screen.findByRole("log", { name: "The story so far" });
  return services;
}

function Address() {
  return <output aria-label="Address">{useLocation().pathname}</output>;
}

const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole("button", { name }));
const panel = () => within(screen.getByRole("complementary", { name: "Past" }));
const box = () => panel().getByRole("searchbox", { name: "Find what was said" });
const search = async (words: string) => {
  await userEvent.clear(box());
  await userEvent.type(box(), words);
};
const seenBy = async (name: string) => userEvent.click(panel().getByRole("radio", { name }));
const results = () =>
  panel()
    .queryAllByRole("listitem")
    .map((item) => within(item).getByRole("button").textContent);
const summary = () => panel().getByRole("status").textContent;
const row = (text: string) =>
  within(screen.getByRole("log", { name: "The story so far" }))
    .getByText(text)
    .closest("li");

/** Gives every message 100 pixels on a page that scrolls, which jsdom does not lay out. */
function layOut() {
  const page = document.documentElement;
  Object.defineProperty(page, "scrollHeight", { value: 5000, configurable: true });
  const rows = () => [...document.querySelectorAll("[data-message]")];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function measure(this: Element) {
    return new DOMRect(0, rows().indexOf(this) * 100 - page.scrollTop, 300, 100);
  });
  Element.prototype.scrollIntoView = function show(this: Element) {
    page.scrollTop = rows().indexOf(this) * 100;
  };
  vi.stubGlobal(
    "scrollTo",
    vi.fn(() => undefined),
  );
  return {
    scrollTo(top: number) {
      act(() => {
        page.scrollTop = top;
        window.dispatchEvent(new Event("scroll"));
      });
    },
    top: () => page.scrollTop,
  };
}

describe("finding words", () => {
  it("opens on the box, and lists what has every word, the newest first", async () => {
    await setup();
    await press("Search the past");

    expect(box()).toHaveFocus();
    expect(results()).toEqual([]);
    await search("FERRY the");

    await waitFor(() => {
      expect(results()).toEqual([
        expect.stringContaining("Nobody warned the ferry."),
        expect.stringContaining("Did José see the ferry go down?"),
        expect.stringContaining("The ferry sank that night."),
      ]);
    });
    expect(summary()).toBe("3 messages");
    expect(panel().getAllByText("ferry", { selector: "mark" })).toHaveLength(3);
  });

  it("finds words whatever their accents and the marks around them", async () => {
    await setup();
    await press("Search the past");

    await search("jose");
    await waitFor(() => {
      expect(results()).toEqual([expect.stringContaining("José")]);
    });
    await search("he lit the lamp");
    await waitFor(() => {
      expect(results()).toEqual([expect.stringContaining("He lit the lamp too late.")]);
    });
  });

  it("says when nothing has the words", async () => {
    await setup();
    await press("Search the past");
    await search("volcano");

    await waitFor(() => {
      expect(summary()).toBe("Nothing said in this story has these words.");
    });
  });

  it("lists from the start of the story when asked, and remembers that", async () => {
    await setup({ messages: Array.from({ length: 60 }, (_, at) => said(at + 1, "C", `Wave ${at + 1}.`)) });
    await press("Search the past");
    await search("wave");
    await waitFor(() => {
      expect(results()[0]).toContain("Wave 60.");
    });

    await press("Order: Newest first. Change it");
    expect(results()[0]).toContain("Wave 1.");
    expect(results().at(-1)).toContain("Wave 50.");
    await press("Close the past");
    await press("Search the past");
    expect(results()[0]).toContain("Wave 1.");
  });

  it("shows fifty at a time", async () => {
    await setup({ messages: Array.from({ length: 60 }, (_, at) => said(at + 1, "C", `Wave ${at + 1}.`)) });
    await press("Search the past");
    await search("wave");

    await waitFor(() => {
      expect(results()).toHaveLength(50);
    });
    expect(summary()).toBe("60 messages");
    await userEvent.click(panel().getByRole("button", { name: "Show more" }));
    expect(results()).toHaveLength(60);
    expect(panel().queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });

  it("lists the open branch first, then what only the others say, under their name", async () => {
    await setup({ isBranched: true });
    await press("Search the past");
    await search("ferry");

    const other = (await panel().findByRole("heading", { name: /^What if he lied/ })).closest("section")!;
    expect(within(other).getAllByRole("listitem")).toHaveLength(1);
    expect(results()).toEqual([
      expect.stringContaining("Nobody warned"),
      expect.stringContaining("Did José"),
      expect.stringContaining("The ferry sank"),
      expect.stringContaining("The ferry never sailed."),
    ]);
  });

  it("leaves out a version no branch shows", async () => {
    await setup({
      messages: [
        ...SAID,
        said(6, "C", "The ferry hid.", { parentId: "a-005" }),
        said(7, "C", "He hid.", { parentId: "a-005", versionOf: "a-006" }),
      ],
    });
    await press("Search the past");
    await search("ferry");
    await waitFor(() => {
      expect(results().length).toBeGreaterThan(0);
    });

    expect(results()).not.toContainEqual(expect.stringContaining("The ferry hid."));
  });
});

describe("as seen by", () => {
  it("lists what a character heard or said, with what they kept to themselves beside their own lines", async () => {
    await setup();
    await press("Search the past");
    await seenBy("Ada");

    expect(summary()).toBe("Ada heard or said all 5 messages in this story.");
    expect(panel().getByText("Afraid of the answer")).toBeVisible();
    expect(panel().getByText("To be believed")).toBeVisible();

    await seenBy("Mara");
    expect(summary()).toBe("Mara heard or said 4 of the 5 messages in this story.");
    expect(panel().queryByText("Afraid of the answer")).not.toBeInTheDocument();
  });

  it("goes through the open branch alone without a word to look for", async () => {
    await setup({ isBranched: true });
    await press("Search the past");
    await search("ferry");
    await panel().findByRole("heading", { name: /^What if he lied/ });
    await userEvent.clear(box());
    await seenBy("Ada");

    await waitFor(() => {
      expect(summary()).toBe("Ada heard or said all 5 messages in this story.");
    });
    expect(results()).not.toContainEqual(expect.stringContaining("never sailed"));
  });

  it("keeps the thoughts of others out of what the player finds", async () => {
    await setup();
    await press("Search the past");
    await search("lamp");
    await waitFor(() => {
      expect(results()).toHaveLength(1);
    });

    expect(panel().queryByText("Afraid of the answer")).not.toBeInTheDocument();
  });

  it("says when a character heard none of what has the words", async () => {
    await setup();
    await press("Search the past");
    await seenBy("Mara");
    await search("lamp");

    await waitFor(() => {
      expect(summary()).toBe("Mara never heard the only message with these words.");
    });
    expect(results()).toEqual([]);
  });
});

describe("going to a message and back", () => {
  it("opens the message, and leads back to where the reader was", async () => {
    await setup();
    await press("Search the past");
    await search("sank");
    const page = layOut();
    page.scrollTo(250);

    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));

    expect(row("The ferry sank that night.")).toHaveFocus();
    expect(page.top()).toBe(0);
    await press("Back to where you were");
    expect(page.top()).toBe(250);
    expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
  });

  it("leads back to the first place after several messages", async () => {
    await setup();
    await press("Search the past");
    await search("ferry");
    const page = layOut();
    page.scrollTo(250);

    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));
    page.scrollTo(0);
    await userEvent.click(panel().getByRole("button", { name: /Nobody warned/ }));
    await press("Back to where you were");

    expect(page.top()).toBe(250);
  });

  it("offers no way back to somebody who was at the end, which Latest leads to", async () => {
    await setup();
    await press("Search the past");
    await search("sank");

    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));

    expect(row("The ferry sank that night.")).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
  });

  it("opens a message in its own branch, keeping the search, and leads back to the first", async () => {
    await setup({ isBranched: true });
    await press("Search the past");
    await search("ferry");
    const page = layOut();
    page.scrollTo(250);

    await userEvent.click(await panel().findByRole("button", { name: /never sailed/ }));

    await waitFor(() => {
      expect(row("The ferry never sailed.")).toHaveFocus();
    });
    expect(screen.getByLabelText("Address")).toHaveTextContent(SECOND.branchId);
    expect(box()).toHaveValue("ferry");

    await press("Back to First branch");
    await waitFor(() => {
      expect(screen.getByLabelText("Address")).toHaveTextContent(FIRST_BRANCH_ID);
    });
    await screen.findByText("Where is he now?");
    expect(page.top()).toBe(250);
    expect(box()).toHaveValue("ferry");
  });

  it("stays at the message while the reader goes on looking", async () => {
    await setup();
    await press("Search the past");
    await search("sank");
    const page = layOut();
    page.scrollTo(5000);

    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));
    await search("lamp");

    expect(page.top()).toBe(0);
  });

  it("offers no way back once the player plays on", async () => {
    await setup();
    await press("Search the past");
    await search("sank");
    const page = layOut();
    page.scrollTo(250);
    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));
    expect(screen.getByRole("button", { name: "Back to where you were" })).toBeVisible();

    await userEvent.type(screen.getByRole("textbox", { name: "Your message" }), "Go on.");
    await press("Send");

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Back to where you were" })).not.toBeInTheDocument();
    });
  });

  it("makes way for the message on a narrow screen", async () => {
    setNarrow(true);
    await setup();
    await press("Search the past");
    await search("sank");
    await userEvent.click(await panel().findByRole("button", { name: /The ferry sank/ }));

    expect(screen.queryByRole("complementary", { name: "Past" })).not.toBeInTheDocument();
    expect(row("The ferry sank that night.")).toHaveFocus();
  });

  it("keeps what was looked for while the panel is closed", async () => {
    await setup();
    await press("Search the past");
    await search("lamp");
    await seenBy("Ada");
    await press("Close the past");
    expect(await screen.findByRole("button", { name: "Search the past" })).toHaveFocus();
    await press("Search the past");

    expect(box()).toHaveValue("lamp");
    expect(panel().getByRole("radio", { name: "Ada" })).toBeChecked();
  });
});

describe("from a memory to its message", () => {
  const stored = (entryId: string, overrides: Partial<MemoryVersion>) =>
    version({ id: `${entryId}-1`, entryId, afterMessageId: "a-005", embedding: undefined, ...overrides });

  it("leads to the message it comes from, and has no link for what the player wrote", async () => {
    await setup({
      memory: [
        stored("night", {
          entry: {
            kind: "episode",
            text: "The night of the ferry.",
            messageIds: ["a-002"],
            importance: 1,
            intensity: 1,
          },
        }),
        stored("guilt", { entry: { kind: "belief", text: "It was my fault.", episodeIds: ["night"] } }),
        stored("lamp", { afterMessageId: "a-003", entry: { kind: "fact", text: "The lamp was late." } }),
        stored("typed", { source: "user", entry: { kind: "fact", text: "Typed by hand." } }),
      ],
    });
    await press("Details");
    await userEvent.click(await screen.findByRole("radio", { name: "Ada" }));
    const details = within(await screen.findByRole("complementary", { name: "Inside Ada" }));
    await userEvent.click(details.getByRole("tab", { name: "Memory" }));
    const follow = async (label: string) =>
      userEvent.click(await details.findByRole("button", { name: `Show in the story: ${label}` }));

    await follow("The lamp was late.");
    expect(row("lit the lamp")).toHaveFocus();
    await follow("The night of the ferry.");
    expect(row("Did José see the ferry go down?")).toHaveFocus();
    await follow("The lamp was late.");
    await follow("It was my fault.");
    expect(row("Did José see the ferry go down?")).toHaveFocus();
    expect(details.getByText("Typed by hand.")).toBeInTheDocument();
    expect(details.queryByRole("button", { name: "Show in the story: Typed by hand." })).not.toBeInTheDocument();
  });
});
