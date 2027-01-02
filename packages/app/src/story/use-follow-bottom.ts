import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { scrollerOf } from "../ui/scroller";

/** How far from the end still counts as being at the bottom, in pixels: a line of text, roughly. */
const BOTTOM_TOLERANCE = 80;
/** How far from the end the way back is worth offering, in pixels: about half a screen. */
const AWAY = 480;

/**
 * Keeps the story scrolled to its end while a reply streams, but only for a reader who is already there:
 * scrolling up to reread something stops it, and scrolling back down starts it again.
 *
 * @param change - Anything that changes when the story grows, such as the messages and the streaming text. The
 * story follows after each change.
 * @param area - What scrolls on a wide screen. On a phone the page does.
 * @param startsElsewhere - Whether the reader arrives at another place than the end.
 * @returns `follow`, which makes the next change scroll to the end whatever the reader did, such as after they
 * send a message; `stay`, which stops that for a reader about to be taken somewhere else; `isAway`, whether the
 * reader is far from the end; and `jump`, which goes there.
 */
export function useFollowBottom(
  change: unknown,
  area: RefObject<HTMLElement | null>,
  startsElsewhere = false,
): { follow: () => void; stay: () => void; isAway: boolean; jump: () => void } {
  const isFollowing = useRef(!startsElsewhere);
  const [isAway, setIsAway] = useState(false);

  useEffect(() => {
    function onScroll() {
      const scroller = scrollerOf(area.current);
      const left = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      isFollowing.current = left <= BOTTOM_TOLERANCE;
      setIsAway(left > AWAY);
    }
    // Captured, because the event of an element that scrolls does not bubble.
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [area]);

  useLayoutEffect(() => {
    if (isFollowing.current) {
      const scroller = scrollerOf(area.current);
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [change, area]);

  return {
    follow() {
      isFollowing.current = true;
    },
    stay() {
      isFollowing.current = false;
    },
    isAway,
    jump() {
      const scroller = scrollerOf(area.current);
      const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: isStill ? "auto" : "smooth" });
    },
  };
}
