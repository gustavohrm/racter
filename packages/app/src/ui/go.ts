import { useCallback } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router";
import type { NavigateOptions, To } from "react-router";

/** The longest a change of screen waits for the next screen's data before it shows what it has. */
const SETTLE_LIMIT_MS = 300;
const NAME = "portrait";
/** How many changes are under way: a second one can start before the first has finished. */
let changing = 0;

/**
 * Whether the page shows the screen its address names, with nothing on it still loading.
 *
 * @remarks The router puts a new address on the page in a render of its own, later than the call that asked for it,
 * so `main` says which one it shows.
 */
function isSettled(): boolean {
  const main = document.querySelector<HTMLElement>("main");
  return main?.dataset["path"] === window.location.pathname && !main.querySelector("[data-loading]");
}

/** Waits for that, but not for long. Timers, because no frame is drawn while a transition waits. */
async function settle(): Promise<void> {
  const deadline = performance.now() + SETTLE_LIMIT_MS;
  while (!isSettled() && performance.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop -- each look follows the last one.
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

/** The largest portrait of the character on the screen now, which is where the eye expects one to land. */
function portraitOf(characterId: string | null | undefined): HTMLElement | undefined {
  if (!characterId) {
    return undefined;
  }
  const area = (element: HTMLElement) => element.clientWidth * element.clientHeight;
  return [...document.querySelectorAll<HTMLElement>(`main [data-portrait="${CSS.escape(characterId)}"]`)]
    .filter((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    })
    .sort((a, b) => area(b) - area(a))[0];
}

/**
 * Changes the screen, carrying the portrait of the character it is about from where it was to where it goes.
 *
 * @param change - Puts the next screen on the page, synchronously.
 * @param from - The portrait that was pressed, if one was.
 *
 * @remarks
 * Only one portrait has a transition name at a time, given here and taken away after, because the same character
 * can be on a screen several times and the browser refuses two elements with one name. A browser without view
 * transitions, or a reader who asked for less motion, gets the next screen at once.
 */
export function changeScreen(change: () => void, from?: HTMLElement | null): void {
  const isStill =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition !== "function" || isStill) {
    change();
    return;
  }
  const source = from ?? document.querySelector<HTMLElement>("main [data-subject]");
  void travel(change, source);
}

async function travel(change: () => void, source: HTMLElement | null): Promise<void> {
  let target: HTMLElement | undefined;
  source?.style.setProperty("view-transition-name", NAME);
  changing += 1;
  document.documentElement.dataset["changing"] = "";
  const transition = document.startViewTransition(async () => {
    flushSync(change);
    await settle();
    source?.style.removeProperty("view-transition-name");
    target = portraitOf(source?.dataset["portrait"]);
    target?.style.setProperty("view-transition-name", NAME);
  });
  // One that another cuts short rejects both of these, and there is nothing to do about it.
  await Promise.allSettled([transition.ready, transition.finished]);
  target?.style.removeProperty("view-transition-name");
  changing -= 1;
  if (changing === 0) {
    delete document.documentElement.dataset["changing"];
  }
}

/** Navigates as {@link changeScreen} does. */
export function useGo(): (to: To, options?: NavigateOptions) => void {
  const navigate = useNavigate();
  return useCallback(
    (to, options) => {
      changeScreen(() => void navigate(to, options));
    },
    [navigate],
  );
}
