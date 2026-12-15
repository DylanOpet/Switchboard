// Generate a platform-independent offline notice bundle from locked dependencies.
// cargo metadata downloads missing crates, but does not build or run package code.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const targetFile = join(root, "THIRD_PARTY_NOTICES.txt");
const clean = (value) =>
  value
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
const read = (filename) => clean(readFileSync(filename, "utf8"));
const legalText = (name) => read(join(root, "scripts", "licenses", name));
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function documents(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (f) =>
        f.isFile() &&
        /^(licen[sc]e|copying|copyright|notice|unlicen[sc]e)/i.test(f.name),
    )
    .map((f) => f.name)
    .sort()
    .map((name) => read(join(dir, name)));
}

const terms = new Map();
const index = [];
function add(name, license, url, texts) {
  if (
    !license ||
    !texts.length ||
    texts.some((doc) => !doc || doc.includes("\uFFFD"))
  ) {
    throw new Error(
      "Review missing or incorrectly encoded notices for " + name,
    );
  }
  const ids = texts.map((doc) => {
    if (!terms.has(doc)) terms.set(doc, terms.size + 1);
    return "[" + terms.get(doc) + "]";
  });
  index.push(name + "  |  " + license + "  |  " + ids.join(" ") + "\n  " + url);
}

// Include the base CSS reset emitted by Tailwind as well as production npm packages.
const npmPackages = JSON.parse(read(join(root, "package-lock.json"))).packages;
const frontend = Object.keys(npmPackages).filter(
  (key) => key && (!npmPackages[key].dev || key === "node_modules/tailwindcss"),
);
for (const key of frontend.sort()) {
  const { version, license } = npmPackages[key];
  const installed = JSON.parse(read(join(root, key, "package.json")));
  if (installed.version !== version)
    throw new Error("Run npm ci to synchronize dependencies");
  add(
    "npm: " + installed.name + " " + version,
    license,
    "https://www.npmjs.com/package/" + installed.name + "/v/" + version,
    documents(join(root, key)),
  );
}

add(
  "beUI React registry components and theme",
  "MIT",
  "https://github.com/starc007/ui-components",
  [legalText("beui-MIT.txt")],
);

const packages = new Map();
for (const target of [
  "x86_64-pc-windows-msvc",
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
]) {
  const meta = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--format-version",
        "1",
        "--manifest-path",
        "src-tauri/Cargo.toml",
        "--filter-platform",
        target,
      ],
      { cwd: root, maxBuffer: 48 * 1024 * 1024, encoding: "utf8" },
    ),
  );
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const selected = new Set();
  function visit(id) {
    if (selected.has(id)) return;
    selected.add(id);
    for (const edge of nodes.get(id).deps) {
      if (edge.dep_kinds.some(({ kind }) => kind === null)) visit(edge.pkg);
    }
  }
  visit(meta.resolve.root);
  selected.delete(meta.resolve.root);
  for (const pkg of meta.packages) {
    if (!selected.has(pkg.id)) continue;
    if (
      pkg.source !== "registry+https://github.com/rust-lang/crates.io-index"
    ) {
      throw new Error(
        "Review non-registry crate before redistributing: " + pkg.name,
      );
    }
    packages.set(pkg.name + " " + pkg.version, pkg);
  }
}

// A few crates put their grant in a repository root outside the published crate.
// Where the same license is already included by a sibling, reuse its text.
function shared(crate, license) {
  const pkg = [...packages.values()].find(
    (p) => p.name === crate && p.license === license,
  );
  if (!pkg) throw new Error("Review shared license for " + crate);
  return documents(dirname(pkg.manifest_path));
}

function crateTerms(pkg) {
  const docs = documents(dirname(pkg.manifest_path));
  if (docs.length) return docs;
  if (pkg.name === "alloc-stdlib")
    return shared("alloc-no-stdlib", pkg.license);
  if (pkg.name === "clipboard-win") return shared("error-code", pkg.license);
  if (pkg.name === "selectors") return shared("cssparser", pkg.license);
  if (
    pkg.repository === "https://github.com/wravery/webview2-rs" &&
    pkg.license === "MIT"
  ) {
    return [legalText("webview2-rs-MIT.txt")];
  }
  if (
    pkg.repository === "https://github.com/madsmtm/objc2" &&
    pkg.license.includes("MIT")
  ) {
    // The workspace chooses MIT without a separate copyright header.
    const grant = read(join(root, "LICENSE"))
      .split("\n\n")
      .slice(2)
      .join("\n\n");
    return [legalText("objc2-LICENSE.md"), "MIT License\n\n" + grant];
  }
  throw new Error("Review license text for " + pkg.name);
}

for (const [name, pkg] of [...packages].sort(([a], [b]) => byName(a, b))) {
  add(
    "Cargo: " + name,
    pkg.license,
    "https://crates.io/crates/" + pkg.name + "/" + pkg.version,
    crateTerms(pkg),
  );
}
if (!packages.has("webview2-com-sys 0.39.1")) {
  throw new Error(
    "Check the WebView2 loader SDK version and notices after upgrading its bindings",
  );
}
add(
  "Microsoft WebView2 Loader 1.0.3800.47",
  "BSD-3-Clause",
  "https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47/License",
  [legalText("WebView2-LICENSE.txt"), legalText("WebView2-NOTICE.txt")],
);

const header = [
  "Switchboard Desktop | Third-party notices",
  "",
  "Generated by npm run notices. See LICENSE for Switchboard's own MIT license.",
  "The index covers Windows x64 and macOS (Intel and Apple silicon).",
  "Some components are platform specific. Identical notices appear only once.",
  "The license texts and copyright notices below belong to their respective authors.",
  "For each Cargo dependency, the versioned crates.io link provides the original",
  "source, including the unmodified MPL-2.0 components. SQLite's core is in",
  "the public domain. See https://sqlite.org/copyright.html.",
  "",
  "Dependency index",
].join("\n");
const output =
  [
    header,
    ...index,
    "License texts and notices",
    ...[...terms].map(([term, id]) => "[" + id + "]\n" + term),
  ].join("\n\n") + "\n";

if (process.argv.includes("--check")) {
  if (readFileSync(targetFile, "utf8").replace(/\r\n/g, "\n") !== output) {
    throw new Error(
      "Dependency notices are stale. Run npm run notices and review the changes.",
    );
  }
} else {
  writeFileSync(targetFile, output);
}
console.log(
  "Checked " +
    frontend.length +
    " npm packages, " +
    packages.size +
    " Cargo packages, beUI and the WebView2 loader (" +
    terms.size +
    " distinct notices).",
);
