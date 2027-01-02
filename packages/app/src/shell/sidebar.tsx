import { useLocation } from "react-router";

import { Lockup } from "../brand/lockup";
import { useT } from "../i18n";
import { nameCast } from "../stories/story-labels";
import { Avatar } from "../ui/avatar";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { shortcutLabel } from "./shortcut";
import type { Library } from "./use-library";

const LINKS = [
  { to: "/", icon: "ic-phosphor-books", label: "frame.nav.home" },
  { to: "/characters", icon: "ic-phosphor-users", label: "frame.nav.characters" },
  { to: "/personas", icon: "ic-phosphor-user-circle", label: "frame.nav.personas" },
  { to: "/models", icon: "ic-phosphor-cpu", label: "frame.nav.models" },
  { to: "/settings", icon: "ic-phosphor-gear", label: "frame.nav.settings" },
] as const;

/** The most recent stories the sidebar keeps in reach; Stories has the rest. */
const RECENT_MAX = 8;

/**
 * The way around the app: the name with the search and a new story beside it, the five places, and the stories played
 * last.
 *
 * @remarks On a phone only the five places show, as a row of tabs under the thumb, and `styles/shell.css` hides
 * them while a story plays.
 */
export function Sidebar({ library, onSearch }: { library: Library | undefined; onSearch: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const recent = library?.stories.slice(0, RECENT_MAX) ?? [];
  const characters = new Map(library?.characters.map((character) => [character.id, character]));

  // Every screen is part of one of the five places. A story is under Stories, unless its own row below says so.
  function isAt(to: string): boolean {
    if (to !== "/") {
      return pathname === to || pathname.startsWith(`${to}/`);
    }
    return pathname === "/" || (pathname.startsWith("/stories/") && !recent.some(({ id }) => isPlaying(id)));
  }

  /** Whether a story is on the screen, in any of its branches. */
  function isPlaying(storyId: string): boolean {
    return pathname === `/stories/${storyId}` || pathname.startsWith(`/stories/${storyId}/`);
  }

  return (
    <header className="sidebar">
      <div className="sidebar-head">
        <Link to="/" className="sidebar-brand" aria-label={t("brand.name")}>
          <Lockup />
        </Link>
        <IconButton
          icon="ic-phosphor-magnifying-glass"
          label={t("frame.search")}
          tip={`${t("frame.search")} ${shortcutLabel()}`}
          onClick={onSearch}
        />
        <Link to="/stories/new" className="icon-btn" aria-label={t("home.new")} data-tip={t("home.new")}>
          <i className="ic-phosphor-note-pencil" aria-hidden="true" />
        </Link>
      </div>
      <nav aria-label={t("frame.navLabel")} className="sidebar-nav">
        <ul>
          {LINKS.map(({ to, icon, label }) => (
            <li key={to}>
              <Link to={to} className="side-row" aria-current={isAt(to) ? "page" : undefined}>
                <i className={icon} aria-hidden="true" />
                <span>{t(label)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {recent.length > 0 ? (
        <section className="sidebar-recent" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="side-caption">
            {t("frame.recent")}
          </h2>
          <ul>
            {recent.map((story) => {
              const character = characters.get(story.cast[0]!.characterId);
              const name = nameCast(story, library?.characters ?? []);
              return (
                <li key={story.id}>
                  <Link
                    to={`/stories/${story.id}`}
                    className="side-row"
                    aria-current={isPlaying(story.id) ? "page" : undefined}
                  >
                    <Avatar picture={character?.picture} hue={character?.hue} name={name} size="xs" />
                    <span className="side-label">{story.title || name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </header>
  );
}
