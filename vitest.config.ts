import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Same `@` -> `src` alias as the renderer build: some shared tests import
  // column builders that pull in the owned UI and grid folders.
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    include: ["src/shared/**/*.test.ts", "src/main/**/*.test.ts"],
    benchmark: {
      include: ["src/shared/**/*.bench.ts"],
    },
    environment: "node",
  },
});
