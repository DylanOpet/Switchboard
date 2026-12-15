// Offline release gate. A report must never include a matched value, Git
// message, absolute path, credential-store entry, or child process output.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const findings = new Set();
const MiB = 1024 * 1024;
const maxSource = 32 * MiB;
const maxArtifact = 256 * MiB;
const decoder = new TextDecoder("utf8", { fatal: true });
let inspected = 0;

// The release includes public upstream copyright notices. Only relax contact
// matching there. The same rules for secrets and paths apply to every file.
function isAttribution(name, artifact = false) {
  return (
    name === "THIRD_PARTY_NOTICES.txt" ||
    /^scripts\/licenses\/[a-z0-9_.-]+\.(?:txt|md)$/i.test(name) ||
    (artifact &&
      /(?:^|\/)(?:Resources|unpacked)\/THIRD_PARTY_NOTICES\.txt$/.test(name))
  );
}

const signals = [
  [
    "private key",
    /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|PuTTY-User-Key-File-\d:/,
  ],
  [
    "API token",
    /(?:^|[^a-z0-9_])(?:sk-(?:(?:proj|admin|svcacct)-)?[a-z0-9_-]{18,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{35,}|glpat-[\w-]{18,}|sk_live_[a-z0-9]{16,}|xox[baprs]-[a-z0-9-]{15,}|(?:AKIA|ASIA)[A-Z0-9]{16}\b)/i,
  ],
  [
    "authorization value",
    /\b(?:bearer|basic)[ \t]+[a-z0-9_+/.=-]{16,}|(?:https?|sips?|postgres(?:ql)?|mysql|ftp):(?:\/\/)?[\w%+.-]+:[\x21-\x3f\x41-\x7e]+@[\w.-]+/i,
  ],
  [
    "personal path",
    /[a-z]:[\\/]+(?:users|documents and settings)[\\/]+[^\\/\s"'<>]+|\/Users\/[^/\s"'<>]+|(?:^|[^\w./])\/home\/[^/\s"'<>]+/i,
  ],
  [
    "absolute build path",
    /[a-z]:[\\/][^<>\x00-\x1F"']{1,220}(?:\.pdb\b|[\\/](?:src-tauri|\.cargo|\.rustup)[\\/])/i,
  ],
  [
    "embedded provenance",
    /Exif\x00\x00|Photoshop 3\.0\x00|<\?xpacket\s|<x:xmpmeta(?:\s|>)|http:\/\/ns\.adobe\.com\/xap\/1\.0\/|c2pa\.(?:claim|manifest|actions)|<rdf:RDF(?:\s|>)/i,
  ],
  [
    "uninspected LFS pointer",
    /^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\n/,
  ],
];
const assignment =
  /(?:^|[^\w-])(?:(?:openai|telnyx)[_-]?(?:api[_-]?)?key|sip[_-]?(?:user(?:name)?|pass(?:word)?)|api[_-]?key|access[_-]?token|client[_-]?secret|password|private[_-]?key)["']?[ \t]*[:=][ \t]*(?:["']([^"'\r\n]{1,4096})["']|([^\s"'<>,;\x00]{3,4096})(?=[ \t]*(?:$|[#;,])))/gim;
const markers =
  /^(?:State|SIP (?:username|password)|missing|stored|locked|invalid|redacted|masked|placeholder|example|sample|dummy|fixture|test-only|mock-only|your[_-]\w+|(?:fixture|dummy|sample|example)-(?:user|pass|password|key)|\*+|\$\{[^}]+\}|<[^>]+>)$/i;
const publicDomain =
  /^(?:(?:[\w-]+\.)*(?:example\.(?:com|net|org)|example|invalid|test|localhost)|(?:users\.)?noreply\.github\.com)$/i;

function inspectText(text, attribution, report) {
  for (const [category, pattern] of signals) {
    if (pattern.test(text)) report(category);
  }
  for (const m of text.matchAll(assignment)) {
    const value = m[1] ?? m[2];
    // Rust's json! macro also accepts unquoted field expressions.
    if (m[2] && /^(?:\w+\.)+as_str\(\)\}*$/.test(value)) continue;
    if (!markers.test(value)) report("literal credential");
  }
  if (attribution) return;
  if (text.includes("@")) {
    for (const m of text.matchAll(
      /\b[\w.+%-]{1,80}@([a-z0-9.-]{1,180}\.[a-z]{2,24})\b/gi,
    )) {
      if (/^\d+x\d+@\dx\.(?:png|webp|jpg)$/i.test(m[0])) continue;
      // Ignore chance fragments in machine code bounded on both sides by
      // non-text bytes. NUL delimiters are valid native string boundaries.
      const nonText = /[^\x00\x09\x0a\x0d\x20-\x7e]/;
      if (
        nonText.test(text[m.index - 1]) &&
        nonText.test(text[m.index + m[0].length])
      )
        continue;
      if (!publicDomain.test(m[1]) && !/^noreply@github\.com$/i.test(m[0])) {
        report("personal email");
        break;
      }
    }
  }
  // Accept the fictional 555-01xx and London 020 7946 0xxx ranges.
  for (const m of text.matchAll(
    /(?:(?<!\d)\+[1-9](?:[ .()-]{0,3}\d){7,14}|\b\(?[2-9]\d\d\)?[ .-]\d{3}[ .-]\d{4})(?!\d)/g,
  )) {
    const digits = m[0].replace(/\D/g, "");
    if (!/^(?:1?\d{3}55501\d{2}|442079460\d{3}|10{10})$/.test(digits)) {
      report("phone number");
      break;
    }
  }
}

