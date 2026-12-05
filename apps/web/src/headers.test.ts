import { readFileSync } from "node:fs";

import { PROVIDER_ORIGINS } from "@racter/app";
import { describe, expect, it } from "vitest";

const headers = readFileSync(new URL("public/_headers", import.meta.url), "utf8");

function directive(name: string): string[] {
  const policy = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? "";
  const found = policy.split(";").find((part) => part.trim().startsWith(`${name} `));
  return found?.trim().split(/\s+/).slice(1) ?? [];
}

describe("the security headers", () => {
  it("let the browser reach every provider and nothing else", () => {
    expect(directive("connect-src").toSorted()).toEqual(["'self'", ...Object.values(PROVIDER_ORIGINS)].toSorted());
  });

  it("allow no inline or remote script", () => {
    expect(directive("script-src")).toEqual(["'self'"]);
  });
});
