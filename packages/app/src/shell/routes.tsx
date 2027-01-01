import { Route, Routes, useLocation } from "react-router";

import { CharacterEditorPage, CharacterPage, CharactersPage } from "../characters";
import { ScreenErrorBoundary } from "../errors";
import { HomePage } from "../home";
import { ModelPage, ModelsPage } from "../models";
import { NewStoryPage } from "../new-story";
import { PersonasPage } from "../personas";
import { ConnectPage, SettingsPage } from "../settings";
import { StoryPage } from "../story";
import { NotFoundPage } from "./not-found-page";

/** The screens, by address, inside a boundary that shows a safe message when one throws. */
export function AppRoutes() {
  const { pathname } = useLocation();

  return (
    <ScreenErrorBoundary resetKeys={[pathname]}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/stories/new" element={<NewStoryPage />} />
        <Route path="/stories/:storyId" element={<StoryPage />} />
        <Route path="/stories/:storyId/branches/:branchId" element={<StoryPage />} />
        <Route path="/characters" element={<CharactersPage />} />
        <Route path="/characters/new" element={<CharacterEditorPage />} />
        <Route path="/characters/:characterId" element={<CharacterPage />} />
        <Route path="/characters/:characterId/edit" element={<CharacterEditorPage />} />
        <Route path="/personas" element={<PersonasPage />} />
        <Route path="/models" element={<ModelsPage />} />
        {/* A model's id has a slash in it, so its page takes the rest of the address. */}
        <Route path="/models/*" element={<ModelPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/connect/openrouter" element={<ConnectPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ScreenErrorBoundary>
  );
}
