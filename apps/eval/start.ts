import { registerHooks } from "node:module";
import { extname } from "node:path";

// The app's bundler supplies both TypeScript extensions and JSON import attributes.
const app = new URL("../", import.meta.resolve("@racter/app/simulation")).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(app) && specifier.startsWith(".")) {
      if (!extname(specifier)) {
        return next(specifier + ".ts", context);
      }
      if (extname(specifier) === ".json") {
        return { ...next(specifier, context), importAttributes: { type: "json" } };
      }
    }
    return next(specifier, context);
  },
});
const { main } = await import("./src/cli.ts");
await main(process.argv.slice(2));
