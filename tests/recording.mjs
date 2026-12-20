// No real call data, carrier, or native credentials. The desktop fixture emits
// two channels of generated PCM. Chromium runs the real Web Audio graph.
import assert from "node:assert/strict";
import axe from "axe-core";

export async function testRecording(browser, origin, bridge) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    errors.push("External request during playback");
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const slider = dialog.getByRole("slider", { name: "Seek recording" });
  const offsets = () => page.evaluate(() => window.recordingFixture.offsets);
  const open = async (variant) => {
    await page.evaluate((name) => {
      window.recordingFixture.variant = name;
      window.recordingFixture.offsets = [];
    }, variant);
    await button("History").click();
    await page.getByRole("button", { name: /^Open summary for/ }).click();
    await dialog.waitFor();
  };
  const back = async () => {
    await button("Done").click();
    await dialog.waitFor({ state: "hidden" });
    await button("Console").click();
  };
  const shot = async (name) => {
    if (!process.argv.includes("--inspect-mail")) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: ".qa/voicemail/" + name + ".png",
      animations: "disabled",
    });
  };
  try {
    await page.addInitScript({ content: bridge });
    await page.goto(origin);
    await page.addScriptTag({ content: axe.source });
    const accent = () => page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase()
    );
    assert.equal(await accent(), "#ff8428");
    await page.keyboard.press("Alt+0");
    assert.equal(await accent(), "#79baff");
    await page.keyboard.press("Alt+o");
    assert.equal(await accent(), "#ff8428");
    await button("Open console").click();
    await page.evaluate(() => {
      const ipc = window.__TAURI_INTERNALS__;
      const invoke = ipc.invoke;
      const fixture = (window.recordingFixture = {
        variant: "",
        offsets: [],
        unexpected: [],
        infos: 0,
      });
      ipc.invoke = async (name, args = {}) => {
        const variant = fixture.variant;
        if (name === "history")
          return [
            {
              id: variant,
              live: true,
              started: Date.now() - 80500,
              phase: "ended",
              destination: "+14155550134",
              voice: "marin",
              elapsed: 80500,
              connected: 2800,
              estimate: 0.06,
              usage: null,
              finalized: false,
              reason: "Voicemail review menu reached",
              session: null,
              recording: variant !== "off",
              saved: variant !== "audio-only",
              transfer: false,
              remoteTurns: 2,
              assistantTurns: 1,
              pickup: "mailboxMenu",
              voicemailStatus: "notSent",
            },
          ];
        if (name === "call_recap") return { state: "local" };
        if (name === "transcript") {
          if (variant === "audio-only") fixture.unexpected.push(name);
          if (variant === "bad-text") throw Error("Transcript unavailable");
          return [
            {
              role: "Remote",
              ms: 41200,
              text: "At the tone, please record your message. When you have finished recording, simply hang up or press pound for further options.",
            },
            {
              role: "Assistant",
              ms: 48400,
              text: "Hi, this is Avery. I'm calling about a package due to arrive on Friday at the old address. Please hold it for pickup at your downtown office. We can collect it at the weekend and will bring the tracking number and a photo ID. Thanks very much for your help.",
            },
            { role: "Remote", ms: 75000, text: "To review, re-record" },
          ];
        }
        if (name === "recording_info") {
          fixture.infos++;
          if (variant === "missing") throw Error("No recording");
          return {
            assistantFrames: variant === "partial" ? 0 : 76800 * 24,
            remoteFrames: 77200 * 24,
            peaks: Array.from({ length: 96 }, (_, i) => [
              i > 59 && i < 85 && variant !== "partial"
                ? 50 + 45 * Math.sin(i * 7)
                : 0,
              i < 59 || i > 92 ? 40 + 30 * Math.sin(i * 3) : 0,
            ]),
            speech:
              variant === "partial" ? null : { startMs: 48640, toneMs: 49400 },
          };
        }
        if (name === "recording_chunk") {
          const { offset, id } = args;
          if (
            id !== variant ||
            !Number.isInteger(offset) ||
            offset < 0 ||
            offset >= 77200 * 24
          )
            fixture.unexpected.push(name);
          fixture.offsets.push(offset);
          if (variant === "broken") return new ArrayBuffer(3);
          const data = new Int16Array(2 * Math.min(96000, 77200 * 24 - offset));
          for (let i = 0; i < data.length; i += 2) {
            data[i] = variant === "partial" ? 0 : Math.sin(i * 0.07) * 700;
            data[i + 1] = Math.sin(i * 0.05) * 450;
          }
          return data.buffer;
        }
        if (
          ["review", "authorize", "approve_transcript", "remove"].includes(name)
        ) {
          fixture.unexpected.push(name);
          throw Error("Unexpected mutation");
        }
        return invoke(name, args);
      };
    });
    await open("both");
    await button("Play recording").waitFor();
    await dialog
      .getByText("Transcript saved locally", { exact: true })
      .waitFor();
    assert.equal(await button("Transcript saved").count(), 0);
    await dialog.getByText("Voicemail attempted", { exact: true }).waitFor();
    await dialog.getByText(/opening may be clipped/).waitFor();
    assert.equal(await dialog.locator("[data-mail-warning]").count(), 0);
    assert.deepEqual(await offsets(), []);
    await shot("replay");
    const words = button("What the assistant said");
    await words.click();
    await dialog
      .locator(".mail-quote")
      .getByText(/tracking number/)
      .waitFor();
    await words.click();
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return result.violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]);
    });
    assert.deepEqual(violations, []);
    await button("Play from 00:47").click();
    await page.waitForFunction(
      () => Number(document.querySelector(".replay-wave input").value) > 48000,
    );
    assert.deepEqual(await offsets(), [47640 * 24, 51640 * 24]);
    for (const side of ["Remote", "Assistant", "Both"]) {
      const control = dialog
        .getByRole("group", { name: "Listen to" })
        .getByRole("button", { name: side });
      await control.click();
      assert.equal(await control.getAttribute("aria-pressed"), "true");
    }
    await button("Pause recording").click();
    const at = Number(await slider.inputValue());
    await slider.press("ArrowRight");
    assert.ok(Math.abs(Number(await slider.inputValue()) - at - 5000) <= 1);
    await button("Play recording from 00:48").click();
    await page.waitForFunction(() =>
      window.recordingFixture.offsets.includes(48150 * 24),
    );
    await button("Pause recording").click();
    await slider.press("End");
    await button("Replay recording").click();
    await page.waitForFunction(() =>
      window.recordingFixture.offsets.includes(0),
    );
    await button("Pause recording").click();
    await slider.press("Home");
    assert.equal(await slider.inputValue(), "0");
    await slider.click();
    assert.ok(Math.abs(Number(await slider.inputValue()) - 38600) < 1000);
    for (const [width, height] of [
      [920, 650],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await shot("replay-" + width);
      assert.ok(
        await dialog
          .locator(".recording-player")
          .evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 &&
              el.getBoundingClientRect().bottom <= innerHeight,
          ),
      );
    }
    await page.setViewportSize({ width: 1280, height: 850 });
    await button("Play recording").click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    assert.equal(await button("Pause recording").count(), 0);
    await button("Cancel").click();
    await button("Play recording").click();
    await back();
    await open("audio-only");
    await button("Play recording").waitFor();
    await dialog.getByText(/Voicemail attempted/).waitFor();
    assert.equal(await dialog.getByText("Transcript saved locally").count(), 0);
    await shot("replay-audio-only");
    await back();
    await open("bad-text");
    await dialog
      .getByText("Saved transcript unavailable", { exact: true })
      .waitFor();
    await button("Play recording").click();
    await page.waitForFunction(
      () => window.recordingFixture.offsets.length === 2,
    );
    await back();
    await open("partial");
    await dialog
      .locator(".recording-player")
      .getByText("Remote only", { exact: true })
      .waitFor();
    await button("Play recording").click();
    await page.waitForFunction(
      () => window.recordingFixture.offsets.length === 2,
    );
    await back();
    await open("broken");
    await button("Play recording").click();
    await dialog.getByText(/Playback stopped/).waitFor();
    await back();
    await open("missing");
    await dialog.getByText(/Recording unavailable/).waitFor();
    assert.equal(await slider.count(), 0);
    await back();
    const before = await page.evaluate(() => window.recordingFixture.infos);
    await open("off");
    await dialog.getByText("Transcript saved locally").waitFor();
    assert.equal(
      await page.evaluate(() => window.recordingFixture.infos),
      before,
    );
    assert.equal(await slider.count(), 0);
    assert.deepEqual(
      await page.evaluate(() => window.recordingFixture.unexpected),
      [],
    );
    assert.deepEqual(errors, []);
    console.log(
      "Local recording replay, channel selection, seeking, voicemail evidence, keyboard and missing audio passed.",
    );
  } finally {
    await page.close();
  }
}
