import { getThemePrePaintScript } from "@racter/app/theme-options";
import type { Plugin } from "vite";

const FILE_NAME = "theme.js";

/**
 * Serves the theme's pre-paint script as `/theme.js`: from the dev server while developing, and as a file
 * in the build. index.html loads it before the app, so the theme is set before the first paint, and as a
 * file of Racter's own origin it needs no hash or nonce in `script-src 'self'`.
 */
export function themeScript(): Plugin {
  const script = getThemePrePaintScript();

  return {
    name: "racter:theme-script",
    configureServer(server) {
      server.middlewares.use(`/${FILE_NAME}`, (_request, response) => {
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.end(script);
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: FILE_NAME, source: script });
    },
  };
}
