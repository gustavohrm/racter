import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const headers = readFileSync(new URL("public/_headers", import.meta.url), "utf8");
const caddyfile = readFileSync(new URL("../Caddyfile", import.meta.url), "utf8");

function directive(name: string): string[] {
  const policy = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? "";
  const found = policy.split(";").find((part) => part.trim().startsWith(`${name} `));
  return found?.trim().split(/\s+/).slice(1) ?? [];
}

describe("the security headers", () => {
  it("allow no inline or remote script, only compiling Racter's own WebAssembly", () => {
    // The embedding model runs on ONNX Runtime's WebAssembly build, which the browser compiles only under
    // 'wasm-unsafe-eval'. It allows no eval() of JavaScript, which 'unsafe-eval' would.
    expect(directive("script-src")).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(directive("script-src")).not.toContain("'unsafe-eval'");
  });

  it("are the same for a copy served by Caddy as for one on Cloudflare", () => {
    const cloudflare = [...headers.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(([, name, value]) => [name, value]);
    const caddy = [...caddyfile.matchAll(/^\t\t([\w-]+) "(.+)"$/gm)].map(([, name, value]) => [name, value]);

    expect(cloudflare).not.toEqual([]);
    expect(caddy).toEqual(cloudflare);
  });
});
