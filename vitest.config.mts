import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    setupFiles: "./src/test/database.ts",
    // So a test's stand-in for next/headers gets the cookies it sets.
    server: { deps: { inline: ["better-auth"] } },
  },
});
