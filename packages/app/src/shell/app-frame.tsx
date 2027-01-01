import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { useT } from "../i18n";
import { CommandPalette } from "./command-palette";
import { Sidebar } from "./sidebar";
import { useLibrary } from "./use-library";
import { useScrollMemory } from "./use-scroll-memory";

const MAIN_ID = "main";

/** Whether the pressed keys are Ctrl+K, or Command+K on a Mac. */
function opensPalette(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";
}

/** The sidebar, which is a row of tabs on a phone, around the screen, and the palette that jumps to any of it. */
export function AppFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const isPlaying = /^\/stories\/(?!new$)[^/]+(\/branches\/[^/]+)?$/.test(pathname);
  // Read once for both, so the palette has the stories before the first letter is typed in it.
  const library = useLibrary();
  useScrollMemory(main);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (opensPalette(event)) {
        event.preventDefault();
        setIsPaletteOpen((current) => !current);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const closePalette = useCallback(() => {
    setIsPaletteOpen(false);
  }, []);

  return (
    <div className="frame" data-playing={isPlaying ? "" : undefined}>
      <a href={`#${MAIN_ID}`} className="btn skip-link">
        {t("frame.skipToContent")}
      </a>
      <Sidebar
        library={library}
        onSearch={() => {
          setIsPaletteOpen(true);
        }}
      />
      <main id={MAIN_ID} ref={main} tabIndex={-1} className="pane" data-path={pathname}>
        {children}
      </main>
      {isPaletteOpen ? <CommandPalette library={library} onClose={closePalette} /> : null}
    </div>
  );
}
