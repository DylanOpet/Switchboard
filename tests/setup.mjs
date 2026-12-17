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
    window.openedGuides = [];
    window.isTauri = true;
    let first = true,
      registrar = true;
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        window.calls.push(cmd);
        switch (cmd) {
          case "open_guide":
            window.openedGuides.push(args.page);
            return;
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
          case "stage_paste":
            if (Object.keys(args).join() !== "slot")
              throw Error("Secret leaked into paste command");
            return args.slot + "-receipt";
          case "discard_paste":
            if (args.id !== args.slot + "-receipt")
              throw Error("Unexpected paste receipt");
            return;
          case "credential":
            if (args.paste && args.paste !== args.slot + "-receipt")
              throw Error("Wrong paste receipt");
            if (
              Object.keys(args).sort().join() !==
              (args.paste ? "clear,paste,slot" : "clear,slot")
            )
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
              voicemailPreview:
                "Hi, I’m Avery, an AI assistant. I’m calling for a quick sound check. Thank you.",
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
    if (["assistant", "owner", "greeting"].includes(name)) {
      const offset = await page.locator(".assistant-stage").evaluate((el) => {
        const left = (selector) =>
          el.querySelector(selector).getBoundingClientRect().left;
        return left(".greeting-bubble .bubble") - left("h1");
      });
      assert.ok(
        Math.abs(offset) < 1,
        name + " greeting must align with its heading",
      );
      assert.equal(
        await page
          .getByRole("navigation", { name: "Setup progress" })
          .getByRole("button")
          .count(),
        6,
      );
    }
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
  const voices = page.getByRole("radiogroup", { name: "Voice" });
  assert.equal(await voices.getByRole("radio").count(), 18);
  assert.equal(await page.getByLabel("Calling for").count(), 0);
  await screen("assistant");
  if (width === 1280) {
    await fill("Assistant name", "   ");
    await go("Continue");
    await page.getByText("Enter an assistant name.").waitFor();
    await fill("Assistant name", "Avery");
    await voices.getByRole("radio", { name: "Marin" }).press("ArrowDown");
    assert.equal(
      await voices
        .getByRole("radio", { name: "Cedar" })
        .getAttribute("aria-checked"),
      "true",
    );
    await go("Continue");
    await page.getByLabel("Calling for").waitFor();
    await go("Save and exit");
    await go("Settings");
    await go("Setup guide");
    await page.getByLabel("Calling for").waitFor();
    await go("Back");
    await voices.getByRole("radio", { name: "Cedar", checked: true }).waitFor();
    await voices.getByRole("radio", { name: "Marin" }).click();
  }
  await go("Continue");
  await page.getByLabel("Calling for").waitFor();
  await go("Continue");
  const neutral = page.getByRole("radio", { name: /^Assistant only/ });
  await neutral.waitFor();
  assert.ok(await neutral.isDisabled());
  await go("Back");
  await fill("Calling for", "Alex Reed");
  await fill("Name pronunciation", "Reed rhymes with seed");
  await screen("owner");
  await go("Continue");
  await neutral.click();
  assert.equal(await neutral.getAttribute("aria-checked"), "true");
  const greeting = page.locator(".greeting-bubble .sr-only");
  assert.match(await greeting.innerText(), /Alex Reed’s assistant/);
  await page.getByRole("radio", { name: /^AI assistant/ }).click();
  assert.match(await greeting.innerText(), /Alex Reed’s AI assistant/);
  await screen("greeting");
  await go("Continue");
  await go("See examples");
  await page.getByText("Choose the project to bill").waitFor();
  await go("Next example");
  await page.getByText("Create a key just for Switchboard").waitFor();
  await go("Next example");
  await page.getByText("Move the key to your device").waitFor();
  await go("Back to setup");
  const key = page.locator("#secret-openai");
  assert.equal(await key.getAttribute("type"), "password");
  assert.equal(await btn("Check OpenAI access").count(), 0);
  async function pasteExample() {
    const prevented = await key.evaluate((input) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "example input");
      return !input.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    assert.equal(prevented, true);
    await page.getByText("Ready to import", { exact: true }).waitFor();
    assert.equal(await key.inputValue(), "••••••••••••");
  }
  await pasteExample();
  await key.press("Backspace");
  assert.equal(await key.inputValue(), "");
  await pasteExample();
  await key.press("Enter");
  await page.getByText(/Clear the clipboard manually/).waitFor();
  await go("Check OpenAI access");
  await page.getByText(/^This project can access/).waitFor();
  await go("Replace Project key");
  assert.equal(await page.getByText(/^This project can access/).count(), 0);
  await go("Check OpenAI access");
  await page.getByText(/^This project can access/).waitFor();
  await screen("openai");
  await go("Continue");
  const telnyx = page.getByRole("navigation", { name: "Telnyx setup" });
  const tab = page.getByRole("navigation", { name: "Setup progress" });
  async function carrierScreen(label, id, action) {
    await telnyx
      .locator('button[aria-current="step"]')
      .filter({ hasText: label })
      .waitFor();
    assert.equal(await tab.getByRole("button").count(), 6);
    assert.equal(await telnyx.getByRole("button").count(), 5);
    await tab
      .locator('button[aria-current="step"]')
      .filter({ hasText: "Telnyx" })
      .waitFor();
    await go(action);
    assert.equal(await page.evaluate(() => window.openedGuides.at(-1)), id);
  }
  await carrierScreen("Number", "telnyxNumbers", "Open My Numbers");
  assert.equal(await page.locator("input[type=password]").count(), 0);
  await screen("telnyx");
  if (width === 1280) {
    await go("Verified Numbers");
    await page.locator(".carrier-help summary").click();
    await go("Account Levels");
    await go("Verification help");
    assert.deepEqual(await page.evaluate(() => window.openedGuides.slice(-3)), [
      "telnyxVerifiedNumbers",
      "telnyxLevels",
      "telnyxVerification",
    ]);
    await page.locator(".carrier-help summary").click();
  }
  assert.equal(
    await page.getByRole("textbox", { name: "Outbound caller ID" }).count(),
    0,
  );
  await go("See examples");
  await page.getByText("Get two numbers ready").waitFor();
  await go("Next example");
  await page.getByText("Create a credentials connection").waitFor();
  await go("Next example");
  await page.getByText("Check the secure route").waitFor();
  await go("Next example");
  await page.getByText("Limit outgoing calls").waitFor();
  await screen("example");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await go("Next step");
  await carrierScreen("SIP", "telnyxConnections", "Open SIP Trunking");
  if (width === 1280) {
    await go("Save and exit");
    await go("Settings");
    await go("Setup guide");
    await btn("Import SIP username").waitFor();
    await go("See examples");
    await page.getByText("Create a credentials connection").waitFor();
    await page.keyboard.press("Escape");
  }
  await screen("sip");
  await go("Import SIP username");
  await go("Import SIP password");
  await go("Check SIP credentials");
  await page.getByText(/did not confirm/).waitFor();
  await go("Check SIP credentials");
  await page.getByText(/accepted Digest/).waitFor();
  await go("Next step");
  await carrierScreen("Security", "telnyxConnections", "Open SIP Trunking");
  await screen("security");
  if (width === 1280) {
    await go("See examples");
    await page.getByText("Check the secure route").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".carrier-help summary").click();
    await go("Telnyx encryption guide");
    assert.equal(
      await page.evaluate(() => window.openedGuides.at(-1)),
      "telnyxSecurity",
    );
  }
  await go("Next step");
  await carrierScreen(
    "Outbound",
    "telnyxProfiles",
    "Open Outbound Voice Profiles",
  );
  await screen("outbound");
  await go("Next step");
  await carrierScreen("Caller ID", "telnyxNumbers", "Open My Numbers");
  const lineField = page.getByRole("textbox", { name: "Outbound caller ID" });
  await lineField.fill("+1 415 555 0100");
  const confirm = page.getByRole("checkbox", {
    name: /I confirmed this caller ID/,
  });
  await confirm.check();
  await lineField.fill("+1 415 555 0101");
  await confirm.waitFor();
  assert.ok(!(await confirm.isChecked()));
  await confirm.check();
  await go("Back");
  await btn("Open Outbound Voice Profiles").waitFor();
  await go("SIP");
  await go("Replace SIP username");
  assert.equal(await page.getByText(/accepted Digest/).count(), 0);
  await go("Check SIP credentials");
  await page.getByText(/accepted Digest/).waitFor();
  await go("Caller ID");
  await confirm.waitFor();
  assert.ok(!(await confirm.isChecked()));
  assert.equal(await lineField.inputValue(), "+1 (415) 555-0101");
  await confirm.check();
  await screen("callerId");
  await go("Continue");
  await page.getByRole("radio", { name: /Quick test/ }).click();
  assert.equal(await page.getByLabel("Time limit").inputValue(), "45");
  await page.getByRole("radio", { name: /Long call/ }).click();
  assert.equal(await page.getByLabel("Time limit").inputValue(), "1800");
  assert.equal(await page.getByLabel("Budget").inputValue(), "1.5");
  await page.getByRole("radio", { name: /Everyday/ }).click();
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
  assert.equal(await page.locator(".guide-form [data-slot=card]").count(), 3);
  await page
    .getByText("Automatically summarize live calls", { exact: true })
    .click({ force: true });
  assert.ok(await recap.isChecked(), "Pressing the card selects its checkbox");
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
  await page.getByRole("option", { name: /Add to allowed numbers/ }).click();
  const quick = page.getByRole("dialog", { name: "Add allowed number" });
  assert.equal(
    await quick.getByLabel("Phone number").inputValue(),
    "+1 (415) 555-0198",
  );
  await quick.getByLabel("Display name").fill("Sample contact");
  await quick.getByRole("button", { name: "Add number", exact: true }).click();
  await page.getByText("Allowed · Sample contact", { exact: true }).waitFor();
  await go("Settings");
  await go("Allowed numbers");
  const allowedTable = page.getByRole("table", { name: "Allowed numbers" });
  await allowedTable.getByText(/0142/).waitFor();
  await allowedTable.getByText(/0198/).waitFor();
  const tableSpace = page.locator(".allowed-table-space");
  const initialTableHeight = (await tableSpace.boundingBox()).height;
  await go("Add number");
  const editor = page.getByRole("dialog", { name: "Add allowed number" });
  await editor.getByLabel("Display name").fill("Sample office");
  const phoneInput = editor.getByLabel("Phone number");
  assert.equal(await phoneInput.inputValue(), "+1");
  await phoneInput.click();
  await phoneInput.pressSequentially("4155550123");
  assert.equal(await phoneInput.inputValue(), "+1 (415) 555-0123");
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await phoneInput.evaluate((input) => input.setSelectionRange(8, 8));
  await phoneInput.press("Backspace");
  assert.equal(await phoneInput.inputValue(), "+1 (415) 550-123");
  await phoneInput.fill("+44 20 7946 0958");
  assert.equal(await phoneInput.inputValue(), "+44 20 7946 0958");
  await phoneInput.fill("");
  await phoneInput.fill("4155550123");
  assert.equal(await phoneInput.inputValue(), "+1 (415) 555-0123");
  await phoneInput.fill("+1 415 555 0123");
  await editor.getByRole("button", { name: "Add number", exact: true }).click();
  await allowedTable.getByText("Sample office").waitFor();
  assert.equal((await tableSpace.boundingBox()).height, initialTableHeight);
  await allowedTable
    .getByRole("button", { name: "Edit Sample office" })
    .click();
  const editNumber = page.getByRole("dialog", { name: "Edit allowed number" });
  await editNumber.getByLabel("Display name").fill("Office");
  await editNumber.getByRole("button", { name: "Save number" }).click();
  await allowedTable.getByText("Office", { exact: true }).waitFor();
  await go("Save settings");
  await go("Settings");
  await go("Allowed numbers");
  await allowedTable.getByText("Office", { exact: true }).waitFor();
  await allowedTable.getByRole("button", { name: "Remove Office" }).click();
  assert.equal(
    await allowedTable.getByText("Office", { exact: true }).count(),
    0,
  );
  await go("Save settings");
  await go("Settings");
  await go("Allowed numbers");
  assert.equal(
    await allowedTable.getByText("Office", { exact: true }).count(),
    0,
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
    "+1 (415) 555-0198",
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
async function walkthroughs() {
  const { page, btn } = await create(false, 1280, 850, false);
  const player = page.locator(".setup-film");
  const heading = page.getByRole("heading", { level: 1 });
  await page.goto(base + "/?setup=openai");
  await page.locator(".setup-film[data-playing=true]").waitFor();
  assert.equal(await page.locator("#secret-openai").isDisabled(), true);
  assert.equal(await btn("Import Project key").isDisabled(), true);
  assert.equal(await btn("Check OpenAI access").count(), 0);
  const progress = () =>
    player.locator(".film-track span").first().getAttribute("style");
  await page.waitForFunction(
    () =>
      document.querySelector(".film-track span")?.style.transform !==
      "scaleX(0)",
  );
  await btn("Pause example").click();
  const paused = await progress();
  await page.waitForTimeout(180);
  assert.equal(await progress(), paused);
  await btn("Copy your key once.").click();
  assert.equal(await player.getAttribute("data-chapter"), "2");
  await btn("Play example").click();
  await btn("See examples").click();
  await page.locator(".setup-film[data-playing=false]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".setup-film[data-playing=true]").waitFor();
  await btn("Paste, import, then check access.").click();
  await btn("Replay example").waitFor();
  await btn("Replay example").click();
  assert.equal(await player.getAttribute("data-chapter"), "0");
  await page.goto(base + "/?setup=telnyx");
  await player.locator(".film-track button").last().click();
  await page.locator(".film-telnyx[data-chapter='2']").waitFor();
  await page
    .locator(".film-telnyx[data-chapter='0'][data-playing=true]")
    .waitFor();
  await btn("Pause example").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [name, count] of [
    ["telnyx", 3],
    ["sip", 6],
    ["security", 3],
    ["outbound", 6],
    ["callerId", 4],
    ["limits", 3],
    ["review", 4],
  ]) {
    await page.goto(base + "/?setup=" + name);
    await heading.waitFor();
    await page.locator(".setup-film[data-playing=false]").waitFor();
    assert.equal(await player.locator(".film-track button").count(), count);
    if (name === "sip") {
      assert.equal(
        await page.locator("input[type=password]:disabled").count(),
        2,
      );
    }
    if (name === "callerId") {
      assert.equal(await page.getByRole("checkbox").count(), 0);
      await page.getByRole("textbox", { name: "Outbound caller ID" }).waitFor();
    }
    if (name === "limits") {
      await page.getByLabel("Budget ($)").fill("0.10");
      await player
        .locator("svg text")
        .filter({ hasText: "02:00 / 05:00" })
        .waitFor();
      await page.getByLabel("Budget ($)").fill("");
      await player.getByText("Check your limits").waitFor();
    }
    for (let i = 0; i < count; i++) {
      await player.locator(".film-track button").nth(i).click();
      assert.equal(await player.getAttribute("data-chapter"), String(i));
    }
  }
  await page.close();
}

try {
  await server.listen();
  browser = await chromium.launch({ headless: true });
  await walkthroughs();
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
