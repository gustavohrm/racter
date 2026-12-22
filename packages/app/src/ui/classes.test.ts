import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const SRC = resolve(import.meta.dirname, "..");

/** The sheet the app builds, less what only adds fonts, icons, and the toaster, which carry no colour or size utilities. */
async function compileSheet() {
  const source = readFileSync(join(SRC, "style.css"), "utf8")
    .replaceAll(/@plugin [^{;]*\{[^}]*\}/g, "")
    .split("\n")
    .filter((line) => !/^@(import|plugin|source)/.test(line) || line.includes("@codenhub/styles/tw"))
    .join("\n");
  return compile(source, {
    base: SRC,
    loadStylesheet: async (id, base) => {
      const path = id.startsWith(".")
        ? resolve(base, id)
        : require.resolve(id === "tailwindcss" ? "tailwindcss/index.css" : id, { paths: [base] });
      return { path, base: dirname(path), content: readFileSync(path, "utf8") };
    },
    loadModule: async () => {
      throw new Error("The sheet under test loads no plugin.");
    },
  });
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [path] : [];
  });
}

/** Every colour utility written in a `className` of a component, with the file it is in. */
function colourClasses(): { file: string; name: string }[] {
  const found: { file: string; name: string }[] = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      for (const name of (match[1] ?? match[2] ?? "").split(/\s+/)) {
        if (/^(?:[a-z-]+:)*(?:bg|text|border|ring|fill|stroke|divide|outline)-[a-z0-9-]+(?:\/\d+)?$/.test(name)) {
          found.push({ file: file.slice(SRC.length + 1), name });
        }
      }
    }
  }
  return found;
}

describe("the classes the components use", () => {
  it("each generate a rule, so none names a token the style sheet lacks", async () => {
    const sheet = await compileSheet();
    const used = colourClasses();
    expect(used.length).toBeGreaterThan(0);
    const css = sheet.build([...new Set(used.map(({ name }) => name))]);
    const missing = used.filter(({ name }) => !css.includes(`.${CSS.escape(name)}`));
    expect(missing).toEqual([]);
  });
});
