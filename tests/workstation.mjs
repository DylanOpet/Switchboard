// Exercise the workstation in the isolated browser simulator. Never use an
// authenticated desktop bridge, clipboard, microphone or real destination.
import assert from "node:assert/strict";
import axe from "axe-core";
import { choose } from "./choice.mjs";

const epoch = Date.UTC(2026, 6, 10, 15);
const atEnd = (node) =>
  node.scrollHeight - node.scrollTop <= node.clientHeight + 2;
const focused = (node) => node === document.activeElement;
// A one-word instruction is narrower than its timestamp and receipt. Measure
// the painted bubbles themselves, including the scroll rail's hit area.
async function checkBubbles(viewport, live) {
  await viewport
    .locator(".from-Operator .bubble")
    .filter({ hasText: /^Yes$/ })
    .waitFor();
  const gaps = await viewport.evaluate((el) => {
    const bounds = el.getBoundingClientRect();
    const right = (role) =>
      Array.from(el.querySelectorAll(".from-" + role + " .bubble"), (node) =>
        Math.round(bounds.right - node.getBoundingClientRect().right),
      );
    const first = el
      .querySelector(".from-Remote .bubble")
      .getBoundingClientRect();
    return {
      left: Math.round(first.left - bounds.left),
      assistant: right("Assistant"),
      instructions: right("Operator"),
    };
  });
  assert.ok(gaps.instructions.length >= 2);
  assert.ok(gaps.assistant.length > 0);
  const expected = live ? 40 : gaps.assistant[0];
  assert.ok(
    [...gaps.assistant, ...gaps.instructions].every(
      (gap) => Math.abs(gap - expected) <= 1,
    ),
    JSON.stringify(gaps),
  );
  if (live) assert.equal(gaps.left, 12);
}
const onScreen = (node) => {
  const r = node.getBoundingClientRect();
  return (
    r.left >= 0 &&
    r.right <= innerWidth &&
    r.top >= 0 &&
    r.bottom <= innerHeight &&
    node.contains(
      document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
    )
  );
};

async function accessible(page) {
  const issues = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return report.violations.map((rule) => [
      rule.id,
      rule.nodes.map((n) => n.target),
      rule.nodes[0].failureSummary,
    ]);
  });
  assert.deepEqual(issues, []);
}

