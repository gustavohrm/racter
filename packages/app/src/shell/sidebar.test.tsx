import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, expect, it, vi } from "vitest";

import { i18n } from "../i18n";
import { character, story } from "../storage/fixtures";
import { Sidebar } from "./sidebar";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

const RECENT = story({ id: "s-1", title: "Landfall" });
/** The sidebar keeps eight stories in reach, so the ninth is only under Stories. */
const STORIES = [RECENT, ...Array.from({ length: 8 }, (_, index) => story({ id: `s-${index + 2}`, title: "Other" }))];

it.each([
  ["/", "Stories"],
  ["/stories/new", "Stories"],
  ["/stories/s-1", "Landfall"],
  ["/stories/s-1/branches/b-1", "Landfall"],
  ["/stories/s-9/branches/b-1", "Stories"],
  ["/stories/s-9", "Stories"],
  ["/characters/c1/edit", "Characters"],
  ["/personas", "Personas"],
  ["/models", "Models"],
  ["/models/acme/lantern", "Models"],
  ["/settings", "Settings"],
])("says that %s is in %s, and in nothing else", (path, name) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar library={{ stories: STORIES, characters: [character()] } as never} onSearch={vi.fn()} />
    </MemoryRouter>,
  );

  const current = screen.getAllByRole("link").filter((link) => link.hasAttribute("aria-current"));
  expect(current).toHaveLength(1);
  expect(current[0]).toHaveTextContent(name);
});
