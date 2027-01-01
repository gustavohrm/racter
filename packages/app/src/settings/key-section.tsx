import { useCallback, useState } from "react";
import type { FormEvent } from "react";

import { beginSignIn, browserSignInEnvironment } from "../ai/oauth";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { requestPersistence, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { ConnectArt } from "../ui/art";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { Glyph, HUES } from "../ui/glyph";
import { IconButton } from "../ui/icon-button";
import { Loading } from "../ui/loading";
import { SheetGroup, SheetRow, State } from "../ui/sheet";
import { maskKey } from "./mask-key";
import { SavedNotice } from "./saved-notice";

type Notice = { kind: "saved" } | { kind: "no-credit" } | { kind: "removed" } | { kind: "problem"; message: string };

/**
 * The provider key: connect with OpenRouter, paste a key, replace it, or remove it.
 *
 * @param props - `redirect` sends the browser to OpenRouter's sign-in; tests replace it.
 *
 * @remarks A pasted key is checked with the provider before it is saved, and a replacement keeps the old key
 * until the new one is valid. A saved key is shown masked and never in full.
 */
export function KeySection({ redirect = defaultRedirect }: { redirect?: (url: string) => void }) {
  const t = useT();
  const { storage, provider, now } = useServices();
  const load = useCallback(() => storage.keys.get("openrouter"), [storage]);
  const [saved, reload] = useResource(load);
  const [replacing, setReplacing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);

  if (saved.status === "failed") {
    return <ErrorAlert message={saved.message} onRetry={reload} />;
  }
  if (saved.status === "loading") {
    return <Loading />;
  }
  const current = saved.value;

  async function connect() {
    setNotice(undefined);
    try {
      const url = await beginSignIn({ origin: window.location.origin, environment: browserSignInEnvironment() });
      redirect(url);
    } catch {
      setNotice({ kind: "problem", message: t("settings.key.connectFailed") });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const key = draft.trim();
    if (!key) {
      setNotice({ kind: "problem", message: t("settings.key.problem.empty") });
      return;
    }
    setBusy(true);
    setNotice(undefined);
    try {
      const check = await provider.checkKey(key);
      if (!check.valid && check.reason === "rejected") {
        setNotice({ kind: "problem", message: t("settings.key.problem.rejected") });
        return;
      }
      await storage.keys.put({ provider: "openrouter", key, addedAt: now() });
      setDraft("");
      setReplacing(false);
      setNotice({ kind: check.valid ? "saved" : "no-credit" });
      reload();
      void requestPersistence();
    } catch (error) {
      setNotice({ kind: "problem", message: t("settings.key.problem.failed", { message: toAppError(error).message }) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const confirmed = await confirmDeletion({
      title: t("settings.key.removeTitle"),
      message: t("settings.key.removeBody"),
      confirmLabel: t("settings.key.removeConfirm"),
    });
    if (!confirmed) {
      return;
    }
    try {
      await storage.keys.delete("openrouter");
      setReplacing(false);
      setNotice({ kind: "removed" });
      reload();
    } catch (error) {
      setNotice({ kind: "problem", message: toAppError(error).message });
    }
  }

  const form = (
    <form className="key-form" onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label className="label" htmlFor="provider-key">
          {t("settings.key.pasteLabel")}
        </label>
        <div className="key-line">
          <input
            id="provider-key"
            className="ipt"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-or-…"
            value={draft}
            aria-describedby="provider-key-hint"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
          <button type="submit" className="btn" disabled={busy}>
            {t("settings.key.save")}
          </button>
        </div>
        <p id="provider-key-hint" className="hint">
          {busy ? <output>{t("settings.key.checking")}</output> : t("settings.key.pasteHint")}
        </p>
      </div>
    </form>
  );

  return (
    <SheetGroup id="key-heading" title={t("settings.key.heading")}>
      {notice?.kind === "problem" ? (
        <div role="alert" className="alert destructive">
          {notice.message}
        </div>
      ) : null}
      {notice?.kind === "saved" ? <SavedNotice text={t("settings.key.done.saved")} /> : null}
      {notice?.kind === "no-credit" ? <output className="alert">{t("settings.key.done.noCredit")}</output> : null}
      {notice?.kind === "removed" ? <output className="alert">{t("settings.key.done.removed")}</output> : null}

      <div className="sheet">
        {current ? (
          <>
            <SheetRow
              lead={
                <span className="glyph glyph-md glyph-logo" aria-hidden="true">
                  <i className="ic-simple-icons-openrouter" />
                </span>
              }
              name="OpenRouter"
              state={<State kind="good">{t("settings.key.connected")}</State>}
              note={maskKey(current.key)}
            >
              {replacing ? (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    setReplacing(false);
                    setDraft("");
                    setNotice(undefined);
                  }}
                >
                  {t("settings.key.keepCurrent")}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setReplacing(true);
                      setNotice(undefined);
                    }}
                  >
                    {t("settings.key.replace")}
                  </button>
                  <IconButton
                    icon="ic-phosphor-trash"
                    label={t("settings.key.remove")}
                    tip={t("settings.key.remove")}
                    onClick={() => void remove()}
                  />
                </>
              )}
            </SheetRow>
            {replacing ? (
              <div className="sheet-body key-replace">
                {form}
                <p className="hint">
                  {t("settings.key.orSignIn")}{" "}
                  <button type="button" className="plain-btn" onClick={() => void connect()}>
                    {t("settings.key.connect")}
                  </button>
                </p>
              </div>
            ) : null}
            <a className="sheet-row" href={CREDITS_URL} target="_blank" rel="noopener noreferrer">
              <Glyph icon="ic-phosphor-duotone-coins" hue={HUES.money} />
              <span className="sheet-text">
                <span className="sheet-name">{t("settings.key.credits.name")}</span>
                <span className="sheet-note">{t("settings.key.credits.note")}</span>
              </span>
              <i className="ic-phosphor-arrow-square-out" aria-hidden="true" />
            </a>
          </>
        ) : (
          <div className="key-start">
            <ConnectArt />
            <div className="key-pitch">
              <p className="key-title">{t("settings.key.none")}</p>
              <p className="sheet-note">{t("settings.key.intro")}</p>
            </div>
            <button type="button" className="btn primary" onClick={() => void connect()}>
              {t("settings.key.connect")}
            </button>
            <p className="hint">{t("settings.key.connectHint")}</p>
            <p className="or">{t("settings.key.or")}</p>
            {form}
          </div>
        )}
        <p className="sheet-foot">
          <i className="ic-phosphor-lock-simple" aria-hidden="true" />
          {t("settings.key.kept")}
        </p>
      </div>
    </SheetGroup>
  );
}

/** Where OpenRouter shows what the account has left and has spent. */
const CREDITS_URL = "https://openrouter.ai/settings/credits";

function defaultRedirect(url: string) {
  window.location.assign(url);
}
