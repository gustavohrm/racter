import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "./app";
import { createTestServices } from "./test/services";

const CONSENT_KEY = "racter:consent:acceptance";

function acceptBefore() {
  localStorage.setItem(CONSENT_KEY, JSON.stringify({ acceptedAt: 1 }));
}

function renderAt(path: string) {
  acceptBefore();
  window.history.pushState(null, "", path);
  return render(<App services={createTestServices()} />);
}

describe("the app on first use", () => {
  it("shows the age gate before any other screen", async () => {
    render(<App services={createTestServices()} />);

    expect(await screen.findByRole("heading", { name: "Before you start" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Stories" })).not.toBeInTheDocument();
  });

  it("opens the home screen after the user accepts", async () => {
    render(<App services={createTestServices()} />);
    await userEvent.click(await screen.findByRole("button", { name: /accept/ }));

    expect(await screen.findByRole("heading", { name: "Stories" })).toBeInTheDocument();
  });

  it("keeps the acceptance in the browser's localStorage", async () => {
    render(<App services={createTestServices()} />);
    await userEvent.click(await screen.findByRole("button", { name: /accept/ }));
    await screen.findByRole("heading", { name: "Stories" });

    expect(Object.keys(localStorage)).toEqual([CONSENT_KEY]);
  });
});

describe("the screens", () => {
  it.each([
    ["/", "Stories"],
    ["/stories/s1", "This story is not here"],
    ["/characters", "Characters"],
    ["/characters/new", "New character"],
    ["/characters/c1", "Character not found"],
    ["/personas", "Personas"],
    ["/settings", "Settings"],
    ["/connect/openrouter", "Connecting to OpenRouter"],
  ])("opens %s with its title", async (path, title) => {
    renderAt(path);

    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it("titles the page, so the tab says where the user is", async () => {
    renderAt("/personas");
    await screen.findByRole("heading", { name: "Personas" });

    expect(document.title).toBe("Personas · Racter");
  });

  it("says so, and offers the way home, at an address nothing claims", async () => {
    renderAt("/nowhere/at/all");

    expect(await screen.findByRole("heading", { name: "Nothing lives at this address" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
  });
});

describe("the frame", () => {
  it("has a banner, a labelled navigation, and a main region", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Stories" });

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("links to the stories, characters, personas, models, and settings", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Stories" });
    const nav = within(screen.getByRole("navigation", { name: "Main" }));

    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Stories",
      "Characters",
      "Personas",
      "Models",
      "Settings",
    ]);
  });

  it("goes to a screen when its link is followed, and marks the link as the current page", async () => {
    renderAt("/");
    await userEvent.click(await screen.findByRole("link", { name: "Characters" }));

    expect(await screen.findByRole("heading", { name: "Characters", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Characters" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Stories" })).not.toHaveAttribute("aria-current");
  });

  it("makes the skip link the first stop for the keyboard", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Stories" });

    await userEvent.tab();

    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  });

  it("opens the palette on Ctrl+K, and goes where the first match leads on Enter", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Stories" });

    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByRole("combobox"), "sett{Enter}");

    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the palette on Escape, and says so when nothing matches", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Stories" });

    await userEvent.click(screen.getByRole("button", { name: /Search/ }));
    await userEvent.type(await screen.findByRole("combobox"), "zzz");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText(/Nothing by that name/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("returns to the wordmark's home from any screen", async () => {
    renderAt("/settings");
    await userEvent.click(await screen.findByRole("link", { name: "Racter" }));

    expect(await screen.findByRole("heading", { name: "Stories" })).toBeInTheDocument();
  });
});
