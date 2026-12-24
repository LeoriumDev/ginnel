import { defineConfig, devices } from "@playwright/test";

const PORT = 8790;
const STORE = ".wrangler/browser-test";
const WRANGLER = `--config test/support/wrangler.jsonc --persist-to ${STORE}`;
/** A browser in which light was chosen. Without a choice, every page is dark. */
const LIGHT = {
  cookies: [],
  origins: [{ origin: `http://admin.localhost:${PORT}`, localStorage: [{ name: "theme", value: "light" }] }],
};

export default defineConfig({
  testDir: "test/browser",
  outputDir: ".wrangler/browser-results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: {
    baseURL: `http://admin.localhost:${PORT}`,
    trace: "retain-on-failure",
    // On your own computer the installed Chrome is used, so nothing has to be downloaded.
    ...(process.env["CI"] ? {} : { channel: "chrome" }),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 320, height: 700 } } },
    { name: "light", use: { ...devices["Desktop Chrome"], storageState: LIGHT } },
    { name: "no-javascript", use: { ...devices["Desktop Chrome"], javaScriptEnabled: false } },
  ],
  webServer: {
    command: `rm -rf ${STORE} && npx wrangler d1 migrations apply DB --local ${WRANGLER} && npx wrangler dev ${WRANGLER} --port ${PORT}`,
    url: `http://admin.localhost:${PORT}/`,
    timeout: 60_000,
  },
});
