import { Route, Routes, useLocation } from "react-router";

import { ScreenErrorBoundary } from "../errors";
import { useT } from "../i18n";
import { NotFoundPage } from "./not-found-page";
import { PlaceholderPage } from "./placeholder-page";

/** The screens, by address, inside a boundary that shows a safe message when one throws. */
export function AppRoutes() {
  const t = useT();
  const { pathname } = useLocation();

  return (
    <ScreenErrorBoundary resetKeys={[pathname]}>
      <Routes>
        <Route path="/" element={<PlaceholderPage title={t("pages.home.title")} />} />
        <Route path="/stories/:storyId" element={<PlaceholderPage title={t("pages.story.title")} />} />
        <Route path="/characters" element={<PlaceholderPage title={t("pages.characters.title")} />} />
        <Route path="/characters/new" element={<PlaceholderPage title={t("pages.newCharacter.title")} />} />
        <Route path="/characters/:characterId" element={<PlaceholderPage title={t("pages.character.title")} />} />
        <Route path="/personas" element={<PlaceholderPage title={t("pages.personas.title")} />} />
        <Route path="/settings" element={<PlaceholderPage title={t("pages.settings.title")} />} />
        <Route path="/connect/openrouter" element={<PlaceholderPage title={t("pages.connectOpenRouter.title")} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ScreenErrorBoundary>
  );
}
