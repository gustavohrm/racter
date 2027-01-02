import { DEFAULT_APP_ERROR_MESSAGE } from "@codenhub/error";
import { StoreError } from "@codenhub/store";
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { PROVIDER_ERROR_KINDS, ProviderError } from "../ai/types";
import { i18n, t } from "../i18n";
import { EmbedderError } from "../memory/types";
import { SIMULATION_ERROR_CODES, SimulationError } from "../simulation/errors";
import { StorageError } from "../storage/errors";
import { registerErrors } from "./register-errors";
import { ScreenErrorBoundary } from "./screen-error-boundary";
import { toAppError } from "./to-app-error";

async function startErrors() {
  await i18n.init({ locale: "en" });
  registerErrors();
}

const SECRET = "sk-or-v1-0123456789abcdef";

function Throws({ error }: { error: unknown }): never {
  // oxlint-disable-next-line only-throw-error -- the test throws what a screen might throw.
  throw error;
}

describe("toAppError", () => {
  beforeAll(startErrors);

  it.each(PROVIDER_ERROR_KINDS)("gives a provider failure of kind %s a message of its own", (kind) => {
    const error = toAppError(new ProviderError({ provider: "openrouter", kind }));

    expect(error.type).toBe("known");
    expect(error.code).toBe(`provider.${kind}`);
    expect(error.message).not.toBe(t("errors.unknown"));
  });

  it.each(["invalid-request", "invalid-output"] as const)(
    "says the provider's filter refused it, when it did, whatever the kind: %s",
    (kind) => {
      const error = toAppError(new ProviderError({ provider: "openrouter", kind, isBlocked: true }));

      expect(error.type).toBe("known");
      expect(error.message).toMatch(/content filter/);
      expect(error.message).not.toMatch(/unknown model|too long/);
    },
  );

  it("says no key is saved, rather than that one was refused, when none was sent", () => {
    const error = toAppError(new ProviderError({ provider: "openrouter", kind: "auth", isKeyMissing: true }));

    expect(error.type).toBe("known");
    expect(error.message).toMatch(/No key is saved/);
    expect(error.message).not.toMatch(/refused/);
  });

  it("names both reasons a key stops paying, its account and its own limit", () => {
    const error = toAppError(new ProviderError({ provider: "openrouter", kind: "quota" }));

    expect(error.message).toMatch(/out of credit/);
    expect(error.message).toMatch(/raise the key's limit/);
  });

  it("sends nobody to a console that holds nothing", () => {
    const error = toAppError(new ProviderError({ provider: "openrouter", kind: "unknown" }));

    expect(error.message).not.toMatch(/console/);
  });

  it("tells the user what to do after the model's answer did not fit", () => {
    const error = toAppError(new ProviderError({ provider: "openrouter", kind: "invalid-output" }));

    expect(error.message).toBe("The model's answer did not fit what Racter asked. Try again, or pick another model.");
  });

  it("marks a reply that failed as safe to ask for again, and a user's own stop as not", () => {
    const failed = toAppError(new ProviderError({ provider: "openrouter", kind: "rate-limit" }));
    const stopped = toAppError(new ProviderError({ provider: "openrouter", kind: "aborted" }));

    expect([failed.isRetryable, stopped.isRetryable]).toEqual([true, false]);
  });

  it("says the browser's storage is full when the store reports it", () => {
    const error = toAppError(new StoreError("store.quota_exceeded"));

    expect(error.message).toMatch(/storage is full/);
  });

  it.each(["store.read_failed", "store.write_failed", "store.invalid_value"] as const)(
    "gives the store's %s a message about the browser's storage",
    (code) => {
      const error = toAppError(new StoreError(code));

      expect(error.type).toBe("known");
      expect(error.message).toMatch(/browser/);
    },
  );

  it("marks a store write as safe to repeat, since every write replaces a whole record", () => {
    expect(toAppError(new StoreError("store.write_failed")).isRetryable).toBe(true);
  });

  it("tells the user to reload when a newer Racter wrote what is stored", () => {
    const error = toAppError(new StorageError("storage.newer-format"));

    expect(error.message).toMatch(/Reload/);
    expect(error.isRetryable).toBe(false);
  });

  it("gives an embedder failure its own message", () => {
    const error = toAppError(new EmbedderError());

    expect(error.code).toBe("embedder.failed");
    expect(error.type).toBe("known");
  });

  it.each(SIMULATION_ERROR_CODES)("gives the story engine's %s a message of its own", (code) => {
    const error = toAppError(new SimulationError(code, { field: `present[2] ${SECRET}` }));

    expect(error.type).toBe("known");
    expect(error.code).toBe(code);
    expect(error.message).not.toBe(t("errors.unknown"));
    expect(error.message).not.toContain(SECRET);
  });

  it("never shows the text of an error nobody registered", () => {
    const error = toAppError(new Error(`401 for Bearer ${SECRET}`));

    expect(error.message).toBe(t("errors.unknown"));
    expect(error.message).not.toContain(SECRET);
  });

  it("never shows the text of an unregistered error behind a registered-looking name", () => {
    const foreign = Object.assign(new Error(`request body: ${SECRET}`), { code: "provider.something-new" });

    expect(toAppError(foreign).message).not.toContain(SECRET);
  });

  it("never shows a string or a missing value that was thrown", () => {
    expect([toAppError(`failed with ${SECRET}`).message, toAppError(undefined).message]).toEqual([
      t("errors.unknown"),
      t("errors.unknown"),
    ]);
  });

  it("keeps the original error for the console", () => {
    const original = new Error(SECRET);

    expect(toAppError(original).originalError).toBe(original);
  });

  it("uses a message of ours, not the package's, for what it cannot place", () => {
    expect(toAppError(new Error("x")).message).not.toBe(DEFAULT_APP_ERROR_MESSAGE);
  });
});

describe("the screen error boundary", () => {
  beforeAll(startErrors);

  function renderBoundary(error: unknown) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ScreenErrorBoundary>
        <Throws error={error} />
      </ScreenErrorBoundary>,
    );
  }

  it("shows a registered failure's message in an alert", () => {
    renderBoundary(new ProviderError({ provider: "openrouter", kind: "auth" }));

    expect(screen.getByRole("alert")).toHaveTextContent(t("errors.provider.auth"));
  });

  it("does not let an unknown error's message reach the screen", () => {
    renderBoundary(new Error(`the provider echoed ${SECRET}`));

    expect(document.body).not.toHaveTextContent(SECRET);
    expect(screen.getByRole("alert")).toHaveTextContent(t("errors.unknown"));
  });

  it("offers to try again", () => {
    renderBoundary(new Error("x"));

    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
