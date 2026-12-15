// Development preview only. Cannot access the OS vault or originate a call.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { testProfileControls } from "./profile-controls.mjs";
const server = await createServer({
  envDir: false,
  server: { port: 1421, host: "127.0.0.1", strictPort: true },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1536, height: 1024 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.goto("http://127.0.0.1:1421");
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  await btn("Open console").click();
  await btn("Profile").click();
  await dialog.getByLabel("Calling for").fill("Alex Reed");
  await btn("Add private details").click();
  await dialog.getByLabel("Email address").fill("private@example.com");
  await dialog.getByLabel("Date of birth").fill("1990-04-08");
  await btn("Hide details").click();
  assert.equal(await dialog.getByLabel("Email address").count(), 0);
  await btn("Save profile").click();
  await btn("Profile").click();
  await dialog.getByText("Date of birth · Email address").waitFor();
  assert.equal(await dialog.getByLabel("Email address").count(), 0);
  if (process.argv.includes("--inspect-profile")) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({ path: ".qa/profile.png" });
  }
  await btn("Edit private details").click();
  assert.equal(
    await dialog.getByLabel("Email address").inputValue(),
    "private@example.com",
  );
  await dialog.getByLabel("Date of birth").fill("");
  await btn("Save profile").click();
  await btn("Profile").click();
  await dialog.getByText("Email address", { exact: true }).waitFor();
  await btn("Cancel").click();
  await page.getByText("Avery · Introduction").click();
  await page.getByLabel("Opening topic").fill("an oil change on Friday");
  const opening =
    "Hi, I’m Avery, Alex Reed’s AI assistant. I’m calling about an oil change on Friday.";
  await page.getByText(opening, { exact: true }).waitFor();
  await page.getByText("Avery · Introduction").click();
  await btn("Review simulation").click();
  await dialog.getByText(opening, { exact: true }).waitFor();
  assert.doesNotMatch(
    await dialog.innerText(),
    /private@example|1990-04-08|Private details for this call/,
  );
  await btn("Start simulation").click();
  await page.getByText("Connected", { exact: true }).waitFor();
  await page.getByRole("log").getByText(opening, { exact: true }).waitFor();
  assert.ok(await btn("Profile").isDisabled());
  assert.equal(await btn("Details").count(), 0);
  if (process.argv.includes("--capture"))
    await page.getByText("00:24", { exact: true }).waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  if (process.argv.includes("--capture"))
    await page.screenshot({ path: ".qa/console-preview.png" });
  await btn("Keypad").click();
  await btn("#").click();
  await btn("Close").click();
  await page.getByText("Simulated keypad tone sent.").waitFor();
  await page
    .getByRole("textbox", { name: "Assistant instruction" })
    .fill("Ask about parking.");
  await btn("Send instruction").click();
  await page.getByText("Ask about parking.").waitFor();
  await btn("End call").click();
  await dialog.getByText("In memory only").waitFor();
  await dialog.getByRole("button", { name: "Save transcript" }).click();
  await btn("Approve and save").click();
  await dialog.getByText("Saved locally").waitFor();
  await btn("Done").click();
  await btn("History").click();
  await page.getByText("Call history", { exact: true }).waitFor();
  await btn("Console").click();
  await btn("New call").click();
  await btn("Live").click();
  await btn("Review live call").waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "Destination" }).inputValue(),
    "",
  );
  await btn("Review live call").click();
  await page.getByRole("alert").waitFor();
  assert.match(
    await page.getByRole("alert").innerText(),
    /require the Switchboard desktop app/,
  );
  await btn("Simulator").click();
  // Advance only the preview clock. Exercise all three scripted outcomes
  // without reading credentials, changing the allowlist or opening a socket.
  const epoch = Date.now();
  for (const [i, scenario, ending] of [
    [0, "answered", "Simulated answer · Assistant stepped off"],
    [1, "unavailable", "Simulated missed transfer · Callback requested"],
    [2, "requiresCallerId", "Simulated direct call required"],
  ]) {
    const start = epoch + i * 40000;
    await page.clock.setFixedTime(new Date(start));
    await btn("Review simulation").click();
    await dialog.getByLabel("Rehearsal").selectOption(scenario);
    await btn("Start simulation").click();
    await btn("Call in progress").waitFor();
    await page.clock.setFixedTime(new Date(start + 13000));
    await page
      .getByRole("log")
      .getByText(/super valid/)
      .waitFor()
      .catch(async (error) => {
        console.error(scenario, await page.locator("main").innerText(), errors);
        throw error;
      });
    assert.equal(await btn("Offer callback").count(), 0);
    assert.equal(await btn("Details").count(), 0);
    if (scenario === "unavailable") {
      await page.clock.setFixedTime(new Date(start + 26000));
      await page
        .getByRole("log")
        .getByText(/Would you mind calling Alex/)
        .waitFor();
    }
    await page.clock.setFixedTime(new Date(start + 36000));
    await dialog.getByText(ending).waitFor();
    if (scenario === "unavailable") {
      assert.equal(await dialog.getByText("Possible follow-up").count(), 0);
      await dialog
        .getByText(/Sure, we can call the number on file/)
        .first()
        .waitFor();
    }
    await btn("Done").click();
    await btn("New call").click();
  }
  for (const [width, height] of [
    [1536, 1024],
    [1280, 850],
    [920, 650],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const size = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      width: innerWidth,
      main: document.querySelector("main").scrollHeight,
      available: document.querySelector("main").clientHeight,
    }));
    assert.ok(size.scroll <= size.width, JSON.stringify(size));
    if (width >= 920)
      assert.ok(size.main <= size.available + 1, JSON.stringify(size));
  }
  assert.deepEqual(errors, []);
  await testProfileControls(
    browser,
    process.argv.includes("--inspect-profile"),
  );
  console.log(
    "Browser profile, simulator, three handoff rehearsals, approval reset, mock transfer and detail controls, history, live isolation and layouts passed.",
  );
} finally {
  await browser?.close();
  await server.close();
}