function report(name, category) {
  // A malicious filename could itself be the leak or contain log directives.
  let label = name;
  if (/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|::/.test(name))
    label = "[unsafe name]";
  inspectText(name, false, () => {
    label = "[redacted name]";
  });
  findings.add(category + " — " + label);
}

function safeName(name, artifact) {
  if (
    !name ||
    /(^|\/)\.{1,2}(?:\/|$)|^\/|[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(
      name,
    )
  ) {
    report(name, "unsafe filename");
    return false;
  }
  inspectText(name, false, (category) => report(name, category));
  if (/\.webp$/i.test(name) && !/^docs\/images\/[^/]+\.webp$/i.test(name)) {
    report(name, "unreviewed image location");
    return false;
  }
  if (
    /(?:^|\/)(?:import_project_key\.rs|[^/]*credentials?[^/]*\.(?:json|toml|ya?ml|txt)|\.aws|\.azure|\.kube|\.config\/gcloud)(?:\/|$)/i.test(
      name,
    )
  ) {
    report(name, "private configuration");
    return false;
  }
  if (
    /(?:^|\/)(?:\.env[^/]*|\.npmrc|\.netrc|\.pypirc|\.git-credentials|\.ssh|\.gnupg|id_(?:rsa|ed25519|ecdsa)|credentials?(?:\.[^/]+)?|[^/]*\.local(?:\.[^/]+)?|recordings?|transcripts?|\.qa)(?:\/|$)|\.(?:p8|p12|pfx|pem|jks|key|secrets?|mobileprovision|sqlite[^/]*|db(?:-[^/]*)?|bak|backup|dump|log|har|dmp|pdb|wav|pcm|flac|opus|ogg|mp3|m4a|mov|mp4|webm|mkv)$/i.test(
      name,
    )
  ) {
    report(name, "private file");
    return false;
  }
  if (
    !artifact &&
    /(?:^|\/)(?:node_modules|dist|target|src-tauri\/gen|releases|artifacts|coverage|\.cache|\.codex|\.git|test-results|playwright-report|[^/]+\.app)(?:\/|$)|\.(?:exe|dll|msi|dmg|zip|gz|7z|tar|rar|sig|pdf|docx?|xlsx?)$/i.test(
      name,
    )
  ) {
    report(name, "generated or packaged file");
    return false;
  }
  return true;
}

function inspectBytes(name, bytes, artifact = false) {
  inspected++;
  const attribution = isAttribution(name, artifact);
  const flag = (category) => report(name, category);
  const mime = bytes.toString("latin1", 0, 16);
  if (/^SQLite format 3\x00|^RIFF....WAVE|^OggS|^fLaC/s.test(mime))
    flag("private data format");
  if (!artifact && /^MZ|^PK\x03\x04|^\x7fELF/.test(mime))
    flag("disguised binary");
  const webp = /^RIFF....WEBP/s.test(mime);
  if (webp || /\.webp$/i.test(name)) {
    if (!/^docs\/images\/[^/]+\.webp$/i.test(name))
      flag("unreviewed image location");
    if (!webp || bytes.readUInt32LE(4) + 8 !== bytes.length)
      return flag("invalid image");
    let offset = 12;
    let hasFrame = false;
    while (offset + 8 <= bytes.length) {
      const type = bytes.toString("latin1", offset, offset + 4);
      const length = bytes.readUInt32LE(offset + 4);
      if (/^(?:EXIF|XMP |C2PA|META)$/i.test(type)) flag("image metadata");
      if (/^(?:VP8 |VP8L|ANMF)$/.test(type) && length > 0) hasFrame = true;
      offset += 8 + length + (length % 2);
    }
    if (offset !== bytes.length || !hasFrame) flag("invalid image");
  }
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    for (let start = 8; start + 12 <= bytes.length;) {
      const type = bytes.toString("latin1", start + 4, start + 8);
      if (/^(?:eXIf|iTXt|tEXt|zTXt|caBX)$/.test(type)) flag("image metadata");
      start += 12 + bytes.readUInt32BE(start);
      if (start > bytes.length) flag("invalid image");
      if (type === "IEND") break;
    }
  }
  // Scan both byte alignments of little-endian wide strings, including in
  // native executables. Overlap prevents a marker straddling a chunk boundary.
  for (let i = 0; i < bytes.length; i += MiB) {
    const block = bytes.subarray(i, i + MiB + 8192);
    const ascii = block.toString("latin1");
    inspectText(ascii, attribution, flag);
    if (/(?:[\x20-\x7e]\x00){4}/.test(ascii)) {
      inspectText(block.toString("utf16le"), attribution, flag);
      inspectText(block.toString("utf16le", 1), attribution, flag);
    }
  }
}

