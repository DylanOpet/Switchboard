// No Tauri bridge, credentials or calls. The default suite is fully offline.
// --samples opts into checking the public OpenAI media files in a muted browser.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { choose } from "./choice.mjs";

const samples = process.argv.includes("--samples");
const inspect = process.argv.includes("--inspect");
if (inspect) await mkdir(".qa", { recursive: true });
const host = "127.0.0.1";
const server = await createServer({
  envDir: false,
  server: { host, port: 1426, strictPort: true, hmr: false, watch: null },
});

// Exercise the real browser decoder and analyser, even when offline.
function fixture() {
  const seconds = 12,
    rate = 24000;
  const buf = Buffer.alloc(44 + seconds * rate * 2);
  buf.write("RIFF");
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(buf.length - 44, 40);
  for (let offset = 44; offset < buf.length; offset += 2)
    buf.writeInt16LE(
      Math.round(6144 * Math.sin((offset * Math.PI) / 60)),
      offset,
    );
  return buf;
}

let browser;
try {
  await server.listen();
  const origin = "http://" + host + ":" + server.httpServer.address().port;
  browser = await chromium.launch({ args: ["--mute-audio"] });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  page.setDefaultTimeout(samples ? 22000 : 6500);
  const errors = [],
    urls = [];
  let mode = samples ? "network" : "fixture";
  const body = fixture();
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (
      !/^https:\/\/cdn\.openai\.com\/API\/voice-previews\/[a-z]+\.(flac|wav)$/.test(
        req.url(),
      ) ||
      req.method() !== "GET" ||
      req.resourceType() !== "media" ||
      ["authorization", "referer", "cookie"].some((h) => h in req.headers())
    ) {
      errors.push("Unexpected request to " + url.origin);
      return route.abort();
    }
    urls.push(req.url());
    if (mode === "network") return route.continue();
    if (mode === "error") return route.abort();
    if (mode === "pending") return;
    return route.fulfill({
      body,
      contentType: "audio/wav",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.players = [];
    window.durations = [];
    HTMLMediaElement.prototype.play = function () {
      window.players.push(this);
      window.peak = 0;
      this.addEventListener(
        "ended",
        () => window.durations.push(this.currentTime),
        { capture: true, once: true },
      );
      return play.call(this);
    };
    const read = AnalyserNode.prototype.getFloatTimeDomainData;
    AnalyserNode.prototype.getFloatTimeDomainData = function (pcm) {
      read.call(this, pcm);
      window.peak = Math.max(window.peak, ...pcm);
    };
    const draw = CanvasRenderingContext2D.prototype.stroke;
    window.frames = 0;
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (this.canvas.matches(".voiceprint.single")) window.frames++;
      return draw.apply(this, args);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const onlyStopIcon = async (control) => {
    await control.locator("svg.lucide-square").waitFor();
    assert.equal(
      await control
        .locator("svg, .sample-progress, [role=progressbar]")
        .count(),
      1,
    );
  };
  const play = async (name) => {
    await button("Play " + name + " sample").click();
    await onlyStopIcon(button("Stop " + name + " sample"));
    await page.waitForFunction(() => window.players.at(-1).currentTime > 0.08);
    assert.equal(
      await page.evaluate(
        () => window.players.filter((el) => !el.paused).length,
      ),
      1,
    );
  };
  const released = () =>
    page.waitForFunction(() =>
      window.players.every((el) => el.paused && !el.hasAttribute("src")),
    );
  await page.goto(origin + "/?setup=assistant");
  // Allow Vite to optimize dependencies on a cold runner.
  await button("Play Marin sample").waitFor({ timeout: 30000 });
  assert.deepEqual(urls, []);
  const voices = page
    .getByRole("radiogroup", { name: "Voice" })
    .getByRole("radio");
  const names = await voices.evaluateAll((rows) =>
    rows.map(
      (r) =>
        document.getElementById(r.getAttribute("aria-labelledby")).textContent,
    ),
  );
  assert.equal(names.length, 18);
  if (samples) {
    for (const name of names) {
      await play(name);
      await page.waitForFunction(() => window.peak > 0.003);
      await button("Play " + name + " sample").waitFor();
      await released();
      const duration = await page.evaluate(() => window.durations.shift());
      assert.ok(
        Number.isFinite(duration) && duration > 0,
        name + " did not finish playback",
      );
      console.log(
        name,
        duration.toFixed(2) + "s",
        "played to completion with nonzero audio",
      );
    }
    assert.equal(new Set(urls).size, names.length);
  } else {
    const readFrames = () => page.evaluate(() => window.frames);
    const animation = await page
      .locator(".greeting-word")
      .evaluateAll((words) =>
        words.map((word) => [
          getComputedStyle(word).animationName,
          parseFloat(getComputedStyle(word).animationDelay),
        ]),
      );
    assert.equal(animation[0][0], "reveal-greeting");
    assert.ok(animation.length >= 2 && animation[1][1] > animation[0][1]);
    await page.waitForFunction(() => performance.now() > 5500);
    await page.waitForFunction(
      (last) => window.frames > last,
      await readFrames(),
    );
    await button("Pause waveform").click();
    await button("Resume waveform").waitFor();
    // Let the static frame settle, then observe multiple animation frames.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const last = await readFrames();
    await page.waitForTimeout(160);
    assert.equal(await readFrames(), last);
    await button("Resume waveform").click();
    await button("Play Marin sample").focus();
    await page.keyboard.press("End");
    assert.equal(
      await button("Play Cinder sample").evaluate(
        (el) => el === document.activeElement,
      ),
      true,
    );
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    await onlyStopIcon(button("Stop Cedar sample"));
    assert.equal(await voices.first().getAttribute("aria-checked"), "true");
    if (inspect) {
      await page.mouse.move(12, 12);
      await page.screenshot({ path: ".qa/voice-playing.png" });
    }
    await page.keyboard.press("Space");
    await released();
    await page.getByLabel("Assistant name").fill("Sunny");
    assert.match(
      await page.locator(".greeting-bubble .sr-only").textContent(),
      /Sunny/,
    );
    await play("Marin");
    await page.waitForFunction(() => window.peak > 0.05);
    await play("Cedar");
    assert.equal(await voices.first().getAttribute("aria-checked"), "true");
    await button("Stop Cedar sample").click();
    await released();
    mode = "error";
    await button("Play Ash sample").click();
    await page.getByText(/Couldn’t play Ash/).waitFor();
    await released();
    mode = "pending";
    await button("Play Alloy sample").click();
    await onlyStopIcon(button("Cancel Alloy sample"));
    await button("Cancel Alloy sample").click();
    await released();
    mode = "fixture";
    await play("Ash");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await released();
    const hidden = await readFrames();
    await page.waitForTimeout(160);
    assert.equal(await readFrames(), hidden);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await play("Marin");
    await button("Continue").click();
    await page.getByLabel("Calling for").waitFor();
    await released();
    assert.equal(await page.locator("canvas.voiceprint").count(), 0);
    await button("Save and exit").click();
    await play("Marin");
    await choose(page, "Assistant voice", "cedar");
    await released();
    await play("Cedar");
    await button("Settings").click();
    await released();
    await button("Assistant").click();
    await play("Marin");
    await button("Cancel").click();
    await released();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await button("Play Marin sample").waitFor();
    assert.equal(await button("Pause waveform").count(), 0);
    assert.equal(
      await page
        .locator(".greeting-word")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    await play("Marin");
    await page.getByRole("button", { name: /OpenAI/ }).click();
    await released();
  }
  assert.deepEqual(errors, []);
  if (!samples)
    console.log(
      "Offline voice playback, selection, animation, navigation, failure and privacy checks passed.",
    );
} finally {
  await browser?.close();
  await server.close();
}
