// Keep the illustrated setup, guide anchors and versioned download URLs usable.
// All paths are checked against the Git index so a local untracked image cannot
// make a broken public page pass on the author's machine.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix as path } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const tracked = new Set(
  execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean),
);
const pages = new Map();
for (const name of tracked)
  if (name.endsWith(".md")) pages.set(name, read(name));
const anchor = (line) =>
  line
    .replace(/^#+ /, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\-\s]/gu, "")
    .replace(/ /g, "-");
let count = 0;
for (const [name, md] of pages) {
  const refs = [
    ...md.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g),
    ...md.matchAll(/\bsrc(?:set)?="([^"]+)"/g),
  ];
  for (const [, link] of refs) {
    if (/^https?:/.test(link)) continue;
    const [target, hash] = link.split("#");
    const file = target ? path.join(path.dirname(name), target) : name;
    assert.ok(
      tracked.has(file),
      "Missing documentation target in " + name + " → " + link,
    );
    if (hash) {
      const rows = pages
        .get(file)
        ?.split(/\r?\n/)
        .filter((row) => /^#+ /.test(row));
      assert.ok(
        rows?.map(anchor).includes(hash),
        "Missing section in " + name + " → " + link,
      );
    }
    count++;
  }
}
// GitHub renders a standalone attachment URL as a player. A normal link to
// that same raw URL can return 404 to visitors who aren't signed in.
const film = pages.get("docs/friday.md");
const preview = pages
  .get("README.md")
  .match(
    /\n\n(https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9-]{36})\n\n/,
  )?.[1];
assert.ok(preview, "Place the film on its own line in the README");
assert.ok(
  film?.includes("\n\n" + preview + "\n\n"),
  "Use the same player on the transcript page",
);
for (const page of [pages.get("README.md"), film]) {
  assert.equal(
    page.split(preview).length,
    2,
    "Link to the film page for sharing",
  );
}
// Test builds may be ahead of the last published, checksummed Windows release.
const version = "0.6.6";
const build = JSON.parse(read("package.json")).version;
assert.equal(build, JSON.parse(read("src-tauri/tauri.conf.json")).version);
if (process.env.GITHUB_REF_TYPE === "tag")
  assert.equal(
    version,
    build,
    "Update the published installer links before tagging",
  );
const base =
  "https://github.com/DylanOpet/Switchboard/releases/download/v" +
  version +
  "/";
const installer = "Switchboard-Desktop_" + version + "_x64-setup.exe";
for (const file of [installer, "SHA256SUMS.txt"]) {
  assert.ok(
    pages.get("README.md").includes(base + file),
    "Update the README download links for " + version,
  );
  assert.ok(
    pages.get("docs/development.md").includes(file),
    "Update the checksum instructions for " + version,
  );
}
console.log(
  "Checked " +
    count +
    " internal links, images and anchors, plus both release filenames.",
);
