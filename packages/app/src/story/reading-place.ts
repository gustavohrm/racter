import { scrollerOf } from "../ui/scroller";

/** Where somebody was reading: a message, and how far from the top of the view it stood, in pixels. */
export interface Place {
  messageId: string;
  offset: number;
}

/** Where a link to a message took the reader from. */
export interface WayBack {
  /** Set when that was in another branch. */
  branchId?: string;
  /** Left out when they were at the end, where a branch opens. */
  place?: Place;
}

/*
 * A place is kept by message and not by how far down the page it is: a panel that opens beside the story makes its
 * lines shorter, and everything above moves.
 */

const ROWS = "[data-message]";

function topOf(area: HTMLElement): number {
  return scrollerOf(area) === area ? area.getBoundingClientRect().top : 0;
}

/** The first message in view, or nothing while there is none. */
export function readPlace(area: HTMLElement | null): Place | undefined {
  if (!area) {
    return undefined;
  }
  const top = topOf(area);
  for (const row of area.querySelectorAll<HTMLElement>(ROWS)) {
    const box = row.getBoundingClientRect();
    if (box.bottom > top) {
      return { messageId: row.dataset["message"]!, offset: box.top - top };
    }
  }
  return undefined;
}

/** Scrolls back to a place, and says whether its message is still there. */
export function returnToPlace(area: HTMLElement | null, { messageId, offset }: Place): boolean {
  const row = area?.querySelector<HTMLElement>(`[data-message="${CSS.escape(messageId)}"]`);
  if (!area || !row) {
    return false;
  }
  scrollerOf(area).scrollTop += row.getBoundingClientRect().top - topOf(area) - offset;
  return true;
}
