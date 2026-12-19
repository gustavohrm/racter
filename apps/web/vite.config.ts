import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { embeddings } from "./vite/embeddings.ts";
import { themeScript } from "./vite/theme-script.ts";

// `src/` is the site root, and `src/public/` (the headers, robots.txt, and icons) is copied to the build as is.
export default defineConfig({
  root: "src",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  plugins: [react(), tailwindcss(), themeScript(), embeddings()],
});
