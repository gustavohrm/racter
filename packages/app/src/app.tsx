import { webStorageDriver } from "@codenhub/store";
import { useMemo } from "react";
import { BrowserRouter } from "react-router";

import { ConsentGate } from "./consent";
import { ServicesProvider } from "./services";
import type { AppServices } from "./services";
import { AppFrame } from "./shell/app-frame";
import { AppRoutes } from "./shell/routes";
import { Started } from "./shell/started";

/**
 * Racter: the age gate first, then the screens, routed in the browser.
 *
 * @remarks It starts what it needs itself, the interface's language, the error messages, and the theme, and
 * renders nothing until they are ready. The host passes in its implementations of the contracts, as
 * docs/architecture.md#boundaries describes, and every screen reaches them through `useServices`.
 *
 * @param props - The host's services.
 */
export function App({ services }: { services: AppServices }) {
  const consentDriver = useMemo(() => webStorageDriver(), []);

  return (
    <Started>
      <ConsentGate driver={consentDriver}>
        <ServicesProvider services={services}>
          <BrowserRouter>
            <AppFrame>
              <AppRoutes />
            </AppFrame>
          </BrowserRouter>
        </ServicesProvider>
      </ConsentGate>
    </Started>
  );
}
