import { act, render } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { MemoryRouter, useNavigate } from "react-router";
import type { NavigateFunction } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import { useScrollMemory } from "./use-scroll-memory";

let go: NavigateFunction;
let pane: HTMLElement;

vi.mock("../ui/scroller", () => ({ scrollerOf: (element: HTMLElement) => element }));

function Harness() {
  const element = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  useScrollMemory(element);
  return <div ref={element} data-testid="pane" />;
}

beforeEach(() => {
  const { getByTestId } = render(
    <MemoryRouter initialEntries={["/models"]}>
      <Harness />
    </MemoryRouter>,
  );
  pane = getByTestId("pane");
});

function scrollTo(top: number) {
  pane.scrollTop = top;
  pane.dispatchEvent(new Event("scroll"));
}

it("starts another screen at its top, and goes back to where the last one was left", async () => {
  scrollTo(300);

  await act(() => go("/models/acme/lantern"));
  expect(pane.scrollTop).toBe(0);

  await act(() => go(-1));
  expect(pane.scrollTop).toBe(300);
});

it("stays where it is when a filter goes into the address, and remembers that place", async () => {
  scrollTo(300);

  await act(() => go("/models?only=roleplay", { replace: true }));
  expect(pane.scrollTop).toBe(300);

  await act(() => go("/models/acme/lantern"));
  await act(() => go(-1));
  expect(pane.scrollTop).toBe(300);
});

it("starts at the top when a redirect leads to another screen", async () => {
  scrollTo(300);

  await act(() => go("/settings", { replace: true }));

  expect(pane.scrollTop).toBe(0);
});
