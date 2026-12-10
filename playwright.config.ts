import { rmSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Browser tests run their own server and web app on separate ports, with an empty worlds folder,
// so they never touch the worlds you use with `pnpm dev`.
const API_PORT = 3101;
const WEB_PORT = 5273;
const worldsDir = join(import.meta.dirname, "test-results", "e2e-worlds");
rmSync(worldsDir, { recursive: true, force: true });

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    // On CI, keep a trace of failed tests; the workflow uploads it.
    trace: process.env.CI ? "retain-on-failure" : "off",
    // Optional: use an already installed Chromium instead of Playwright's download.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @lore/server start",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), LORE_WORLDS_DIR: worldsDir, LORE_SEED_EARTH: "0" },
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @lore/web exec vite --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { LORE_API_URL: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
