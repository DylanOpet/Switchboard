import assert from "node:assert/strict";
import axe from "axe-core";
import { choose } from "./choice.mjs";

// Uses only synthetic contacts and an in-memory bridge. Block even review requests.
export async function testDestinations(browser, origin, bridge) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    errors.push("Unexpected external request");
    return route.abort();
  });
  const shot = async (name) => {
    if (!process.env.SWITCHBOARD_QA_DIR) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: process.env.SWITCHBOARD_QA_DIR + "/" + name + ".png",
    });
  };
  const input = page.getByRole("combobox", { name: "Destination" });
  const list = page.getByRole("listbox", { name: "Allowed numbers" });
  const add = list.getByRole("option", { name: /Add to allowed numbers/ });
  const editor = page.getByRole("dialog", { name: "Add allowed number" });
  const display = editor.getByLabel("Display name");
  const number = editor.getByLabel("Phone number");
  const save = editor.getByRole("button", { name: "Add number", exact: true });
  try {
    await page.addInitScript({
      content:
        bridge +
        "\n" +
        "(" +
        (() => {
          const api = window.__TAURI_INTERNALS__;
          const invoke = api.invoke;
          const names = {
            "+14155550142": "Sample Therapy",
            "+14155550161": "Sample Pharmacy",
            "+14155550198": "My phone",
          };
          window.commands = [];
          window.saves = [];
          api.invoke = async (cmd, args) => {
            window.commands.push(cmd);
            if (["authorize", "review", "control"].includes(cmd))
              throw Error("Calling forbidden.");
            if (cmd === "configure") {
              if (window.failSave)
                throw Error("Could not save allowed numbers");
              window.saves.push(structuredClone(args.config));
            }
            const result = await invoke(cmd, args);
            if (cmd === "setup_state") return { ...result, finished: true };
            if (cmd === "settings" && !window.saves.length)
              return {
                ...result,
                caller: "+14155550100",
                verified: true,
                allowlist: [...Object.keys(names), "+14155550175"],
                allowlistNames: names,
                seconds: 1800,
                budget: 1.5,
              };
            return result;
          };
        }).toString() +
        ")();",
    });
    await page.goto(origin);
    await input.waitFor();
    assert.match(await page.title(), /Switchboard/);
    await page.addScriptTag({ content: axe.source });
    await input.fill("samp");
    await list.getByText("Sample Therapy").waitFor();
    await shot("search");
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    );
    assert.deepEqual(violations, []);
    await input.press("ArrowDown");
    await input.press("Tab");
    assert.equal(await input.inputValue(), "+1 (415) 555-0142");
    await list.waitFor({ state: "hidden" });
    assert.ok(await input.evaluate((el) => el !== document.activeElement));
    const disclosure = page.locator(".voicemail-editor .disclosure");
    await disclosure.click();
    await choose(page, "Callback number", "+14155550198");
    const mail = page.locator("aside .mail-preview");
    await mail.getByText(/0198/).waitFor();
    await input.fill("threapy");
    await input.press("Tab");
    assert.equal(await input.inputValue(), "+1 (415) 555-0142");
    await input.fill("my ph");
    await list.getByText("My phone").click();
    assert.equal(await input.inputValue(), "+1 (415) 555-0198");
    assert.doesNotMatch(await mail.innerText(), /0198/);
    await disclosure.click();
    await input.fill("");
    await input.pressSequentially("415");
    assert.equal(await list.getByRole("option").count(), 4);
    await input.press("Escape");
    await list.waitFor({ state: "hidden" });
    await input.fill("0175");
    await input.press("Enter");
    assert.equal(await input.inputValue(), "+1 (415) 555-0175");
    await input.fill("4155550100");
    await page
      .getByText(/Choose a different number from your caller ID/)
      .waitFor();
    assert.equal(await add.count(), 0);
    await page.setViewportSize({ width: 920, height: 650 });
    await input.fill("(415) 555-0164");
    await add.waitFor();
    await shot("suggest-add");
    await input.press("Tab");
    assert.equal(await editor.count(), 0);
    await input.click();
    await add.click();
    assert.equal(await number.inputValue(), "+1 (415) 555-0164");
    assert.ok(await display.evaluate((el) => el === document.activeElement));
    await editor.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await page.evaluate(() => window.saves.length), 0);
    await input.click();
    await input.press("Enter");
    await display.fill("Sample Dental");
    await shot("add");
    await display.fill("");
    await save.click();
    await editor.getByText("Enter a display name.").waitFor();
    await display.fill("Sample Dental");
    await number.fill("+14155550142");
    await save.click();
    await editor.getByText("This number is already allowed.").waitFor();
    await number.fill("+14155550162");
    await page.evaluate(() => {
      window.failSave = true;
    });
    await save.click();
    await editor.getByText(/Could not save allowed numbers/).waitFor();
    await page.evaluate(() => {
      window.failSave = false;
    });
    await save.click();
    await editor.waitFor({ state: "hidden" });
    await page.getByText("Allowed · Sample Dental").waitFor();
    assert.equal(await input.inputValue(), "+1 (415) 555-0162");
    await shot("saved");
    const [saved] = await page.evaluate(() => window.saves);
    assert.equal(saved.allowlistNames["+14155550162"], "Sample Dental");
    assert.equal(saved.allowlist.length, 5);
    assert.equal(saved.seconds, 1800);
    assert.equal(saved.budget, 1.5);
    await input.fill("dntl");
    await input.press("Tab");
    assert.equal(await input.inputValue(), "+1 (415) 555-0162");
    await page.setViewportSize({ width: 390, height: 844 });
    await input.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await input.fill("samp");
    await list.waitFor();
    const bounds = await list.boundingBox();
    assert.ok(
      bounds &&
        bounds.x >= 0 &&
        bounds.x + bounds.width <= 390 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= 844,
    );
    await list.getByText("Sample Pharmacy").click();
    assert.equal(await input.inputValue(), "+1 (415) 555-0161");
    assert.equal(await page.locator("vite-error-overlay").count(), 0);
    assert.equal(await page.evaluate(() => window.saves.length), 1);
    assert.ok(
      await page.evaluate(
        () =>
          !window.commands.some((cmd) =>
            ["review", "authorize", "control"].includes(cmd),
          ),
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Destination lookup, quick add, cancel, retry, keyboard selection, accessibility and no-dial checks passed.",
    );
  } finally {
    await page.close();
  }
}
