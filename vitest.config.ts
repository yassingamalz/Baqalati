import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    globalSetup: "./tests/global-setup.ts",
    // Every file shares one test database.
    fileParallelism: false,
  },
});