function inspectFile(root, name, artifact) {
  if (!safeName(name, artifact)) return;
  try {
    let file = root;
    let info;
    for (const part of name.split("/")) {
      file = join(file, part);
      info = lstatSync(file);
      if (info.isSymbolicLink()) return report(name, "symbolic link");
    }
    if (!info.isFile()) return report(name, "non-regular file");
    if (info.size > (artifact ? maxArtifact : maxSource))
      return report(name, "oversize file");
    inspectBytes(name, readFileSync(file), artifact);
  } catch (error) {
    // A tracked deletion still has its index content checked separately.
    if (artifact || error.code !== "ENOENT") report(name, "unreadable file");
  }
}

function artifacts(root, dir = "") {
  const folder = join(root, dir);
  if (lstatSync(folder).isSymbolicLink())
    return report(dir || "[artifact root]", "symbolic link");
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const name = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isSymbolicLink()) report(name, "symbolic link");
    else if (entry.isDirectory()) artifacts(root, name);
    else inspectFile(root, name, true);
  }
}

function git(args, input) {
  return execFileSync(
    "git",
    ["--no-replace-objects", "--no-lazy-fetch", ...args],
    {
      input,
      windowsHide: true,
      maxBuffer: 128 * MiB,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_OPTIONAL_LOCKS: "0",
      },
    },
  );
}
function records(args, delimiter = "\0") {
  return decoder.decode(git(args)).split(delimiter).filter(Boolean);
}