export async function testWorkstation(browser, origin, bridge) {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const page = await browser.newPage({
      viewport: { width: 920, height: 650 },
      reducedMotion,
    });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      errors.push("Unexpected external request");
      return route.abort();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const advance = (ms) => page.clock.setFixedTime(new Date(epoch + ms));
    const summary = page.getByRole("dialog", { name: "Call summary" });
    const action = (name) => summary.getByRole("button", { name, exact: true });
    try {
      if (bridge) await page.addInitScript({ content: bridge });
      // The orb only consumes session data. Software-only webviews must
      // retain the call state and controls without a graphics context.
      await page.addInitScript((noWebGL) => {
        window.microphoneRequests = 0;
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = () => {
            window.microphoneRequests++;
            return Promise.reject(new Error("Unexpected microphone request"));
          };
        }
        if (noWebGL) {
          const getContext = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, options) {
            if (type.startsWith("webgl")) return null;
            return getContext.call(this, type, options);
          };
        }
      }, reducedMotion === "reduce");
      await page.goto(origin);
      await page.addScriptTag({ content: axe.source });
      await button("Open console").click();
      if (bridge) {
        // A packaged desktop starts in live mode. Enter simulation explicitly.
        await button("Settings").click();
        await button("Simulate call").click();
        await button("Review simulation").waitFor();
      }
      await page
        .locator(".empty-transcript .call-waiting-symbol .lucide-phone")
        .waitFor();
      const info = button("How session limits work");
      await info.click();
      const limits = page.getByRole("dialog", { name: "Session limits" });
      await limits.getByText("Offline simulation").waitFor();
      if (reducedMotion === "reduce") {
        // The reduced-motion popover replaces the spring with a short fade.
        // Measure contrast after it reaches its final rendered opacity.
        await page.waitForFunction(
          (panel) => {
            for (let node = panel; node; node = node.parentElement) {
              if (getComputedStyle(node).opacity !== "1") return false;
            }
            return true;
          },
          await limits.elementHandle(),
        );
        await accessible(page);
      }
      await page.keyboard.press("Escape");
      await limits.waitFor({ state: "hidden" });
      assert.ok(await info.evaluate(focused));

      // A new selection can interrupt a mark's exit animation. The state
      // and the actual visible tick must agree even after fast changes.
      await button("Settings").click();
      await button("Privacy").click();
      const opt = page.getByRole("checkbox", {
        name: /Automatically summarize/,
      });
      await opt.check();
      await opt.uncheck();
      await opt.check();
      await page.waitForFunction(
        (el) => {
          const mark = el.querySelector("svg");
          if (!mark || el.getAttribute("aria-checked") !== "true") return false;
          const style = getComputedStyle(mark);
          return (
            style.opacity === "1" &&
            style.filter === "none" &&
            mark.getBoundingClientRect().width >= 11 &&
            getComputedStyle(mark.querySelector("path")).stroke !==
              getComputedStyle(el).backgroundColor
          );
        },
        await opt.elementHandle(),
      );
      await button("Cancel").click();
      const objective = page.getByLabel("Call objective");
      await objective.fill("Ask about scheduling.");
      await objective.press("Enter");
      assert.equal(await objective.inputValue(), "Ask about scheduling.\n");
      assert.equal(await page.locator("dialog[open]").count(), 0);
      await advance(0);
      await button("Review simulation").click();
      await button("Start simulation").click();
      const cue = page.locator(".empty-transcript .beui-text-shimmer");
      await page.getByText("Dialing…", { exact: true }).waitFor();
      await advance(1400);
      await page.getByText("Waiting for an answer…").waitFor();
      const effect = await cue.evaluate(
        (el) => getComputedStyle(el).animationName,
      );
      assert.equal(
        effect,
        reducedMotion === "reduce" ? "none" : "beui-text-shimmer",
      );
      await advance(9200);
      const log = page.getByRole("log");
      await log.locator('[data-slot="message-bubble"]').first().waitFor();
      const activity = page
        .getByRole("status")
        .filter({ hasText: "Waiting for a reply" });
      await activity.waitFor();
      assert.equal(await log.getByText(/Waiting for/).count(), 0);
      await advance(10700);
      await activity.waitFor({ state: "hidden" });
      await advance(16500);
      await page.getByText("Waiting for the assistant…").waitFor();
      await advance(28700);
      await log.getByText(/I’ll pass/).waitFor();
      const lines = page.locator(".live-thread .lines");
      await page.waitForFunction(atEnd, await lines.elementHandle());
      const auto = page.getByRole("switch", { name: "Auto-scroll" });
      await auto.click();
      assert.equal(await auto.getAttribute("aria-checked"), "false");
      await lines.focus();
      await page.keyboard.press("Home");
      await page.waitForFunction(
        (el) => el.scrollTop === 0,
        await lines.elementHandle(),
      );
      const editor = page.getByLabel("Assistant context");
      await editor.fill("Check which entrance.");
      await editor.press("Shift+Enter");
      await editor.pressSequentially("Ask for directions.");
      assert.equal(await log.getByText(/entrance/).count(), 0);
      await editor.press("Enter");
      await log.getByText(/Ask for directions/).waitFor();
      assert.equal(await editor.inputValue(), "");
      assert.equal(await log.getByText(/Ask for directions/).count(), 1);
      assert.equal(await lines.evaluate((el) => el.scrollTop), 0);
      await auto.click();
      await page.waitForFunction(atEnd, await lines.elementHandle());
      await button("Interrupt & instruct").click();
      const instruction = page.getByLabel("Assistant instruction");
      await instruction.fill("Yes");
      await instruction.press("Enter");
      await log.getByText("Yes", { exact: true }).waitFor();
      await page.waitForFunction(atEnd, await lines.elementHandle());
      await checkBubbles(lines, true);
      if (
        process.argv.includes("--inspect") &&
        !bridge &&
        reducedMotion === "reduce"
      ) {
        await page.setViewportSize({ width: 1440, height: 1024 });
        await page.waitForFunction(atEnd, await lines.elementHandle());
        await checkBubbles(lines, true);
        await page.screenshot({ path: ".qa/short-instruction.png" });
        await page.setViewportSize({ width: 920, height: 650 });
      }
      await button("Keypad").click();
      await page.keyboard.press("Escape");
      await page
        .getByRole("region", { name: "DTMF keypad" })
        .waitFor({ state: "hidden" });
      assert.ok(await button("Keypad").evaluate(focused));
      await page.setViewportSize({ width: 390, height: 844 });
      await button("Keypad").click();
      await button("#").waitFor();
      assert.ok(await button("End call").evaluate(onScreen));
      await button("End call").click();
      await summary.getByRole("tab", { name: "Transcript" }).click();
      await checkBubbles(summary.locator(".thread-list"), false);
      await action("Save transcript").click();
      await page.locator(".summary-approval button:focus").waitFor();
      assert.ok(await action("Cancel").evaluate(focused));
      if (reducedMotion === "reduce") await accessible(page);
      await page.keyboard.press("Escape");
      await action("Save transcript").waitFor();
      assert.ok(await action("Save transcript").evaluate(focused));
      await action("Delete").click();
      await page.keyboard.press("Enter");
      await action("Delete").waitFor();
      assert.ok(await action("Delete").evaluate(focused));
      await summary.getByText("In memory only").waitFor();
      await action("Done").click();
      await button("Save transcript").click();
      await action("Approve and save").click();
      await summary
        .getByRole("status")
        .filter({
          hasText: bridge ? "Transcript saved locally" : "Saved until reload",
        })
        .waitFor();
      assert.equal(await action("Transcript saved").count(), 0);
      assert.equal(await page.evaluate(() => window.microphoneRequests), 0);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
  await testHistorySearch(browser, origin, bridge);
}

