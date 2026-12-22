/**
 * What scrolls when `element`'s content is longer than the screen: the element itself where the layout gives it a
 * height of its own, as it does on a wide screen, and the page where it does not, as on a phone.
 */
export function scrollerOf(element: HTMLElement | null): HTMLElement {
  if (element && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
    return element;
  }
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : document.documentElement;
}
