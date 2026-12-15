import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scanner = fileURLToPath(
  new URL("../scripts/privacy.mjs", import.meta.url),
);
const noContact = "fixture@example.invalid";
const privateMail = ["synthetic-mail", "redaction-required.org"].join("@");
const secret = ["sk", "proj", "Y".repeat(30)].join("-");
const userDir = ["C:", "Users", "synthetic-private-account", "project"].join(
  "\\",
);

// Isolated disposable repositories, never the caller's index or object store.
function fixture(t) {
  const parent = realpathSync(tmpdir());
  const cwd = mkdtempSync(join(parent, "switchboard-gate-"));
  t.after(() => {
    const target = realpathSync(cwd);
    assert.equal(dirname(target), parent);
    assert.ok(basename(target).startsWith("switchboard-gate-"));
    rmSync(target, { recursive: true, force: true });
  });
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)),
  );
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: join(cwd, ".git", "no-config"),
    GIT_AUTHOR_NAME: "Fixture",
    GIT_AUTHOR_EMAIL: noContact,
    GIT_COMMITTER_NAME: "Fixture",
    GIT_COMMITTER_EMAIL: noContact,
  });
  const git = (...args) =>
    execFileSync("git", args, {
      cwd,
      env,
      windowsHide: true,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  git("init", "-q", "-b", "main");
  const write = (name, content) => {
    const dest = join(cwd, name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
  };
  const scan = (...args) => {
    const run = spawnSync(process.execPath, [scanner, ...args], {
      cwd,
      env,
      windowsHide: true,
      encoding: "utf8",
      timeout: 15000,
    });
    assert.ifError(run.error);
    const output = run.stdout + run.stderr;
    for (const hidden of [
      secret,
      userDir,
      cwd,
      privateMail,
      "synthetic-private-account",
    ]) {
      assert.equal(
        output.includes(hidden),
        false,
        "The diagnostic exposed fixture contents",
      );
    }
    return { status: run.status, output };
  };
  return { cwd, git, write, scan };
}
function blocked(run, category) {
  assert.equal(run.status, 1, run.output);
  assert.ok(run.output.includes(category), run.output);
}
function clean(run) {
  assert.equal(run.status, 0, run.output);
}

test("synthetic examples, credential labels, icon scales and legal attribution pass", (t) => {
  const { write, git, scan } = fixture(t);
  write(
    "docs/guide.md",
    [
      "+1 (415) 555-0142",
      "+442079460123",
      "desk@example.com",
      "SIP_PASSWORD=<your-password>",
      "api_key: fixture-key",
      JSON.stringify({ "sip-user": "stored", "sip-password": "SIP password" }),
      "https://platform.openai.com/api-keys",
      'version = "0.6.0+11769913"',
    ].join("\n"),
  );
  write("src-tauri/icons/128x128@2x.png", "synthetic");
  write(
    "THIRD_PARTY_NOTICES.txt",
    "Copyright contributor <" + privateMail + ">",
  );
  write("scripts/licenses/LICENSE.txt", privateMail);
  clean(scan());
  git("add", ".");
  git(
    "commit",
    "-qm",
    "Fixture",
    "--author",
    "Demo <123+Demo@users.noreply.github.com>",
  );
  clean(scan("--history"));
  write("THIRD_PARTY_NOTICES.txt", privateMail + "\n" + secret);
  blocked(scan(), "API token");
});

test("staged leaks still fail after the working file has been cleaned", (t) => {
  const { write, git, scan } = fixture(t);
  write("draft.md", secret);
  git("add", "draft.md");
  write("draft.md", "safe now");
  blocked(scan(), "API token");
  git("add", "draft.md");
  clean(scan());
});

test("untracked files and forced private, generated and link entries fail closed", (t) => {
  const { write, git, scan } = fixture(t);
  write(".gitignore", ".env*\nreleases/\n");
  write(".env.hidden", "unused");
  write("releases/old.exe", "unused");
  clean(scan());
  git("add", "-f", ".env.hidden", "releases/old.exe");
  const id = git("hash-object", "-w", ".gitignore");
  git("update-index", "--add", "--cacheinfo", "120000," + id + ",linked-file");
  write("docs/redaction.md", privateMail);
  write("docs/" + secret + ".md", "filename leak");
  const result = scan();
  for (const rule of [
    "private file",
    "generated or packaged",
    "symbolic link",
    "personal email",
    "redacted name",
  ])
    blocked(result, rule);
});

test("removed files, author metadata and annotated tag messages remain visible to history checks", (t) => {
  const { git, write, scan } = fixture(t);
  write("removed.md", secret);
  write("notes.local.md", "private");
  git("add", ".");
  git("commit", "-qm", "First", "--author", "Demo <" + privateMail + ">");
  git("tag", "-a", "v0", "-m", userDir);
  git("rm", "-q", "removed.md", "notes.local.md");
  write("safe.md", "safe");
  git("add", "safe.md");
  git("commit", "-qm", "Second");
  clean(scan());
  const result = scan("--history");
  for (const rule of [
    "API token — removed.md",
    "private file — notes.local.md",
    "personal email — commit/",
    "personal path — tag/",
  ])
    blocked(result, rule);
});

test("history rejects empty repositories and shallow checkouts", (t) => {
  const { git, write, scan } = fixture(t);
  write("safe.txt", "safe");
  blocked(scan("--history"), "no commits");
  git("add", ".");
  git("commit", "-qm", "Single");
  write(".git/shallow", git("rev-parse", "HEAD") + "\n");
  blocked(scan("--history"), "incomplete shallow history");
});

test("ignored release directories are scanned recursively including odd-aligned wide strings", (t) => {
  const { cwd, write, scan } = fixture(t);
  write(".gitignore", "releases/\n");
  const dir = "releases/.inspect-fixture";
  write(
    dir + "/setup.exe",
    Buffer.concat([Buffer.alloc(1024 * 1024 - 5), Buffer.from(secret)]),
  );
  write(dir + "/unpacked/primary.exe", Buffer.from(userDir, "utf16le"));
  write(
    dir + "/unpacked/odd.dll",
    Buffer.concat([Buffer.of(255), Buffer.from(userDir, "utf16le")]),
  );
  write(dir + "/unpacked/legal/THIRD_PARTY_NOTICES.txt", privateMail);
  clean(scan());
  const result = scan("--artifacts", join(cwd, dir));
  for (const rule of [
    "API token — setup.exe",
    "personal path — unpacked/primary.exe",
    "personal path — unpacked/odd.dll",
    "personal email — unpacked/legal/",
  ])
    blocked(result, rule);
});

test("artifact scans reject links even when the target looks clean", (t) => {
  const { cwd, write, scan } = fixture(t);
  write("outside/readme.md", "safe");
  write("inspect/readme.md", "safe");
  symlinkSync(
    join(cwd, "outside"),
    join(cwd, "inspect", "foreign"),
    process.platform === "win32" ? "junction" : "dir",
  );
  blocked(scan("--artifacts", "inspect"), "symbolic link");
});

test("animated WebP belongs in the reviewed documentation folder without provenance chunks", (t) => {
  const { write, scan } = fixture(t);
  function webp(...types) {
    const payload = Buffer.concat([
      Buffer.from("WEBP"),
      ...types.map((type) =>
        Buffer.concat([Buffer.from(type), Buffer.of(2, 0, 0, 0, 0, 0)]),
      ),
    ]);
    const size = Buffer.alloc(4);
    size.writeUInt32LE(payload.length);
    return Buffer.concat([Buffer.from("RIFF"), size, payload]);
  }
  const demo = webp("VP8X", "ANIM", "ANMF");
  write("docs/images/demo.webp", demo);
  clean(scan());
  write("docs/images/unreviewed.webp", webp("VP8L", "XMP "));
  write("docs/images/invalid.webp", "not a WebP");
  write("other.webp", demo);
  write("renamed.png", demo);
  const run = scan();
  for (const category of [
    "image metadata",
    "invalid image",
    "unreviewed image location — other.webp",
    "unreviewed image location — renamed.png",
  ])
    blocked(run, category);
});

test("renamed databases, archives, external pointers and project import helpers are blocked", (t) => {
  const { write, scan } = fixture(t);
  write("calls.dat", Buffer.from("SQLite format 3\x00"));
  write("payload.bin", Buffer.from("PK\x03\x04"));
  write("asset.bin", "version https://git-lfs.github.com/spec/v1\n");
  write("tools/import_project_key.rs", "private helper");
  write("my-credentials.json", "{}");
  const run = scan();
  for (const category of [
    "private data format",
    "disguised binary",
    "uninspected LFS pointer",
    "private configuration — tools/",
    "private configuration — my-credentials",
  ])
    blocked(run, category);
});

test("credential assignments, authorization values, keys, contact numbers and image provenance are redacted", (t) => {
  const { write, scan } = fixture(t);
  const value = "sensitive-value-was-here";
  write("config.json", JSON.stringify({ sip_password: value }));
  write("request.txt", ["Authorization:", "Bearer", value].join(" "));
  write("material.txt", ["-----", "BEGIN PRIVATE KEY", "-----"].join(""));
  write("contact.md", ["+1", "415", "555", "0202"].join(" "));
  write(
    "picture.png",
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      Buffer.alloc(4),
      Buffer.from("iTXt"),
      Buffer.alloc(4),
    ]),
  );
  write("screenshot.jpg", Buffer.from("Exif\x00\x00"));
  const result = scan();
  assert.ok(!result.output.includes(value));
  for (const rule of [
    "literal credential",
    "authorization value",
    "private key",
    "phone number",
    "image metadata",
    "embedded provenance",
  ])
    blocked(result, rule);
});
