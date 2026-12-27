import { defineConfig, devices } from "@playwright/test";

const port = 8788;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${port}`,
    // Set to "chrome" or "msedge" to use an installed browser instead of Playwright's Chromium.
    channel: process.env["E2E_BROWSER_CHANNEL"],
  },
  webServer: {
    // The preload answers Shopify requests with made-up products. The server runs under Node
    // on purpose: the dev-only content stand-in needs Bun, so the pages use their built-in
    // content and the tests never read or change a developer's local content database.
    // Node logs that as "published content read failed".
    command: `node --import ../../e2e/fake-shopify.mjs ../../node_modules/vite/bin/vite.js dev --port ${port} --strictPort`,
    cwd: "apps/public",
    url: `http://localhost:${port}/shop`,
    // Never reuse a server: one started another way could reach a real store.
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      SHOPIFY_STORE_DOMAIN: "bpf-e2e-test.myshopify.com",
      SHOPIFY_STOREFRONT_ACCESS_TOKEN: "made-up-test-token",
    },
  },
});
