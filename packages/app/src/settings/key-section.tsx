import { useCallback, useState } from "react";
import type { FormEvent } from "react";

import { beginSignIn, browserSignInEnvironment } from "../ai/oauth";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { requestPersistence, useServices } from "../services";
import { useResource } from "../services/use-resource";
import { confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { Loading } from "../ui/loading";
import { maskKey } from "./mask-key";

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
  const showForm = current === undefined || replacing;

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

  return (
    <section className="setting" aria-labelledby="key-heading">
      <h2 id="key-heading" className="section-title">
        {t("settings.key.heading")}
      </h2>
      <p className="quiet">{t("settings.key.intro")}</p>

      {current ? (
        <div className="key-saved">
          <i className="ic-phosphor-key" aria-hidden="true" />
          <div>
            <p>{t("settings.key.saved", { masked: maskKey(current.key) })}</p>
            <p className="hint">{t("settings.key.savedHint")}</p>
          </div>
        </div>
      ) : (
        <p>{t("settings.key.none")}</p>
      )}

      {notice?.kind === "problem" ? (
        <div role="alert" className="alert destructive">
          {notice.message}
        </div>
      ) : null}
      {notice && notice.kind !== "problem" ? <output className="alert">{t(NOTICE_TEXT[notice.kind])}</output> : null}

      {showForm ? (
        <div className="stack">
          <div className="stack tight">
            <div>
              <button type="button" className="btn primary" onClick={() => void connect()}>
                {t("settings.key.connect")}
              </button>
            </div>
            <p className="hint">{t("settings.key.connectHint")}</p>
          </div>
          <p className="or">{t("settings.key.or")}</p>
          <form className="stack tight" onSubmit={(event) => void submit(event)}>
            <div className="field">
              <label className="label" htmlFor="provider-key">
                {t("settings.key.pasteLabel")}
              </label>
              <input
                id="provider-key"
                className="ipt"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={draft}
                aria-describedby="provider-key-hint"
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
              />
              <p id="provider-key-hint" className="hint">
                {t("settings.key.pasteHint")}
              </p>
            </div>
            <div className="cluster">
              <button type="submit" className="btn" disabled={busy}>
                {t("settings.key.save")}
              </button>
              {current ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setReplacing(false);
                    setDraft("");
                    setNotice(undefined);
                  }}
                >
                  {t("settings.key.keepCurrent")}
                </button>
              ) : null}
            </div>
            {busy ? <output>{t("settings.key.checking")}</output> : null}
          </form>
        </div>
      ) : (
        <div className="cluster">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setReplacing(true);
              setNotice(undefined);
            }}
          >
            {t("settings.key.replace")}
          </button>
          <button type="button" className="btn ghost destructive" onClick={() => void remove()}>
            {t("settings.key.remove")}
          </button>
        </div>
      )}
    </section>
  );
}

const NOTICE_TEXT = {
  saved: "settings.key.done.saved",
  "no-credit": "settings.key.done.noCredit",
  removed: "settings.key.done.removed",
} as const;

function defaultRedirect(url: string) {
  window.location.assign(url);
}
