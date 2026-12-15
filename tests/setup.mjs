// Offline UI acceptance. Only fictional profile data and reserved 555 numbers.
// The mock only accepts known IPC calls. Dialing fails the test immediately.
import assert from "node:assert/strict";
import axe from "axe-core";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
const base = "http://127.0.0.1:1422";
const capture = process.argv.includes("--capture");
const inspect = process.argv.includes("--inspect");
if (capture) await mkdir("docs/images", { recursive: true });
if (inspect) await mkdir(".qa", { recursive: true });
const server = await createServer({
  envDir: false,
  server: { host: "127.0.0.1", port: 1422, strictPort: true },
});
let browser;
const errors = [];
const accessibility = [];
async function audit(page, name) {
  // Wait for the actual reading state, including any staggered Motion effects.
  await page.waitForTimeout(250);
  await page.waitForFunction(() =>
    [
      ...document.querySelectorAll(
        ".guide-stage,.tour-scene,.example-values dl > div,dialog[open] > section",
      ),
    ].every((el) => getComputedStyle(el).opacity === "1"),
  );
  const findings = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return result.violations.map((v) => ({
      rule: v.id,
      elements: v.nodes.map((n) => n.target.join(" ")),
      example: v.nodes[0].failureSummary,
    }));
  });
  if (findings.length) accessibility.push({ name, findings });
}
const requests = [];
async function fixture(page) {
  await page.addInitScript(() => {
    let prefs = {
      version: 1,
      step: "welcome",
      finished: false,
      voice: "marin",
      recordByDefault: false,
      autoRecap: false,
      announceByDefault: true,
    };
    let config = {
      host: "sip.telnyx.com",
      caller: "",
      allowlist: [],
      verified: false,
      seconds: 300,
      budget: 1,
      carrierRate: 0,
    };
    let profile = {
      identity: {
        assistant: "Avery",
        owner: "",
        pronunciation: "",
        neutral: false,
      },
      revision: "sample",
      available: [],
    };
    let slots = {
      openai: "missing",
      "sip-user": "missing",
      "sip-password": "missing",
    };
    window.calls = [];
    window.isTauri = true;
    let first = true,
      registrar = true;
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        window.calls.push(cmd);
        switch (cmd) {
          case "snapshot":
            return null;
          case "settings":
            return structuredClone(config);
          case "setup_state":
            return structuredClone(prefs);
          case "credential_status":
            return structuredClone(slots);
          case "assistant_profile":
            return structuredClone(profile);
          case "save_profile":
            profile.identity = args.identity;
            return structuredClone(profile);
          case "save_setup":
            prefs = structuredClone(args.prefs);
            return structuredClone(prefs);
          case "configure":
            config = structuredClone(args.config);
            config.caller = config.caller.replace(/[() .-]/g, "");
            config.allowlist = config.allowlist.map((n) =>
              n.replace(/[() .-]/g, ""),
            );
            return structuredClone(config);
          case "credential":
            if (Object.keys(args).sort().join() !== "clear,slot")
              throw Error("Unexpected credential field");
            slots[args.slot] = args.clear ? "missing" : "stored";
            if (args.slot !== "openai") config.verified = false;
            if (first) {
              first = false;
              throw Error("Stored. Clear the clipboard manually.");
            }
            return;
          case "check_connection":
            if (args.service === "openai")
              return {
                status: "verified",
                message:
                  "This project can access GPT-Live 1.1. No call was placed.",
              };
            if (registrar) {
              registrar = false;
              return {
                status: "inconclusive",
                message: "This registrar did not confirm authentication.",
              };
            }
            return {
              status: "verified",
              message:
                "Telnyx accepted Digest authentication over TLS. Verify outbound routing and SRTP separately.",
            };
          case "discard":
            return;
          case "review":
            return {
              draft: args.draft,
              config,
              profile,
              token: "test-review",
              intro:
                "Hi, I’m Avery, Alex Reed’s AI assistant. I’m calling about a quick sound check.",
              handoff: {
                suffix: null,
                unavailable:
                  "Save a name and personal phone in Profile to enable handoff.",
                automatic: false,
                callback:
                  "Could you call Alex directly at the number you have on file?",
                direct: "Is there a direct number or extension Alex can call?",
              },
              greeting: "Use the reviewed introduction.",
              rules: "Test instructions.",
              expires: Date.now() + 120000,
            };
          default:
            throw Error("Unexpected command " + cmd);
        }
      },
    };
  });
}
async function create(native, width, height, reduce) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(9000);
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === base) return route.continue();
    requests.push(route.request().resourceType());
    return route.abort();
  });
  page.on("pageerror", (err) => errors.push(err.message));
  if (native) await fixture(page);
  await page.goto(base);
  if (width === 1280) await page.addScriptTag({ content: axe.source });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  async function screen(name) {
    await page.evaluate(() => document.fonts.ready);
    if (width === 1280) await audit(page, name);
    if (inspect || capture) {
      await page.waitForTimeout(
        reduce ? 100 : name === "welcome" || name === "assistant" ? 5400 : 650,
      );
    }
    const status = await page.evaluate(() => {
      const el = document.querySelector(".stage-scroll");
      const final = document.querySelector(".step-buttons button:last-child");
      return {
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        over: el ? el.scrollHeight - el.clientHeight : 0,
        footer: !final || final.getBoundingClientRect().bottom <= innerHeight,
      };
    });
    assert.ok(
      status.scroll <= status.width && status.footer,
      JSON.stringify({ name, status }),
    );
    if (inspect) {
      console.log(name, width, "vertical overflow", status.over);
      await page.screenshot({ path: ".qa/" + name + "-" + width + ".png" });
    }
    if (
      capture &&
      width === 1280 &&
      [
        "welcome",
        "assistant",
        "openai",
        "telnyx",
        "limits",
        "privacy",
        "review",
        "authorize",
        "console",
        "example",
      ].includes(name)
    ) {
      await page.screenshot({ path: "docs/images/" + name + ".png" });
    }
  }
  return { page, btn, screen };
}
async function guide(width, height, reduce) {
  const { page, btn, screen } = await create(true, width, height, reduce);
  const go = async (name) => btn(name).click();
  const fill = async (label, value) => page.getByLabel(label).fill(value);
  await btn("Set up live calls").waitFor();
  await screen("welcome");
  if (width === 1280) {
    await btn("Try a free simulation").focus();
    await page.keyboard.press("Tab");
    assert.ok(
      await btn("Set up live calls").evaluate(
        (el) =>
          el === document.activeElement &&
          getComputedStyle(el).outlineStyle === "solid",
      ),
    );
    await page.keyboard.press("Enter");
  } else await go("Set up live calls");
  await page.getByLabel("Assistant name").waitFor();
  const neutral = page.getByRole("button", { name: /^Assistant only/ });
  assert.ok(await neutral.isDisabled());
  await fill("Calling for", "Alex Reed");
  await fill("Name pronunciation", "Reed rhymes with seed");
  await neutral.click();
  assert.equal(await neutral.getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: /^AI assistant/ }).click();
  await screen("assistant");
  await go("Continue");
  await go("See examples");
  await page.getByText("Choose the project to bill").waitFor();
  await go("Next example");
  await page.getByText("Create a key just for Switchboard").waitFor();
  await go("Next example");
  await page.getByText("Move the key to your device").waitFor();
  await go("Back to setup");
  await go("Import Project key");
  await page.getByText(/Clear the clipboard manually/).waitFor();
  await go("Check OpenAI access");
  await page.getByText(/^This project can access/).waitFor();
  await go("Replace Project key");
  assert.equal(await page.getByText(/^This project can access/).count(), 0);
  await go("Check OpenAI access");
  await page.getByText(/^This project can access/).waitFor();
  await screen("openai");
  await go("Continue");
  await go("Import SIP username");
  await go("Import SIP password");
  await go("Check SIP credentials");
  await page.getByText(/did not confirm/).waitFor();
  await go("Check SIP credentials");
  await page.getByText(/accepted Digest/).waitFor();
  await fill("Outbound caller ID", "+1 415 555 0100");
  const confirm = page.getByRole("checkbox", {
    name: /I confirmed this caller ID/,
  });
  await confirm.check();
  await fill("Outbound caller ID", "+1 415 555 0101");
  assert.ok(!(await confirm.isChecked()));
  await confirm.check();
  await go("Replace SIP username");
  assert.ok(!(await confirm.isChecked()));
  assert.equal(await page.getByText(/accepted Digest/).count(), 0);
  await go("Check SIP credentials");
  await page.getByText(/accepted Digest/).waitFor();
  await confirm.check();
  await page.getByRole("button", { name: /Create a SIP connection/ }).click();
  await screen("telnyx");
  await go("See examples");
  await page.getByText("Create a credentials connection").waitFor();
  await go("Next example");
  await page.getByText("Check the secure route").waitFor();
  await go("Next example");
  await page.getByText("Limit outgoing calls").waitFor();
  await screen("example");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await go("Continue");
  await page.getByRole("button", { name: /Quick test/ }).click();
  assert.equal(await page.getByLabel("Time limit").inputValue(), "45");
  await page.getByRole("button", { name: /Long call/ }).click();
  assert.equal(await page.getByLabel("Time limit").inputValue(), "1800");
  assert.equal(await page.getByLabel("Budget").inputValue(), "1.5");
  await page.getByRole("button", { name: /Everyday/ }).click();
  await screen("limits");
  await go("Continue");
  const record = page.getByRole("checkbox", {
    name: /Preselect local recording/,
  });
  await record.waitFor();
  assert.ok(!(await record.isChecked()));
  const recap = page.getByRole("checkbox", {
    name: /Automatically summarize live calls/,
  });
  assert.ok(!(await recap.isChecked()));
  await screen("privacy");
  await recap.check();
  await record.check();
  await page.getByRole("checkbox", { name: /Announce recording/ }).uncheck();
  await page.getByText(/No spoken recording notice/).waitFor();
  await go("Save and exit");
  await go("Settings");
  assert.equal(
    await page.getByText(/Turn off clipboard history and sync/).count(),
    1,
  );
  await go("Setup guide");
  await record.waitFor();
  assert.ok(await record.isChecked());
  assert.ok(await recap.isChecked());
  await go("Continue");
  await fill("Phone to call", "+1 415 555 0101");
  assert.ok(await btn("Prepare test call").isDisabled());
  await fill("Phone to call", "+1 415 555 0142");
  await screen("review");
  await go("Prepare test call");
  await page.getByRole("dialog", { name: "Authorize outbound call" }).waitFor();
  await page.getByText(/AI recap is on/).waitFor();
  await screen("authorize");
  const consent = page.getByRole("checkbox", {
    name: /I have permission to call/,
  });
  assert.ok(
    await consent.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.top >= 0 &&
        r.bottom <= innerHeight &&
        el === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      );
    }),
    "The authorization checkbox must be visible beside the dial action before any scrolling",
  );
  assert.ok(await page.getByRole("button", { name: /^Dial / }).isDisabled());
  assert.equal(await page.getByText(/recording consent is/).count(), 0);
  await go("Back");
  assert.ok(!(await page.getByLabel("Record audio locally").isChecked()));
  await fill("Destination", "+1 415 555 0198");
  await go("Allow this number");
  await page.getByText("Allowed number", { exact: true }).waitFor();
  await go("Settings");
  await go("Limits");
  assert.match(
    await page.getByLabel("Allowed numbers").inputValue(),
    /0142\n\+14155550198/,
  );
  await screen("settings");
  await go("Diagnostics");
  await page.getByText(/accepted Digest/).waitFor();
  await go("Cancel");
  await go("Settings");
  await go("Limits");
  await fill("Time limit", "900");
  await go("Setup guide");
  await btn("Keep editing").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByLabel("Time limit").inputValue(), "900");
  await go("Setup guide");
  await go("Save and open");
  await page.getByText("15:00 max", { exact: true }).waitFor();
  await go("Finish later");
  assert.equal(
    await page.getByLabel("Destination").inputValue(),
    "+1 415 555 0198",
  );
  assert.ok(!(await page.getByLabel("Record audio locally").isChecked()));
  await go("Settings");
  assert.ok(await confirm.isChecked());
  await go("Replace SIP password");
  assert.ok(!(await confirm.isChecked()));
  await go("Cancel");
  await go("Settings");
  assert.ok(!(await confirm.isChecked()));
  await go("Cancel");
  const cmds = await page.evaluate(() => window.calls);
  assert.equal(cmds.filter((c) => c === "review").length, 1);
  assert.ok(!cmds.includes("authorize") && !cmds.includes("control"));
  await page.close();
}
try {
  await server.listen();
  browser = await chromium.launch({ headless: true });
  for (const [w, h] of [
    [1280, 850],
    [920, 650],
    [1600, 1000],
    [390, 844],
  ])
    await guide(w, h, !capture || w !== 1280);
  const { page, btn, screen } = await create(false, 1280, 850, true);
  const epoch = Date.now();
  await page.clock.setFixedTime(new Date(epoch));
  await btn("Try a free simulation").click();
  await btn("End call").waitFor();
  await page.clock.setFixedTime(new Date(epoch + 19900));
  await page.getByRole("log").getByText(/2:30/).waitFor();
  await page.getByText("Free simulation", { exact: true }).first().waitFor();
  await screen("console");
  await btn("End call").click();
  await btn("Set up live calls").click();
  await page.getByLabel("Assistant name").waitFor();
  await page.close();
  assert.deepEqual(errors, []);
  if (accessibility.length) console.log(JSON.stringify(accessibility, null, 2));
  assert.equal(accessibility.length, 0, "Accessibility findings");
  assert.deepEqual(requests, []);
  console.log(
    "Offline onboarding, consent defaults, no-dial diagnostics, self-test review, resume, allowlisting, keyboard focus, accessibility checks, simulation and four viewport sizes passed.",
  );
} finally {
  await browser?.close();
  await server.close();
}