// Check staged versions too, even if the working copy has since been cleaned.
// A blob shared by a license and normal file gets the stricter contact rules.
function inspectObjects(names) {
  if (!names.size) return;
  const batch = [];
  let size = 0;
  function flush() {
    if (!batch.length) return;
    const buffer = git(["cat-file", "--batch"], batch.join("\n") + "\n");
    let offset = 0;
    for (const id of batch) {
      const eol = buffer.indexOf(10, offset);
      if (eol < 0) throw new Error();
      const [oid, type, length] = buffer
        .toString("ascii", offset, eol)
        .split(" ");
      const end = eol + 1 + Number(length);
      if (id !== oid || !Number.isSafeInteger(end) || buffer[end] !== 10)
        throw new Error();
      const name = names.get(id);
      inspectBytes(
        type === "blob" ? name : type + "/" + id.slice(0, 12),
        buffer.subarray(eol + 1, end),
      );
      offset = end + 1;
    }
    batch.length = 0;
    size = 0;
  }
  const ids = [...names.keys()];
  const details = decoder
    .decode(git(["cat-file", "--batch-check"], ids.join("\n") + "\n"))
    .trim()
    .split("\n");
  if (details.length !== ids.length) throw new Error();
  for (const row of details) {
    const [id, type, length] = row.split(" ");
    if (
      !names.has(id) ||
      !/^(?:commit|tree|blob|tag)$/.test(type) ||
      !/^\d+$/.test(length)
    )
      throw new Error();
    if (type === "tree") continue; // Every commit tree is checked by full pathname below.
    if (Number(length) > maxSource) {
      report(names.get(id), "oversize Git object");
      continue;
    }
    if (size + Number(length) > maxSource || batch.length >= 1024) flush();
    size += Number(length);
    batch.push(id);
  }
  flush();
}

function repository(history) {
  if (decoder.decode(git(["rev-parse", "--show-prefix"])).trim())
    throw new Error();
  const names = new Map();
  const files = new Set(
    records(["ls-files", "--others", "--exclude-standard", "-z"]),
  );
  function register(row, index) {
    const split = row.indexOf("\t");
    if (split < 0) throw new Error();
    const name = row.slice(split + 1);
    const fields = row.slice(0, split).split(" ");
    const mode = fields[0];
    const id = fields[index ? 1 : 2];
    if (!safeName(name, false)) return;
    if (!/^100(?:644|755)$/.test(mode)) {
      return report(
        name,
        mode === "120000" ? "symbolic link" : "submodule or special file",
      );
    }
    if (index) files.add(name);
    if (!names.has(id) || isAttribution(names.get(id))) names.set(id, name);
  }
  for (const row of records(["ls-files", "--stage", "-z"])) register(row, true);
  for (const file of files) inspectFile(process.cwd(), file, false);

  if (history) {
    if (
      decoder.decode(git(["rev-parse", "--is-shallow-repository"])).trim() !==
      "false"
    ) {
      return report("[history]", "incomplete shallow history");
    }
    const trees = new Set(
      records(["log", "--all", "--no-show-signature", "--format=%T"], "\n"),
    );
    if (!trees.size) return report("[history]", "no commits");
    for (const tree of trees) {
      for (const row of records(["ls-tree", "-rz", tree])) register(row, false);
    }
    for (const ref of records(["for-each-ref", "--format=%(refname)"], "\n")) {
      inspectText(ref, false, (category) => report("[reference]", category));
    }
    // Includes raw authors, committers, taggers, messages and annotated tags.
    for (const id of records(
      ["rev-list", "--objects", "--all", "--no-object-names"],
      "\n",
    )) {
      if (!names.has(id)) names.set(id, "object/" + id.slice(0, 12));
    }
  }
  inspectObjects(names);
}

try {
  const args = process.argv.slice(2);
  if (!args.length || (args.length === 1 && args[0] === "--history")) {
    repository(args.length === 1);
  } else if (args.length === 2 && args[0] === "--artifacts" && args[1]) {
    artifacts(resolve(args[1]));
  } else {
    throw new Error();
  }
  if (!inspected && !findings.size) report("[input]", "no files inspected");
  if (findings.size) {
    for (const finding of [...findings].sort()) console.error(finding);
    process.exitCode = 1;
  } else {
    console.log(
      "Privacy checks passed (" + inspected + " files and objects inspected).",
    );
  }
} catch {
  console.error(
    "Privacy check incomplete. Run at the repository root with [--history] or --artifacts <folder>.",
  );
  process.exitCode = 2;
}