async function testHistorySearch(browser, origin, bridge) {
  const page = await browser.newPage({
    viewport: { width: 1240, height: 820 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6000);
  try {
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    if (bridge) await page.addInitScript({ content: bridge });
    await page.goto(origin + "/?example=appointment");
    await page.addScriptTag({ content: axe.source });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const summary = page.getByRole("dialog", { name: "Call summary" });
    await choose(summary, "Switch simulation example", "support");
    await choose(summary, "Switch simulation example", "inquiry");
    await button("Done").click();
    await button("History").click();
    const table = page.getByRole("table");
    const numbers = table.locator(".destination");
    await numbers.nth(2).waitFor();
    const sort = table.getByRole("button", { name: "Destination" });
    await sort.click();
    const ascending = await numbers.allTextContents();
    assert.deepEqual(ascending, [...ascending].sort());
    await sort.click();
    assert.deepEqual(await numbers.allTextContents(), [...ascending].reverse());
    for (const shortcut of ["Control+f", "Meta+f"]) {
      await page.keyboard.press(shortcut);
      const search = page.getByRole("combobox", { name: "Find a call" });
      await search.fill("no such call");
      await page.getByText("No matching calls").waitFor();
      await search.fill("0182");
      await page.getByRole("option", { name: /0182/ }).waitFor();
      await accessible(page);
      await page.keyboard.press("Enter");
      await summary.getByText("Patio only", { exact: true }).waitFor();
      await page.keyboard.press(shortcut);
      await summary.locator(".thread-find input:focus").waitFor();
      assert.equal(
        await page.getByRole("dialog", { name: "Find a call" }).count(),
        0,
      );
      await button("Done").click();
      assert.ok(await button("Find a call").evaluate(focused));
      await page.setViewportSize({ width: 390, height: 844 });
    }
  } finally {
    await page.close();
  }
}
