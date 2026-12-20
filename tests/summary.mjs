// Browser-only simulations, no provider requests or access to the OS credential store.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { choose } from "./choice.mjs";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import axe from "axe-core";
const base = "http://127.0.0.1:1424";
const server = await createServer({
  envDir: false,
  server: { host: "127.0.0.1", port: 1424, strictPort: true },
});
const inspect = process.argv.includes("--inspect");
if (inspect) await mkdir(".qa/recaps", { recursive: true });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true });
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1250, height: 850 },
    deviceScaleFactor: 1.5,
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === base) return route.continue();
    errors.push("Unexpected external request");
    return route.abort();
  });
  await page.goto(base);
  await page.addScriptTag({ content: axe.source });
  const dialog = page.getByRole("dialog");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const inReport = (name) => dialog.getByRole("button", { name, exact: true });
  const epoch = new Date(2026, 11, 15, 12, 8).getTime();
  const validate = async (key) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector("dialog[open] > section"))
          .opacity === "1",
    );
    if (inspect)
      await dialog.screenshot({
        path: ".qa/recaps/" + key + ".png",
        animations: "disabled",
      });
    const layout = await dialog.evaluate((node) =>
      [
        node,
        ...node.querySelectorAll(
          ".thread-list,.recap-pane,.actions,.thread-tools,.key-fact",
        ),
      ]
        .filter((el) => el.clientWidth > 0)
        .map((el) => [
          el.className,
          el.scrollWidth - el.clientWidth,
          el.scrollHeight - el.clientHeight,
        ]),
    );
    if (inspect) console.log(key, layout);
    assert.ok(
      layout.every(([, x]) => x <= 1),
      key + " horizontal overflow",
    );
    assert.equal(layout[0][2], 0, key + " dialog scroll");
    if (["appointment", "support", "billing", "inquiry"].includes(key))
      assert.ok(
        layout.every(([, , y]) => y <= 1),
        key + " unexpectedly scrolls at desktop size",
      );
    if (
      [
        "appointment",
        "support",
        "compact",
        "mobile",
        "ai",
        "uncertain",
      ].includes(key)
    ) {
      const findings = await page.evaluate(async () =>
        (
          await window.axe.run(document.querySelector("dialog"), {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => [
          v.id,
          v.nodes.map((n) => n.target.join(" ")),
          v.nodes[0].failureSummary,
        ]),
      );
      if (findings.length) errors.push({ key, findings });
    }
  };
  await button("Open console").click();
  await page.clock.setFixedTime(new Date(epoch));
  await button("Review simulation").click();
  await choose(dialog, "Rehearsal", "appointment");
  await button("Start simulation").click();
  await button("Call in progress").waitFor();
  await page.clock.setFixedTime(new Date(epoch + 42000));
  await dialog.getByText("Offered · Not booked").waitFor();
  await validate("appointment");
  const linked = dialog.locator('.stamp[aria-current="true"]');
  const source = dialog.locator('.message[aria-current="true"]');
  const checkSource = async (at) => {
    assert.equal(await linked.locator("time").innerText(), at);
    assert.equal(await source.locator("time").innerText(), at);
    assert.equal(
      await linked.getAttribute("aria-controls"),
      await source.getAttribute("id"),
    );
  };
  await checkSource("00:16");
  await inReport("Show Next step at 00:28").click();
  assert.equal(
    await dialog.locator(".located mark").innerText(),
    "give us a call",
  );
  await checkSource("00:28");
  const taskList = dialog.locator(".summary-tasks");
  const taskToggle = taskList
    .getByRole("button", { name: /Next step/i })
    .first();
  await taskToggle.click();
  await taskList.getByRole("listitem").waitFor({ state: "hidden" });
  await taskToggle.click();
  await taskList.getByRole("listitem").waitFor();
  await checkSource("00:28");
  const search = dialog.getByLabel("Find in call");
  await search.fill("friday");
  assert.equal(await linked.count(), 0);
  await dialog.getByText("1 / 2").waitFor();
  const markedBackgrounds = () =>
    dialog
      .locator(".bubble mark")
      .evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).backgroundColor),
      );
  const clear = "rgba(0, 0, 0, 0)";
  assert.equal((await markedBackgrounds())[1], clear);
  await search.press("Enter");
  await dialog.getByText("2 / 2").waitFor();
  const backgrounds = await markedBackgrounds();
  assert.equal(backgrounds[0], clear);
  assert.notEqual(backgrounds[1], clear);
  await search.press("Shift+Enter");
  await dialog.getByText("1 / 2").waitFor();
  await search.fill("nothing-here");
  await dialog.getByText("No matches").waitFor();
  await search.press("Escape");
  assert.ok(await dialog.isVisible());
  assert.equal(await search.inputValue(), "");
  await checkSource("00:28");
  for (const [id, word] of [
    ["billing", "CR-8042"],
    ["support", "AT-5821"],
    ["inquiry", "Patio only"],
  ]) {
    await choose(dialog, "Switch simulation example", id);
    await dialog.getByText(word, { exact: true }).first().waitFor();
    if (id === "support") {
      await checkSource("00:16");
      await search.fill("anything");
      await inReport("Show Next step at 00:16").click();
      assert.equal(await search.inputValue(), "");
      await checkSource("00:16");
      assert.equal(
        await source.locator("mark").innerText(),
        "a photo of the damage",
      );
      assert.equal(
        await linked.getAttribute("aria-label"),
        "Show Next step at 00:16",
      );
      await inReport("Show Next step at 00:34").click();
      await checkSource("00:34");
    }
    await validate(id);
  }
  await page.setViewportSize({ width: 920, height: 650 });
  await validate("compact");
  await inReport("Show Entrance at 00:19").click();
  await dialog.locator(".thread-list:focus").waitFor();
  await page.keyboard.press("Control+f");
  await dialog.locator(".thread-find input:focus").waitFor();
  await dialog
    .locator(".located mark")
    .getByText("side gate on Pine Street")
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await validate("mobile");
  await dialog.getByRole("tab", { name: "Highlights" }).click();
  await validate("mobile-recap");
  await page.keyboard.press("Control+f");
  await search.waitFor();
  await dialog.locator(".thread-find input:focus").waitFor();
  await page.setViewportSize({ width: 1280, height: 850 });
  await inReport("Save transcript").click();
  await inReport("Approve and save").click();
  await dialog.getByText("Saved until reload").waitFor();
  await button("Done").click();
  await button("New call").click();
  await button("History").click();
  await page
    .locator(".call-history .retained")
    .getByText("Preview only")
    .waitFor();
  await page.locator(".table button").filter({ hasText: "0182" }).click();
  await dialog.getByText("Patio only", { exact: true }).waitFor();
  await inReport("Delete").click();
  await inReport("Confirm deletion").click();
  await dialog.waitFor({ state: "hidden" });
  const metadataRow = page
    .locator(".call-history tbody tr")
    .filter({ hasText: "0136" });
  await metadataRow.getByText("Not saved").waitFor();
  // The accessible destination button also spans the full row.
  const cell = await metadataRow.locator(".retained").boundingBox();
  await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
  await dialog.getByText("No transcript stored").waitFor();
  assert.equal(await dialog.locator(".key-fact").count(), 0);
  await validate("metadata");
  // Exercise the same read-only IPC boundary used by a saved live entry.
  // A fixture supplies all data. Fail on any command that could change a provider.
  await page.addInitScript(() => {
    window.isTauri = true;
    const row = {
      id: "review",
      destination: "+14155550142",
      live: true,
      started: Date.now() - 150000,
      saved: true,
      voice: "marin",
      usage: 144,
      recording: false,
      remoteTurns: 39,
      assistantTurns: 40,
      phase: "ended",
      elapsed: 146500,
      connected: 2500,
      reason: "Ended by remote",
      transfer: false,
      session: "live_fixture",
      estimate: 0.12,
      finalized: true,
    };
    const lines = Array.from({ length: 80 }, (_, i) => ({
      role: i % 2 ? "Remote" : "Assistant",
      text: "Ordinary conversation.",
      ms: i * 1500,
    }));
    lines[2] = { role: "Operator", text: "Check the warranty", ms: 3000 };
    lines[3].text = "Thanks for calling Atlas Audio.";
    lines[73].text =
      "Detailed message. ".repeat(210) +
      "Your case is AT-5821. Send a photo to our team.";
    lines[79].text = "Include your serial number and receipt.";
    const data = {
      name: "Atlas Audio",
      summary:
        "The support team opened case AT-5821 and requested photos and a receipt.",
      highlights: [
        {
          kind: "ticket",
          label: "Support case",
          status: "Awaiting photos",
          line: 73,
          quote: "AT-5821",
          value: "AT-5821",
        },
        {
          kind: "task",
          label: "Next step",
          status: "",
          line: 73,
          quote: "Send a photo",
          value: "Send a photo of the item.",
        },
        {
          kind: "task",
          label: "Next step",
          status: "",
          line: 79,
          quote: "serial number and receipt",
          value: "Include the serial number and receipt.",
        },
      ],
    };
    // Hold the mock in its pending state until the UI has actually shown it.
    window.recapReady = false;
    window.unexpected = [];
    window.transcriptReads = [];
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        switch (cmd) {
          case "snapshot":
            return null;
          case "settings":
            return {
              host: "sip.telnyx.com",
              caller: "",
              allowlist: [],
              seconds: 300,
              verified: false,
              budget: 1,
              carrierRate: 0,
            };
          case "setup_state":
            return {
              version: 1,
              finished: true,
              step: "review",
              voice: "marin",
              autoRecap: false,
              recordByDefault: false,
              announceByDefault: true,
            };
          case "assistant_profile":
            return {
              identity: {
                assistant: "Avery",
                owner: "",
                pronunciation: "",
                neutral: false,
              },
              revision: "sample",
              available: [],
            };
          case "credential_status":
            return {
              openai: "missing",
              "sip-user": "missing",
              "sip-password": "missing",
            };
          case "history":
            return [
              row,
              { ...row, id: "fallback", destination: "+14155550122" },
              {
                ...row,
                id: "check",
                phase: "uncertain",
                saved: false,
                destination: "+14155550111",
                reason: "Connection lost",
              },
              ...Array.from({ length: 250 }, (_, i) => ({
                ...row,
                id: "archive" + i,
                started: row.started - (i + 1) * 3600000,
                destination: i === 249 ? "+14155550197" : "+14155550199",
                saved: false,
                phase: "failed",
              })),
            ];
          case "transcript":
            window.transcriptReads.push(args.id);
            return lines;
          case "call_recap":
            if (args.id === "fallback")
              return {
                state: "unavailable",
                message: "AI recap unavailable. Showing local highlights.",
              };
            return !window.recapReady
              ? { state: "pending" }
              : { state: "ready", data, cost: 0.0003 };
          default:
            window.unexpected.push(cmd);
            throw Error("Unexpected IPC");
        }
      },
    };
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    });
  });
  await page.reload();
  await page.addScriptTag({ content: axe.source });
  await button("History").click();
  const history = (n) =>
    page.locator(".table button").filter({ hasText: n }).click();
  await page
    .locator(".call-history tbody tr")
    .filter({ hasText: "0142" })
    .getByText("Saved", { exact: true })
    .waitFor();
  // A large history should stay virtualized at both row heights. Search
  // every result page without fetching private transcript text.
  const archive = page.locator(".history-grid .overflow-auto");
  const findCall = page.getByRole("combobox", { name: "Find a call" });
  const results = page.getByRole("option");
  for (const width of [920, 390]) {
    await page.setViewportSize({ width, height: width === 920 ? 650 : 844 });
    // The previous row height and virtual offset can briefly agree after
    // resize. Wait for both to reflect the new breakpoint before scrolling.
    await page.waitForFunction(
      (expected) => {
        const node = document.querySelector(".history-grid .overflow-auto");
        const row = node.querySelector("tbody tr[data-selected]");
        return (
          row?.getBoundingClientRect().height === expected &&
          Math.abs(node.scrollHeight / 253 - expected) < 2
        );
      },
      width === 920 ? 62 : 133,
    );
    await archive.evaluate((node) => (node.scrollTop = node.scrollHeight));
    await archive.getByText(/0197/).waitFor();
    assert.equal(
      await archive.locator("table").getAttribute("aria-rowcount"),
      "254",
    );
    assert.match(
      await archive.locator('[aria-rowindex="254"]').textContent(),
      /0197/,
    );
    assert.ok((await archive.locator("tbody .destination").count()) < 60);
    assert.ok(
      await archive.evaluate(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      ),
    );
    await button("Find a call").click();
    await findCall.fill("failed");
    await button("Next page").click();
    await page.locator('[role="option"][aria-posinset="41"]').waitFor();
    assert.equal(await results.count(), 40);
    await page.keyboard.press("PageUp");
    await page.locator('[role="option"][aria-posinset="1"]').waitFor();
    await button("Page 7").click();
    await page.locator('[role="option"][aria-posinset="250"]').waitFor();
    assert.equal(await results.count(), 10);
    assert.ok(
      await dialog.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth + 1 &&
          node.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    if (inspect)
      await dialog.screenshot({
        path: ".qa/recaps/archive-" + width + ".png",
        animations: "disabled",
      });
    await findCall.fill("0197");
    await results.getByText(/0197/).waitFor();
    assert.equal(await results.count(), 1);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await archive.evaluate((node) => (node.scrollTop = 0));
    await archive.getByText(/0142/).waitFor();
  }
  assert.deepEqual(await page.evaluate(() => window.transcriptReads), []);
  await page.setViewportSize({ width: 1280, height: 850 });
  await history("0142");
  await dialog.getByText("Transcript saved locally").waitFor();
  await dialog.getByText("Preparing AI recap…").waitFor();
  await page.evaluate(() => {
    window.recapReady = true;
  });
  await dialog.getByText("AI recap", { exact: true }).waitFor();
  assert.equal(await dialog.locator(".located mark").innerText(), "AT-5821");
  assert.equal(await dialog.getByLabel("Switch simulation example").count(), 0);
  const visibleEvidence = () =>
    page.waitForFunction(() => {
      const box = document
        .querySelector(".thread-list")
        .getBoundingClientRect();
      const mark = document
        .querySelector(".located mark")
        .getBoundingClientRect();
      return mark.top >= box.top && mark.bottom <= box.bottom;
    });
  await visibleEvidence();
  await validate("ai");
  await inReport("Copy Support case").click();
  assert.equal(await page.evaluate(() => window.copied), "AT-5821");
  await inReport("Show Next step at 01:58").click();
  await dialog
    .locator(".located mark")
    .getByText("serial number and receipt")
    .waitFor();
  await visibleEvidence();
  await search.fill("warranty");
  await dialog
    .locator(".located .speaker")
    .getByText("Your instruction")
    .waitFor();
  await visibleEvidence();
  await dialog.getByText("Session details").click();
  await dialog.getByText("$0.000300 est.", { exact: true }).waitFor();
  await inReport("Done").click();
  await history("0122");
  await dialog.getByText(/AI recap unavailable/).waitFor();
  await dialog.getByText("Possible follow-up").first().waitFor();
  await inReport("Done").click();
  await history("0111");
  await inReport("Request hang-up").waitFor();
  assert.equal(await inReport("Delete").count(), 0);
  await validate("uncertain");
  await inReport("I verified the call ended").click();
  await inReport("Confirm resolution").waitFor();
  await inReport("Done").click();
  assert.deepEqual(await page.evaluate(() => window.unexpected), []);
  assert.deepEqual(errors, []);
  console.log(
    "Four simulated summaries, evidence, search, retention, deletion, responsive views and accessibility passed.",
  );
} finally {
  await browser?.close();
  await server.close();
}
