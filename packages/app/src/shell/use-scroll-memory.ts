import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { useLocation, useNavigationType } from "react-router";

import { scrollerOf } from "../ui/scroller";

/** How long a screen gets to load what it shows before going back stops waiting for the old place to exist. */
const RESTORE_LIMIT_MS = 600;

/**
 * Starts each screen at its top, and a screen returned to with Back where it was left.
 *
 * @param pane - What scrolls on a wide screen. On a phone the page does.
 *
 * @remarks The router's own scroll restoration needs its data mode, and the pane is one element that stays while
 * the screens in it change, so it would keep the last screen's position.
 */
export function useScrollMemory(pane: RefObject<HTMLElement | null>): void {
  const { key, pathname } = useLocation();
  const kind = useNavigationType();
  const places = useRef(new Map<string, number>());
  const last = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    const element = pane.current;
    if (!element) {
      return;
    }
    const known = places.current;
    const scroller = scrollerOf(element);
    // A screen that keeps a filter in its address is still the same screen, wherever it is scrolled to.
    const isSame = kind === "REPLACE" && last.current === pathname;
    last.current = pathname;
    const wanted = isSame ? scroller.scrollTop : kind === "POP" ? (known.get(key) ?? 0) : 0;
    scroller.scrollTop = wanted;
    const started = performance.now();
    const retry =
      wanted > 0 && !isSame
        ? setInterval(() => {
            scroller.scrollTop = wanted;
            if (scroller.scrollTop >= wanted - 1 || performance.now() - started > RESTORE_LIMIT_MS) {
              clearInterval(retry);
            }
          }, 30)
        : undefined;

    function remember() {
      known.set(key, scrollerOf(element!).scrollTop);
    }
    if (isSame) {
      remember();
    }
    window.addEventListener("scroll", remember, { capture: true, passive: true });
    return () => {
      clearInterval(retry);
      window.removeEventListener("scroll", remember, { capture: true });
    };
  }, [key, kind, pane, pathname]);
}
