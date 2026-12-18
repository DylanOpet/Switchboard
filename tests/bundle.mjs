// Exercise dist/ without putting test hooks in the product or using a Tauri
// process, OS vault, carrier, or external service. Build the existing simulator
// in memory and inject it only into isolated Playwright pages.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { testWorkstation } from "./workstation.mjs";
import { testVoicemail } from "./voicemail.mjs";
import { testDestinations } from "./destinations.mjs";
import { testRecording } from "./recording.mjs";

const fixture = await build({
  configFile: false,
  envDir: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    lib: { entry: "src/preview.ts", name: "OfflineTest", formats: ["iife"] },
    write: false,
    minify: false,
  },
});
const { output } = Array.isArray(fixture) ? fixture[0] : fixture;
const simulator = output.find((chunk) => chunk.isEntry).code;
const bridge = `${simulator}
window.isTauri = true;
window.__TAURI_INTERNALS__ = {
  invoke: async (name, args = {}) => {
    if (args.draft?.live) throw Error("Live drafts are forbidden in this fixture.");
    return OfflineTest.preview(name, args);
  }
};`;

const host = "127.0.0.1";
const server = await preview({
  envDir: false,
  preview: { host, port: 0, strictPort: true },
});
let browser;
try {
  const origin = "http://" + host + ":" + server.httpServer.address().port;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  // The production bundle must reject a standalone browser, even with a
  // development example URL. Only the subsequent pages have a test bridge.
  await page.goto(origin + "/?example=appointment");
  await page
    .getByText(/Open the Switchboard desktop app/)
    .waitFor({ timeout: 6000 });
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.close();
  await testRecording(browser, origin, bridge);
  await testDestinations(browser, origin, bridge);
  await testWorkstation(browser, origin, bridge);
  await testVoicemail(browser, origin, bridge);
  console.log(
    "Production assets passed browser isolation and simulated desktop controls.",
  );
} finally {
  await browser?.close();
  await server.close();
}
