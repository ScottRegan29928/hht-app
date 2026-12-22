import { mergeConfig, defineConfig } from "vite";
import appConfig from "../../vite.config";

// Synthetic-only fixture, never includes a Convex provider/client.
export default mergeConfig(appConfig, defineConfig({
  build: {
    outDir: "/workspace/owner-form-preview",
    rollupOptions: { input: "tests/fixtures/owner-review-ui.html" },
  },
}));
