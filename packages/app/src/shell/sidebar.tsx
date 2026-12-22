import { NavLink, useLocation } from "react-router";

import { Lockup } from "../brand/lockup";
import { useT } from "../i18n";
import { Avatar } from "../ui/avatar";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { shortcutLabel } from "./shortcut";
import type { Library } from "./use-library";

const LINKS = [
  { to: "/", icon: "ic-phosphor-books", label: "frame.nav.home" },
  { to: "/characters", icon: "ic-phosphor-users", label: "frame.nav.characters" },
  { to: "/personas", icon: "ic-phosphor-user-circle", label: "frame.nav.personas" },
  { to: "/settings", icon: "ic-phosphor-gear", label: "frame.nav.settings" },
] as const;

/** The most recent stories the sidebar keeps in reach; Stories has the rest. */
const RECENT_MAX = 8;

/**
 * The way around the app: the name with the search and a new story beside it, the four places, and the stories played
 * last.
 *
 * @remarks On a phone only the four places show, as a row of tabs under the thumb, and `styles/shell.css` hides
 * them while a story plays.
 */
export function Sidebar({ library, onSearch }: { library: Library | undefined; onSearch: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const characters = new Map(library?.characters.map((character) => [character.id, character]));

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
        <Link to="/stories/new" className="icon-btn side-new" aria-label={t("home.new")} data-tip={t("home.new")}>
          <i className="ic-phosphor-note-pencil" aria-hidden="true" />
        </Link>
      </div>
      <nav aria-label={t("frame.navLabel")} className="sidebar-nav">
        <ul>
          {LINKS.map(({ to, icon, label }) => (
            <li key={to}>
              <NavLink to={to} end={to === "/"} className="side-row">
                <i className={icon} aria-hidden="true" />
                <span>{t(label)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {library && library.stories.length > 0 ? (
        <section className="sidebar-recent" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="side-caption">
            {t("frame.recent")}
          </h2>
          <ul>
            {library.stories.slice(0, RECENT_MAX).map((story) => {
              const character = characters.get(story.characterId);
              const name = character?.name ?? t("home.unknownCharacter");
              const to = `/stories/${story.id}`;
              return (
                <li key={story.id}>
                  <Link to={to} className="side-row" aria-current={pathname === to ? "page" : undefined}>
                    <Avatar picture={character?.picture} name={name} size="xs" />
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
