import { screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { beginSignIn, browserSignInEnvironment } from "../ai/oauth";
import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { renderScreen } from "../test/render";
import { createTestServices } from "../test/services";
import { ConnectPage } from "./connect-page";
import { readConnectResult } from "./connect-result";

const VERIFIER_KEY = "racter:oauth:openrouter:verifier";
// Obviously fake values: none could have been issued by a provider.
const OLD_KEY = "fake-old-key-for-tests-0001";
const NEW_KEY = "fake-new-key-for-tests-0002";
const CODE = "fake-code-for-tests";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
  registerErrors();
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

function Landing() {
  const { state } = useLocation();
  return <p>{`landed:${JSON.stringify(readConnectResult(state))}`}</p>;
}

function renderCallback(services = createTestServices()) {
  return renderScreen(
    <Routes>
      <Route path="/connect/openrouter" element={<ConnectPage />} />
      <Route path="/settings" element={<Landing />} />
    </Routes>,
    { route: "/connect/openrouter", services },
  );
}

async function startSignIn() {
  await beginSignIn({ origin: window.location.origin, environment: browserSignInEnvironment() });
  expect(sessionStorage.getItem(VERIFIER_KEY)).toBeTruthy();
}

function visit(search: string) {
  window.history.replaceState(null, "", `/connect/openrouter${search}`);
}

describe("coming back from OpenRouter", () => {
  it("saves the new key, replacing the old one, and deletes the verifier", async () => {
    const services = createTestServices();
    await services.storage.keys.put({ provider: "openrouter", key: OLD_KEY, addedAt: 1 });
    await startSignIn();
    const fetchStub = vi.fn(async () => new Response(JSON.stringify({ key: NEW_KEY }), { status: 200 }));
    vi.stubGlobal("fetch", fetchStub);
    visit(`?code=${CODE}`);
    renderCallback(services);

    expect(await screen.findByText('landed:{"status":"saved"}')).toBeInTheDocument();
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: NEW_KEY });
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("removes the code from the address before the exchange finishes", async () => {
    await startSignIn();
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    visit(`?code=${CODE}`);
    renderCallback();

    await waitFor(() => {
      expect(window.location.search).toBe("");
    });
  });

  it("saves nothing and deletes the verifier when the address has no code", async () => {
    const services = createTestServices();
    await services.storage.keys.put({ provider: "openrouter", key: OLD_KEY, addedAt: 1 });
    await startSignIn();
    const fetchStub = vi.fn();
    vi.stubGlobal("fetch", fetchStub);
    renderCallback(services);

    expect(await screen.findByText('landed:{"status":"incomplete"}')).toBeInTheDocument();
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
    expect(fetchStub).not.toHaveBeenCalled();
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: OLD_KEY });
  });

  it("saves nothing and exchanges nothing when this tab has no verifier", async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal("fetch", fetchStub);
    visit(`?code=${CODE}`);
    const { services } = renderCallback();

    expect(await screen.findByText('landed:{"status":"incomplete"}')).toBeInTheDocument();
    expect(fetchStub).not.toHaveBeenCalled();
    await expect(services.storage.keys.get("openrouter")).resolves.toBeUndefined();
  });

  it("keeps the old key, deletes the verifier, and shows no secret when the exchange fails", async () => {
    const services = createTestServices();
    await services.storage.keys.put({ provider: "openrouter", key: OLD_KEY, addedAt: 1 });
    await startSignIn();
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    visit(`?code=${CODE}`);
    renderCallback(services);

    const landed = await screen.findByText(/^landed:/);
    expect(landed).toHaveTextContent('"status":"failed"');
    expect(landed.textContent).not.toContain(CODE);
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
    await expect(services.storage.keys.get("openrouter")).resolves.toMatchObject({ key: OLD_KEY });
  });
});
