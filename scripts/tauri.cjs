// Resolve Cargo first on Windows even if unrelated PATH entries have unmatched quotes.
// Affect only this CLI process and its children.
const { homedir } = require("node:os");
const { join, resolve } = require("node:path");
const { existsSync, realpathSync } = require("node:fs");
if (process.platform === "win32") {
  const bin = join(process.env.CARGO_HOME || join(homedir(), ".cargo"), "bin");
  if (existsSync(join(bin, "cargo.exe")))
    process.env.PATH = bin + ";" + process.env.PATH;
}

if (process.argv[2] === "build") {
  // Rust includes source locations in panic strings even in stripped release
  // binaries. Map both display and canonical paths. The most specific paths
  // come last because rustc checks the mappings in reverse order.
  const mappings = new Map();
  const add = (source, target) => {
    const directory = resolve(source);
    const canonical = existsSync(directory)
      ? realpathSync.native(directory)
      : directory;
    for (const value of new Set([directory, canonical])) {
      mappings.set(value, target);
      if (process.platform === "win32") {
        mappings.set(value.replaceAll("\\", "/"), target);
        mappings.set("\\\\?\\" + value, target);
      }
    }
  };
  add(homedir(), "/build/home");
  add(process.env.CARGO_HOME || join(homedir(), ".cargo"), "/build/cargo");
  add(process.env.RUSTUP_HOME || join(homedir(), ".rustup"), "/build/rustup");
  add(join(__dirname, ".."), "/build/switchboard");
  if (process.env.CARGO_TARGET_DIR)
    add(process.env.CARGO_TARGET_DIR, "/build/target");
  const flags = process.env.CARGO_ENCODED_RUSTFLAGS
    ? process.env.CARGO_ENCODED_RUSTFLAGS.split("\x1f")
    : (process.env.RUSTFLAGS || "").split(/\s+/).filter(Boolean);
  for (const [from, to] of [...mappings].sort(
    (a, b) => a[0].length - b[0].length,
  )) {
    flags.push(`--remap-path-prefix=${from}=${to}`);
  }
  // Keep a path containing spaces as one compiler argument.
  process.env.CARGO_ENCODED_RUSTFLAGS = flags.join("\x1f");
  if (!process.argv.includes("--")) process.argv.push("--");
  if (!process.argv.includes("--locked")) process.argv.push("--locked");
}
require("@tauri-apps/cli/tauri.js");
