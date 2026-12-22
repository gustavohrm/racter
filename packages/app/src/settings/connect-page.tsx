import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";

import { browserSignInEnvironment, completeSignIn } from "../ai/oauth";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { requestPersistence, useServices } from "../services";
import type { ConnectResult } from "./connect-result";

/**
 * Where OpenRouter sends the user back to. It exchanges the code for a key, saves the key only once it
 * arrives, and hands the outcome to Settings.
 *
 * @remarks The code is removed from the address at once, and the verifier is deleted whatever happens, by
 * {@link completeSignIn}. The page runs the exchange once per visit, even where React runs effects twice.
 */
export function ConnectPage() {
  const t = useT();
  const navigate = useNavigate();
  const { storage, now } = useServices();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;

    const search = window.location.search;
    window.history.replaceState(window.history.state, "", window.location.pathname);

    async function finish() {
      let result: ConnectResult;
      try {
        const outcome = await completeSignIn({ search, environment: browserSignInEnvironment() });
        if (outcome.status === "key") {
          await storage.keys.put({ provider: "openrouter", key: outcome.key, addedAt: now() });
          void requestPersistence();
          result = { status: "saved" };
        } else {
          result = { status: "incomplete" };
        }
      } catch (error) {
        result = { status: "failed", message: toAppError(error).message };
      }
      void navigate("/settings", { replace: true, state: { connect: result } });
    }
    void finish();
  }, [navigate, now, storage]);

  return (
    <div className="page narrow-page">
      <title>{`${t("pages.connectOpenRouter.title")} · ${t("brand.name")}`}</title>
      <h1 className="page-title">{t("pages.connectOpenRouter.title")}</h1>
      <output>{t("connect.working")}</output>
    </div>
  );
}
