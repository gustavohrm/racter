import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ThemeSwitch } from "../shell/theme-switch";
import { Avatar } from "../ui/avatar";
import { Glyph, HUES } from "../ui/glyph";
import { Link } from "../ui/link";
import { SheetGroup } from "../ui/sheet";
import { readConnectResult } from "./connect-result";
import { KeySection } from "./key-section";
import { SavedNotice } from "./saved-notice";
import { StorageNotice } from "./storage-notice";

/** Settings: the provider key, who plays by default, the look, and where everything is stored. */
export function SettingsPage({ redirect }: { redirect?: (url: string) => void }) {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const [connect] = useState(() => readConnectResult(location.state));
  const [imports, setImports] = useState(0);

  // The result is told once; reloading the page must not tell it again.
  useEffect(() => {
    if (connect) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [connect, location.pathname, navigate]);

  return (
    <div className="page narrow-page settings">
      <title>{`${t("pages.settings.title")} · ${t("brand.name")}`}</title>
      <div className="page-head">
        <h1 className="page-title">{t("pages.settings.title")}</h1>
      </div>

      {connect?.status === "saved" ? <SavedNotice text={t("settings.connectResult.saved")} /> : null}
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

      <SheetGroup id="look-heading" title={t("settings.look.heading")}>
        <div className="sheet sheet-pad">
          <ThemeSwitch />
        </div>
      </SheetGroup>

      <SheetGroup id="personas-heading" title={t("settings.personas.heading")}>
        <div className="sheet">
          {/* An import can bring the first default persona, so it is read again after each. */}
          <DefaultPersona key={imports} />
        </div>
      </SheetGroup>

      <StorageNotice
        onImport={() => {
          setImports((count) => count + 1);
        }}
      />
    </div>
  );
}

/** Who new stories are played as, leading to the page that changes it. */
function DefaultPersona() {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(async () => (await storage.personas.list()).find((one) => one.isDefault), [storage]);
  const [persona] = useResource(load);
  const current = persona.status === "ready" ? persona.value : undefined;

  return (
    <Link className="sheet-row" to="/personas">
      {current ? (
        <Avatar picture={current.picture} hue={current.hue} name={current.name} size="sm" />
      ) : (
        <Glyph icon="ic-phosphor-duotone-user-circle" hue={HUES.self} />
      )}
      <span className="sheet-text">
        <span className="sheet-name">{current?.name ?? t("settings.personas.none")}</span>
        <span className="sheet-note">{current ? t("settings.personas.default") : t("settings.personas.body")}</span>
      </span>
      <i className="ic-phosphor-caret-right" aria-hidden="true" />
    </Link>
  );
}
