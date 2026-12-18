// Run on a fresh, local-only page. The optional fixture implements the
// desktop IPC boundary using the browser-only simulator in memory.
import assert from "node:assert/strict";
import { choose } from "./choice.mjs";
import axe from "axe-core";

export async function testVoicemail(browser, origin, bridge) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    errors.push("External request during offline test");
    return route.abort();
  });
  const dialog = page.getByRole("dialog");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const phase = (name) =>
    page.locator(".readout").getByText(name, { exact: true }).waitFor();
  const log = page.getByRole("log");
  const preview = page.getByRole("group", { name: "Voicemail preview" });
  let epoch = Date.UTC(2026, 6, 10, 15);
  const advance = (elapsed) =>
    page.clock.setFixedTime(new Date(epoch + elapsed));
  // A beUI select briefly paints its previous value while crossfading.
  const settled = () =>
    page.waitForFunction(
      () =>
        [...document.querySelectorAll(".sb-choice-trigger")].every(
          (el) =>
            !el.getClientRects().length ||
            el.querySelectorAll(":scope > span:first-of-type > span").length <=
              1,
        ) &&
        [...document.querySelectorAll('.sb-options[aria-hidden="true"]')].every(
          (el) =>
            !el.getClientRects().length ||
            Number(getComputedStyle(el).opacity) === 0,
        ) &&
        !document
          .getAnimations()
          .some(
            (a) =>
              a.playState === "running" &&
              a.effect?.getComputedTiming().endTime < 1200 &&
              a.effect?.target?.closest(
                ".sb-choice, .dialog-body, .voicemail-editor",
              ),
          ),
    );
  const shot = async (name) => {
    if (!process.argv.includes("--inspect-mail")) return;
    await page.evaluate(() => document.fonts.ready);
    await settled();
    await page.screenshot({ path: ".qa/voicemail/" + name + ".png" });
  };
  const audit = async () => {
    await settled();
    const errors = await page.evaluate(async () => {
      const results = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return results.violations.map((rule) => [
        rule.id,
        rule.nodes[0].target,
        rule.nodes[0].failureSummary,
      ]);
    });
    assert.deepEqual(errors, []);
  };
  const rehearse = async (scenario, script) => {
    epoch += 2_000_000;
    await advance(0);
    await button("Review simulation").click();
    await choose(dialog, "Rehearsal", scenario);
    assert.equal(
      await dialog.getByRole("button", { name: /^Dial / }).count(),
      0,
    );
    if (script) {
      await dialog.getByText(script, { exact: true }).waitFor();
      await shot("review");
      await audit();
    }
    await button("Start simulation").click();
    await button("Call in progress").waitFor();
    await advance(3000);
    await phase("Call screening");
    assert.ok(await button("Transfer").isDisabled());
    assert.ok(await button("End call").isEnabled());
    await advance(8200);
    await phase("Waiting for recipient");
  };
  const reset = async () => {
    await button("Done").click();
    await button("New call").click();
    await button("Review simulation").waitFor();
  };
  try {
    if (bridge) await page.addInitScript({ content: bridge });
    await page.goto(origin);
    await page.addScriptTag({ content: axe.source });
    await button("Open console").click();
    if (bridge) {
      await button("Settings").click();
      await button("Simulate call").click();
    }
    await button("Review simulation").waitFor();
    await button("Settings").click();
    await button("Limits").click();
    await dialog.getByRole("radio", { name: /Long call/ }).click();
    await button("Save settings").click();
    await dialog.waitFor({ state: "hidden" });
    await page
      .locator("aside .session")
      .getByText("30:00", { exact: true })
      .waitFor();
    const objective = page.getByRole("textbox", { name: "Call objective" });
    const splitBody = page.getByLabel("Message after greeting");
    const instructions =
      "Cancel all remaining appointments. No need to reschedule.";
    const words =
      "I’m following up on the email about our studio booking. Please cancel the Friday session and all remaining sessions at this location. There’s no need to move the reservations to another studio. Please send a confirmation to the address you already have on file. Thanks for all your help over the past year, and happy holidays.";
    await objective.fill(instructions + "\n\n" + words);
    await splitBody.waitFor();
    assert.equal(await objective.inputValue(), instructions);
    assert.equal(await splitBody.inputValue(), words);
    await page
      .locator("aside .mail-preview")
      .getByText(words, { exact: false })
      .waitFor();
    await shot("paragraph");
    await button("Review simulation").click();
    await choose(dialog, "Rehearsal", "voicemail");
    await dialog.getByText(instructions, { exact: true }).waitFor();
    await dialog.getByText(words, { exact: false }).waitFor();
    await shot("paragraph-review");
    await button("Back").click();
    await button("Undo").click();
    assert.equal(await objective.inputValue(), instructions + "\n\n" + words);
    await objective.press("End");
    await objective.press("!");
    assert.equal(
      await objective.inputValue(),
      instructions + "\n\n" + words + "!",
    );
    await objective.fill(instructions);
    await objective.press("Enter");
    await objective.press("Enter");
    await page.keyboard.type("Please cancel the visits.");
    assert.equal(await splitBody.inputValue(), "Please cancel the visits.");
    await splitBody.fill("x".repeat(1201));
    assert.ok(await button("Review simulation").isDisabled());
    await splitBody.fill("Please cancel the visits.");
    await objective.fill("Other notes.\n\nKeep this private.");
    assert.equal(await splitBody.inputValue(), "Please cancel the visits.");
    await button("Undo").click();
    await objective.fill("Reschedule a dentist appointment. Account ID 19377.");
    const disclosure = page.locator(".voicemail-editor .disclosure");
    await disclosure.click();
    const draft = page.locator("aside .mail-preview");
    await draft.getByText(/rescheduling an appointment/).waitFor();
    assert.doesNotMatch(await draft.innerText(), /19377|dentist/);
    await choose(page, "Voicemail action", "custom");
    const body = page.getByLabel("Message after greeting");
    await body.fill("Could we move the appointment to Friday?");
    await choose(page, "Callback number", "+14155550188");
    const message =
      "Hi, I’m Avery, an AI assistant. Could we move the appointment to Friday? Please call back at +1 (415) 555-0188. Thank you.";
    await preview.getByText(message, { exact: true }).waitFor();
    await draft.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("composer");
    await audit();
    await page.getByLabel("Destination").fill("+14155550154");
    assert.doesNotMatch(await draft.innerText(), /0188/);
    await choose(page, "Callback number", "+14155550188");
    await disclosure.click();
    await rehearse("voicemail", message);
    await page.getByLabel("Assistant context").fill("Friday works.");
    await button("Send context").click();
    await log.getByText("Friday works.", { exact: true }).waitFor();
    assert.equal(await log.locator(".from-Assistant").count(), 1);
    await advance(11000);
    await phase("Waiting for recipient");
    await log.getByText(/Please stay on the line/).waitFor();
    assert.equal(await log.getByText(message, { exact: true }).count(), 0);
    await advance(13500);
    await phase("Voicemail greeting");
    assert.equal(await button("Send prepared voicemail now").count(), 0);
    await log
      .getByText(/leave an additional message, please reply after the tone/)
      .waitFor();
    await advance(14900);
    await phase("Waiting for tone");
    assert.ok(await button("Send prepared voicemail now").isEnabled());
    await shot("tone");
    assert.equal(await log.getByText(message, { exact: true }).count(), 0);
    assert.ok(await button("Keypad").isDisabled());
    assert.ok(await page.getByLabel("Assistant context").isDisabled());
    await advance(18400);
    await phase("Leaving message");
    assert.equal(await button("Send prepared voicemail now").count(), 0);
    assert.equal(await log.getByText(message, { exact: true }).count(), 1);
    await advance(23000);
    await dialog.getByText("Simulated voicemail complete").waitFor();
    await dialog
      .getByRole("button", { name: "Show voicemail at 00:15" })
      .click();
    await dialog
      .locator(".thread-list .located")
      .getByText(message, { exact: true })
      .waitFor();
    await shot("summary");
    assert.equal(await dialog.getByText(/Possible follow-up/).count(), 0);
    await reset();
    await page.setViewportSize({ width: 920, height: 650 });
    await rehearse("voicemail");
    await advance(14900);
    await phase("Waiting for tone");
    const manual = button("Send prepared voicemail now");
    await shot("manual");
    await audit();
    await manual.click();
    await phase("Leaving message");
    await advance(18000);
    assert.equal(await log.locator(".from-Assistant").count(), 2);
    assert.equal(await manual.count(), 0);
    await advance(22200);
    await dialog.getByText("Simulated voicemail complete").waitFor();
    await reset();
    await rehearse("screeningTimeout");
    await advance(37500);
    await page.getByText("Still waiting · Ending in").waitFor();
    await page
      .getByLabel("Assistant context")
      .fill("Wait for them to pick up.");
    await button("Send context").click();
    await log.getByText("Your context").waitFor();
    await advance(67500);
    await page.getByText("No answer · Ending in").waitFor();
    await page.locator(".pickup-status time").getByText("00:30").waitFor();
    await shot("screening");
    await audit();
    assert.ok(
      await page
        .locator("main")
        .evaluate(
          (el) =>
            el.scrollHeight <= el.clientHeight + 1 &&
            el.scrollWidth <= el.clientWidth + 1,
        ),
    );
    await advance(97500);
    await dialog.getByText("No answer after screening").waitFor();
    await reset();
    await rehearse("screeningTimeout");
    await button("Keep waiting").click();
    await page.getByText(/Screening timer off/).waitFor();
    await advance(101000);
    await phase("Waiting for recipient");
    await button("Person answered").click();
    await phase("In conversation");
    assert.ok(await button("Transfer").isEnabled());
    await advance(1_799_500);
    await page
      .locator(".readout time")
      .getByText("29:59", { exact: true })
      .first()
      .waitFor({ state: "attached" });
    await phase("In conversation");
    await advance(1_800_000);
    await dialog.getByText("Time limit reached").first().waitFor();
    await reset();
    await rehearse("screening");
    await advance(16100);
    await phase("In conversation");
    await advance(23400);
    await phase("On hold");
    await button("Interrupt & instruct").click();
    await page.getByLabel("Assistant instruction").fill("Ask for the total.");
    await button("Send instruction").click();
    await log.getByText("Your instruction").waitFor();
    await button("Send context").waitFor();
    await advance(31100);
    await phase("In conversation");
    await button("End call").click();
    await reset();
    await disclosure.click();
    await choose(page, "Voicemail action", "none");
    await draft.getByText("No voicemail", { exact: true }).waitFor();
    await disclosure.click();
    await rehearse("voicemail");
    await advance(14500);
    await dialog
      .getByText("Voicemail detected · No message requested")
      .waitFor();
    assert.equal(await dialog.locator(".from-Assistant").count(), 1);
    await reset();
    await button("Settings").click();
    await button("Limits").click();
    assert.equal(await dialog.getByLabel("Time limit").inputValue(), "1800");
    assert.equal(await dialog.getByLabel("Budget").inputValue(), "1.5");
    await shot("limits");
    await choose(dialog, "Silence after call screening", "60");
    await button("Save settings").click();
    await dialog.waitFor({ state: "hidden" });
    await page
      .locator("aside .session")
      .getByText("30:00", { exact: true })
      .waitFor();
    await rehearse("screeningTimeout");
    await advance(67500);
    await dialog.getByText("No answer after screening").waitFor();
    if (bridge) {
      // History must warn even when the operator didn't save a transcript.
      // Only fake a historical row, never authorize a live draft.
      await button("Done").click();
      await page.evaluate(() => {
        const ipc = window.__TAURI_INTERNALS__;
        const invoke = ipc.invoke;
        ipc.invoke = async (name, args) => {
          if (name !== "history") return invoke(name, args);
          return [
            {
              id: "missed-mailbox",
              live: true,
              started: Date.now() - 75000,
              phase: "ended",
              destination: "+14155550134",
              voice: "marin",
              elapsed: 74000,
              connected: 2000,
              estimate: 0.06,
              usage: null,
              finalized: false,
              reason: "Voicemail review menu reached",
              session: null,
              recording: false,
              saved: false,
              transfer: false,
              remoteTurns: 4,
              assistantTurns: 1,
              pickup: "mailboxMenu",
              voicemailStatus: "notSent",
            },
          ];
        };
      });
      await button("History").click();
      await page.getByRole("button", { name: /^Open summary for/ }).click();
      const warning = dialog.locator("[data-mail-warning]");
      await warning
        .getByText("Voicemail unverified", { exact: true })
        .waitFor();
      assert.match(
        await warning.getByRole("status").innerText(),
        /couldn’t verify a spoken message/,
      );
      assert.equal(await dialog.getByText(/Next steps?/).count(), 0);
      await shot("missed");
      await audit();
    }
    assert.deepEqual(errors, []);
    console.log(
      "Voicemail preview, simulated mailbox, unbroken quiet context, timeout, override, hold, limits and accessibility passed.",
    );
  } finally {
    await page.close();
  }
}
