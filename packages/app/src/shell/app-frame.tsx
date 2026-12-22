import type { ReactNode } from "react";
import { NavLink } from "react-router";

import { Mark } from "../brand/mark";
import { useT } from "../i18n";
import { ThemeSwitch } from "./theme-switch";

const MAIN_ID = "main";

const LINKS = [
  { to: "/", icon: "ic-phosphor-house", label: "frame.nav.home" },
  { to: "/characters", icon: "ic-phosphor-users", label: "frame.nav.characters" },
  { to: "/personas", icon: "ic-phosphor-user-circle", label: "frame.nav.personas" },
  { to: "/settings", icon: "ic-phosphor-gear", label: "frame.nav.settings" },
] as const;

/** The header, with the wordmark and the navigation, around the screen. */
export function AppFrame({ children }: { children: ReactNode }) {
  const t = useT();

  return (
    <div className="flex min-h-dvh flex-col">
      <a href={`#${MAIN_ID}`} className="btn sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
        {t("frame.skipToContent")}
      </a>
      <header className="border-border border-b">
        <div className="section-content cluster between px-4 py-2">
          <NavLink to="/" className="cluster tight text-label-lg">
            <Mark className="size-8" />
            <span>{t("brand.name")}</span>
          </NavLink>
          <nav aria-label={t("frame.navLabel")}>
            <ul className="cluster tight">
              {LINKS.map(({ to, icon, label }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={to === "/"}
                    className={({ isActive }) => `btn sm ${isActive ? "soft" : "ghost"}`}
                  >
                    <i className={icon} aria-hidden="true" />
                    {t(label)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeSwitch />
        </div>
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="section-content flex-1 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
