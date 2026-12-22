import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches now, and again whenever that changes.
 *
 * @remarks An environment without `matchMedia`, such as a test's, never matches.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== "function") {
        return () => {};
      }
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => {
        list.removeEventListener("change", notify);
      };
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
  );
}
