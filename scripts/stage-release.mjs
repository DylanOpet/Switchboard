// Only a successful scan moves the installer out of the local inspection folder.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const json = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
const config = json("src-tauri/tauri.conf.json");
const { version } = json("package.json");
const tag = "v" + version;
const slug = "Switchboard-Desktop_" + version + "_x64-setup.exe";
const sha256 = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function run(program, args) {
  execFileSync(program, args, { cwd: root, stdio: "inherit" });
}
function script(name, ...args) {
  run(process.execPath, [join(root, "scripts", name + ".mjs"), ...args]);
}
function unpacked(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    check(!entry.isSymbolicLink(), "Unexpected link in installer");
    return entry.isDirectory() ? unpacked(path) : [path];
  });
}

check(
  process.platform === "win32" && process.arch === "x64",
  "Stage on Windows x64",
);
check(/^\d+\.\d+\.\d+$/.test(version), "Expected a stable version");
check(
  config.version === version && json("package-lock.json").version === version,
  "Frontend and Tauri versions must match",
);
const crate = readFileSync(join(root, "src-tauri", "Cargo.toml"), "utf8");
check(
  crate.match(/^version\s*=\s*"([^"]+)"/m)?.[1] === version,
  "Cargo version must match",
);
check(
  config.productName === "Switchboard Desktop" &&
    config.identifier === "io.github.dylanopet.switchboard",
  "Unexpected application identity",
);
if (
  process.env.GITHUB_ACTIONS === "true" &&
  process.env.GITHUB_REF?.startsWith("refs/tags/")
) {
  check(
    process.env.GITHUB_REF === "refs/tags/" + tag,
    "Release tag must match package version",
  );
}

const rootOut = join(root, "releases");
mkdirSync(rootOut, { recursive: true });
check(realpathSync(rootOut) === rootOut, "Release folder must not be a link");
const output = join(rootOut, tag);
check(
  !existsSync(output),
  "Release already staged. Preserve it or move it to a separate archive first.",
);
const build = resolve(
  root,
  process.env.CARGO_TARGET_DIR || "src-tauri/target",
  "release",
);
const source = join(
  build,
  "bundle",
  "nsis",
  config.productName + "_" + version + "_x64-setup.exe",
);
check(
  existsSync(source),
  "Build the Windows x64 installer with npm run package first.",
);
script("notices", "--check");
script("privacy");

const temporary = mkdtempSync(join(rootOut, ".inspect-"));
const installer = join(temporary, slug);
const extract = join(temporary, "unpacked");
copyFileSync(source, installer);
const sevenZip = join(process.env.ProgramFiles || "", "7-Zip", "7z.exe");
run(existsSync(sevenZip) ? sevenZip : "7z.exe", [
  "x",
  "-y",
  "-bso0",
  "-bsp0",
  "-o" + extract,
  installer,
]);
const files = unpacked(extract);
function verifyEmbedded(filename, expected) {
  const matches = files.filter((path) => path.endsWith("\\" + filename));
  const built = readFileSync(expected);
  if (filename === "switchboard.exe") {
    // Tauri marks the installer payload as NSIS, then restores the generic
    // binary on disk. Mirror exactly that three-byte change in memory.
    const marker = "__TAURI_BUNDLE_TYPE_VAR_UNK";
    const at = built.indexOf(marker);
    check(
      at >= 0 && at === built.lastIndexOf(marker),
      "Unexpected Tauri bundle marker",
    );
    built.write("NSS", at + marker.length - 3, "ascii");
  }
  check(
    matches.length === 1 && readFileSync(matches[0]).equals(built),
    "Missing or mismatched installer payload: " + filename,
  );
  return matches[0];
}
const binary = verifyEmbedded(
  "switchboard.exe",
  join(build, "switchboard.exe"),
);
verifyEmbedded("LICENSE.txt", join(root, "LICENSE"));
verifyEmbedded(
  "THIRD_PARTY_NOTICES.txt",
  join(root, "THIRD_PARTY_NOTICES.txt"),
);
const pe = readFileSync(binary);
const offset = pe.readUInt32LE(60);
check(
  pe.readUInt16LE(0) === 0x5a4d &&
    pe.readUInt32LE(offset) === 0x4550 &&
    pe.readUInt16LE(offset + 4) === 0x8664,
  "Expected a Windows x64 executable",
);
const digest = sha256(installer);
writeFileSync(join(temporary, "SHA256SUMS.txt"), digest + " *" + slug + "\n");
script("privacy", "--artifacts", temporary);
check(sha256(installer) === digest, "Installer changed during verification");
check(
  dirname(realpathSync(temporary)) === rootOut && dirname(output) === rootOut,
  "Invalid release directory",
);
// A freshly written executable can be held briefly by a Windows file scanner.
// Retry only the local directory rename. Never overwrite another staged build.
for (let attempt = 0; ; attempt++) {
  check(!existsSync(output), "Another process already staged this release.");
  try {
    renameSync(temporary, output);
    break;
  } catch (error) {
    if (attempt >= 8 || !["EPERM", "EACCES", "EBUSY"].includes(error.code))
      throw error;
    await delay(Math.min(1000, 100 * 2 ** attempt));
    check(sha256(installer) === digest, "Installer changed while staging.");
  }
}
console.log("Staged releases/" + tag + "/" + slug + "\nSHA-256 " + digest);
