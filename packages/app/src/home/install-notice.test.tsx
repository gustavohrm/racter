import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../i18n";
import { character, story } from "../storage/fixtures";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { HomePage } from "./home-page";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const FRESH = "Add Racter to your Home Screen first";
const MOVING = "This browser can delete what you made here";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

beforeEach(() => {
  device(IPHONE);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function device(userAgent: string, more: { maxTouchPoints?: number; standalone?: boolean } = {}) {
  vi.stubGlobal(
    "navigator",
    Object.create(navigator, {
      userAgent: { value: userAgent },
      maxTouchPoints: { value: more.maxTouchPoints ?? 5 },
      standalone: { value: more.standalone },
    }),
  );
}

async function openHome(services = createTestServices()) {
  renderScreen(<HomePage />, { services });
  await screen.findByRole("list", { name: /Your stories|Before your first story/ });
}

describe("who is told", () => {
  it.each([
    ["an iPhone", IPHONE, 5, true],
    ["an iPad, which says it is a Mac", MAC, 5, true],
    ["a Mac", MAC, 0, false],
    ["an Android phone", ANDROID, 5, false],
  ])("%s", async (_, userAgent, maxTouchPoints, isTold) => {
    device(userAgent, { maxTouchPoints });
    await openHome();

    expect(screen.queryAllByRole("heading", { name: FRESH })).toHaveLength(isTold ? 1 : 0);
  });

  it("nobody who opened Racter from the Home Screen", async () => {
    device(IPHONE, { standalone: true });
    await openHome();

    expect(screen.queryByText(FRESH)).not.toBeInTheDocument();
  });

  it("nobody in a window without a browser around it", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      addEventListener: vi.fn<() => void>(),
      removeEventListener: vi.fn<() => void>(),
    }));
    await openHome();

    expect(screen.queryByText(FRESH)).not.toBeInTheDocument();
  });
});

it("says it above the first steps while there is nothing to move", async () => {
  await openHome();

  const steps = screen.getByRole("list", { name: "Before your first story" });
  const notice = screen.getByRole("region", { name: FRESH });
  expect(notice.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(notice).toHaveTextContent(/Share.*Add to Home Screen/);
  expect(screen.queryByText(MOVING)).not.toBeInTheDocument();
});

it.each(["only a story", "only a character"])(
  "tells somebody with %s how to move, folded until asked",
  async (what) => {
    const services = createTestServices();
    await (what === "only a story"
      ? services.storage.stories.put(story())
      : services.storage.characters.put(character()));
    await openHome(services);

    expect(screen.queryByText(FRESH)).not.toBeInTheDocument();
    const steps = screen.getByRole("list", { name: "How to move to the Home Screen", hidden: true });
    expect(steps).not.toBeVisible();

    await userEvent.click(screen.getByText(MOVING));

    expect(steps).toBeVisible();
    expect([...steps.children].map((step) => step.textContent)).toEqual([
      expect.stringMatching(/export everything/),
      expect.stringMatching(/Add to Home Screen/),
      expect.stringMatching(/import the file/),
    ]);
    expect(steps).toHaveTextContent(/key is never in the file/);
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings");
  },
);
