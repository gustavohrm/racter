import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import { useT } from "../i18n";
import { readConnectResult } from "./connect-result";
import { KeySection } from "./key-section";
import { StorageNotice } from "./storage-notice";

/** Settings: the provider key, a way to the personas, and where everything is stored. */
export function SettingsPage({ redirect }: { redirect?: (url: string) => void }) {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const [connect] = useState(() => readConnectResult(location.state));

  // The result is told once; reloading the page must not tell it again.
  useEffect(() => {
    if (connect) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [connect, location.pathname, navigate]);

  return (
    <div className="stack">
      <title>{`${t("pages.settings.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("pages.settings.title")}</h1>

      {connect?.status === "saved" ? <output className="alert">{t("settings.connectResult.saved")}</output> : null}
      {connect?.status === "incomplete" ? (
        <div role="alert" className="alert destructive">
          {t("settings.connectResult.incomplete")}
        </div>
      ) : null}
      {connect?.status === "failed" ? (
        <div role="alert" className="alert destructive">
          {t("settings.connectResult.failed", { message: connect.message })}
        </div>
      ) : null}

      <KeySection redirect={redirect} />

      <section className="stack tight" aria-labelledby="personas-heading">
        <h2 id="personas-heading" className="text-title-sm">
          {t("settings.personas.heading")}
        </h2>
        <p>{t("settings.personas.body")}</p>
        <div>
          <Link className="btn" to="/personas">
            {t("settings.personas.link")}
          </Link>
        </div>
      </section>

      <StorageNotice />
    </div>
  );
}
