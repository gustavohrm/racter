import { webStorageDriver } from "@codenhub/store";
import { useMemo } from "react";
import { BrowserRouter } from "react-router";

import { ConsentGate } from "./consent";
import { AppFrame } from "./shell/app-frame";
import { AppRoutes } from "./shell/routes";
import { Started } from "./shell/started";

/**
 * Racter: the age gate first, then the screens, routed in the browser.
 *
 * @remarks It starts what it needs itself, the interface's language, the error messages, and the theme, and
 * renders nothing until they are ready. It takes no configuration yet: a host will pass in its
 * implementations of the contracts, as docs/architecture.md#boundaries describes, when the first one is used.
 */
export function App() {
  const consentDriver = useMemo(() => webStorageDriver(), []);

  return (
    <Started>
      <ConsentGate driver={consentDriver}>
        <BrowserRouter>
          <AppFrame>
            <AppRoutes />
          </AppFrame>
        </BrowserRouter>
      </ConsentGate>
    </Started>
  );
}
