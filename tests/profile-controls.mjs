import assert from "node:assert/strict";
import { choose } from "./choice.mjs";

// Use a browser-only Tauri stand-in. No native commands, keys, real numbers,
// external requests or telephony are available to this test.
export async function testProfileControls(browser, capture = false) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:1421"
      ? route.continue()
      : route.abort(),
  );
  await page.addInitScript(() => {
    const config = {
      allowlist: ["+14155550142", "+14155550163"],
      caller: "+14155550100",
      host: "sip.telnyx.com",
      verified: true,
      seconds: 1800,
      budget: 1.5,
      carrierRate: 0,
    };
    const profile = {
      identity: { assistant: "Avery", owner: "Alex Reed", pronunciation: "" },
      revision: "sample",
      available: ["fullName", "birthDate", "phone", "email", "address"],
    };
    const handoff = {
      stage: "ready",
      automatic: false,
      suffix: "0163",
      unavailable: "",
      offer:
        "I totally understand, that’s super valid. Would it work if I connected you with Alex now?",
      callback: "Would you mind calling Alex at the number you have on file?",
      direct:
        "What’s the best number and extension for Alex to call from their own phone?",
    };
    let call = null;
    window.isTauri = true;
    window.mockCommands = [];
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        switch (cmd) {
          case "setup_state":
            return {
              version: 1,
              step: "assistant",
              finished: true,
              recordByDefault: false,
              announceByDefault: true,
              voice: "marin",
            };
          case "credential_status":
            return {
              openai: "stored",
              "sip-user": "stored",
              "sip-password": "stored",
            };
          case "settings":
            return config;
          case "assistant_profile":
            return profile;
          case "snapshot":
            return structuredClone(call);
          case "review":
            return {
              draft: args.draft,
              profile,
              handoff,
              token: "mock-only",
              config,
              intro: "Hi, I’m Avery, Alex Reed’s AI assistant.",
              voicemailPreview:
                "Hi, I’m Avery, Alex Reed’s AI assistant. I’m following up on a request. Thank you.",
              greeting: "Sample greeting",
              rules: "Test rules",
              expires: Date.now() + 120000,
            };
          case "discard":
            call = null;
            return;
          case "authorize":
            window.mockCommands.push({ cmd, args });
            call = {
              live: true,
              destination: config.allowlist[0],
              voice: "marin",
              started: Date.now(),
              phase: "connected",
              connected: 0,
              id: "fixture",
              notice: "",
              elapsed: 5000,
              lines: [],
              levels: [],
              detailOptions: profile.available,
              handoff: { ...handoff, automatic: args.autoHandoff },
              recording: false,
              transfer: false,
              estimate: 0,
            };
            return call;
          case "control":
            window.mockCommands.push({ cmd, args });
            if (args.kind === "handoff") call.handoff.stage = "sending";
            if (args.kind === "callback") call.handoff.automatic = false;
            return;
          default:
            throw Error("Unexpected mock IPC command " + cmd);
        }
      },
    };
  });
  await page.goto("http://127.0.0.1:1421");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const check = (name) => page.getByRole("checkbox", { name });
  const paid = check(/I have permission/);
  const automatic = check(
    /Allow one automatic transfer to my phone ending in 0163/,
  );
  const dial = page.getByRole("button", { name: /^Dial / });
  await button("Review live call").waitFor();
  assert.equal(await page.getByLabel("Destination").inputValue(), "");
  await page.getByLabel("Call objective").fill("Keep this draft for later.");
  await button("Settings").click();
  await button("Simulate call").click();
  await button("Review simulation").click();
  assert.equal(await dial.count(), 0);
  await button("Back").click();
  await button("Exit simulation").click();
  await button("Review live call").waitFor();
  assert.equal(
    await page.getByLabel("Call objective").inputValue(),
    "Keep this draft for later.",
  );
  assert.deepEqual(await page.evaluate(() => window.mockCommands), []);
  assert.equal(await check("Record audio locally").isChecked(), false);
  await check("Record audio locally").check();
  assert.equal(
    await check("Announce recording at the start").isChecked(),
    true,
  );
  await check("Announce recording at the start").uncheck();
  await page.getByLabel("Destination").fill("+14155550142");
  await page
    .getByLabel("Call objective")
    .fill("Ask the office when they open on Tuesday.");
  await button("Review live call").click();
  await page
    .getByText(/Recording will start without a spoken notice/)
    .waitFor();
  assert.ok((await page.evaluate(() => window.mockCommands)).length === 0);
  const recordingConsent = check(/I confirm the required recording consent/);
  await paid.check();
  assert.ok(await dial.isDisabled());
  await recordingConsent.check();
  assert.ok(await dial.isEnabled());
  assert.ok(!(await automatic.isChecked()));
  await automatic.check();
  assert.ok(!(await paid.isChecked()));
  assert.ok(await dial.isDisabled());
  await page.getByText("Preview verification replies").click();
  await page.getByText(/super valid/).waitFor();
  await page.getByText(/at the number you have on file/).waitFor();
  assert.ok(!(await check("Phone number").isChecked()));
  assert.ok(
    !(await page.getByRole("dialog").innerText()).includes("+14155550163"),
  );
  await button("Back").click();
  assert.equal(await check("Record audio locally").isChecked(), true);
  assert.equal(
    await check("Announce recording at the start").isChecked(),
    false,
  );
  await check("Record audio locally").uncheck();
  await button("Review live call").click();
  assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 0);
  await paid.check();
  await check("Full name").check();
  assert.equal(await paid.isChecked(), false);
  assert.ok(await dial.isDisabled());
  await button("Back").click();
  await button("Review live call").click();
  await check("Full name").waitFor();
  assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 0);
  await automatic.check();
  await automatic.scrollIntoViewIfNeeded();
  if (capture) {
    await page.waitForTimeout(230);
    await page.screenshot({ path: ".qa/review.png" });
  }
  await check("Email address").check();
  await paid.check();
  await dial.click();
  await button("Details").click();
  const send = button("Send selected detail");
  assert.ok(await send.isDisabled());
  await choose(page, "Verification detail", "birthDate");
  await page.keyboard.press("Escape");
  await button("Details").click();
  assert.ok(await send.isDisabled());
  await choose(page, "Verification detail", "phone");
  await page.setViewportSize({ width: 920, height: 650 });
  if (capture) {
    await page.waitForTimeout(230);
    await page.screenshot({ path: ".qa/details.png" });
  }
  const bbox = await send.boundingBox();
  assert.ok(bbox && bbox.y + bbox.height <= 650);
  assert.ok(await button("End call").isEnabled());
  await send.click();
  assert.deepEqual(await page.evaluate(() => window.mockCommands), [
    {
      cmd: "authorize",
      args: {
        confirmed: true,
        autoHandoff: true,
        consent: false,
        token: "mock-only",
        fields: ["email"],
      },
    },
    { cmd: "control", args: { kind: "detail", value: "phone", id: "fixture" } },
  ]);
  const mine = button("Transfer to me · 0163");
  await page.getByText("Auto handoff on").waitFor();
  await mine.click();
  await button("Confirm transfer").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: /Transfer destination, My phone/ })
      .getAttribute("value"),
    "me",
  );
  await page.keyboard.press("Escape");
  assert.equal((await page.evaluate(() => window.mockCommands)).length, 2);
  await button("Offer callback").click();
  await page.getByText("Direct verification").waitFor();
  await mine.click();
  await button("Confirm transfer").click();
  await page.getByText("Requesting transfer…").waitFor();
  assert.ok(await button("End call").isEnabled());
  assert.ok(await button("Transfer").isDisabled());
  assert.equal(await mine.count(), 0);
  assert.equal(await button("Details").count(), 0);
  assert.deepEqual(await page.evaluate(() => window.mockCommands.slice(2)), [
    { cmd: "control", args: { kind: "callback", value: "", id: "fixture" } },
    { cmd: "control", args: { kind: "handoff", value: "", id: "fixture" } },
  ]);
  assert.deepEqual(errors, []);
  await page.close();
}
