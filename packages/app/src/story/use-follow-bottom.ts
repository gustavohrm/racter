import { useEffect, useLayoutEffect, useRef } from "react";

/** How far from the end of the page still counts as being at the bottom, in pixels: a line of text, roughly. */
const BOTTOM_TOLERANCE = 80;

function pageScroller(): HTMLElement {
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : document.documentElement;
}

function isAtBottom(): boolean {
  const scroller = pageScroller();
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= BOTTOM_TOLERANCE;
}

/**
 * Keeps the page scrolled to the end of the story while a reply streams, but only for a reader who is already
 * there: scrolling up to reread something stops it, and scrolling back down starts it again.
 *
 * @param change - Anything that changes when the story grows, such as the messages and the streaming text. The
 * page follows after each change.
 * @returns `follow`, which makes the next change scroll to the end whatever the reader did, such as after
 * they send a message.
 */
export function useFollowBottom(change: unknown): { follow: () => void } {
  const isFollowing = useRef(true);

  useEffect(() => {
    function onScroll() {
      isFollowing.current = isAtBottom();
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useLayoutEffect(() => {
    if (isFollowing.current) {
      const scroller = pageScroller();
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [change]);

  return {
    follow() {
      isFollowing.current = true;
    },
  };
}
