import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const headers = readFileSync(new URL("public/_headers", import.meta.url), "utf8");

function directive(name: string): string[] {
  const policy = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? "";
  const found = policy.split(";").find((part) => part.trim().startsWith(`${name} `));
  return found?.trim().split(/\s+/).slice(1) ?? [];
}

describe("the security headers", () => {
  it("allow no inline or remote script", () => {
    expect(directive("script-src")).toEqual(["'self'"]);
  });
});
