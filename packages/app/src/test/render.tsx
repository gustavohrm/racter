import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import type { InitialEntry } from "react-router";

import type { AppServices } from "../services";
import { createTestServices, ServicesProvider } from "./services";

/**
 * Renders a screen the way the app does, inside the services and a router that starts at `route`.
 *
 * @returns Testing Library's result, and the services, so a test can read what the screen saved.
 */
export function renderScreen(
  ui: ReactNode,
  options: { route?: InitialEntry; services?: AppServices } = {},
): RenderResult & { services: AppServices } {
  const services = options.services ?? createTestServices();
  const result = render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[options.route ?? "/"]}>{ui}</MemoryRouter>
    </ServicesProvider>,
  );
  return { ...result, services };
}
