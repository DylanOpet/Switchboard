# Build and verify Switchboard

[First call](getting-started.md) · [Contributing](../CONTRIBUTING.md) · [beUI components](beui.md) · [Security](../SECURITY.md)

## Verify a download

For Windows x64, use the installer and `SHA256SUMS.txt` attached to the **same version** on [GitHub Releases](https://github.com/DylanOpet/Switchboard/releases). Avoid third-party mirrors. In File Explorer, open a PowerShell window in the download folder. For version 0.6.6, run the following commands.

```powershell
$installer = '.\Switchboard-Desktop_0.6.6_x64-setup.exe'
Get-FileHash -LiteralPath $installer -Algorithm SHA256
Get-Content -LiteralPath .\SHA256SUMS.txt
Get-AuthenticodeSignature -LiteralPath $installer | Select-Object Status, StatusMessage
```

Compare the entire [SHA-256 hash](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/get-filehash) against the line for that installer. A match confirms consistency with the published checksum. [Authenticode](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/get-authenticodesignature) checks the publisher signature separately. The v0.6.6 Windows build is unsigned. An unsigned executable can trigger a Windows warning. If you need a verified publisher or the checksum differs, stop before running it.

## Build from source

These commands run from the repository root on the target operating system. The browser preview and automated tests require no OpenAI or Telnyx account.

| Platform | Install first |
| --- | --- |
| Both | Git, [Node.js 24 with npm](https://nodejs.org/), [Rust via rustup](https://rustup.rs/) and the platform requirements below. The repository pins Rust 1.95.0, rustfmt and Clippy. |
| Windows x64 | Microsoft C++ Build Tools with **Desktop development with C++**, a Windows SDK, the Rust MSVC toolchain and Microsoft Edge WebView2. |
| macOS | Xcode or its Command Line Tools. Build locally for the Mac you are using. A native package still needs platform-specific testing before distribution. |

Refer to [Tauri’s prerequisites](https://v2.tauri.app/start/prerequisites/) if a platform dependency is missing.

```sh
git clone https://github.com/DylanOpet/Switchboard.git
cd Switchboard
npm ci
npm run desktop
```

The desktop command starts Vite and the Tauri app together. The first Rust build can take several minutes. Stay in the simulator while testing. The development app uses separate local storage and credential entries from the installed release.

For a frontend-only preview, use `npm run dev` instead and open the local URL it prints. Browser data is temporary. Use fictional names and numbers. Credential import and real dialing require the native app. Never set a secret in a Vite environment variable.

Append `?setup=assistant` to open the voice picker directly in the browser preview. Use `?setup=welcome` for the first-launch simulation. The five Telnyx pages use `?setup=telnyx`, `?setup=sip`, `?setup=security`, `?setup=outbound` and `?setup=callerId`. Other setup links use `owner`, `greeting`, `openai`, `limits`, `privacy` or `review` in place of `assistant`. The walkthroughs run locally and use sample data. The Limits animation reflects edits to the call budget, duration and carrier rate. Play uses the public samples from the [OpenAI Live voice picker](https://platform.openai.com/audio/live/edit). Each sample uses a preset line. The greeting bubble previews your own introduction on device.

## Preview the new summary

For a standalone Windows test build, run these commands from the repository root. Exit any other development instance first. The sample writes fictional simulation metadata to the development profile and opens the summary without dialing.

```powershell
npm run package -- --debug --no-bundle --ci --no-sign
.\src-tauri\target\debug\switchboard.exe --summary-demo
```

The preview argument is available in debug builds only. The examples in `src/scenarios.json` supply both the desktop and the browser simulator. Append `?example=appointment`, `?example=billing`, `?example=support` or `?example=inquiry` to the local Vite URL to open a completed example in the browser. Use the **Simulation** menu in the summary to change examples. To capture the layout and exercise the mock recap states locally, run `node tests/summary.mjs --inspect`. It writes screenshots to `.qa/recaps/` and blocks external requests.

## Run the checks

Close the development server first. Build the frontend before compiling native tests so Tauri has its packaged web assets.

```sh
npm ci
npx playwright install chromium
npm run build
npm test
npm run test:browser
npm run test:setup
npm run test:voices
npm run test:bundle
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --locked -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
npm run notices -- --check
npm run test:docs
npm run test:privacy
npm run privacy -- --history
```

The bundle test uses the last `npm run build` output. It checks that a standalone browser cannot run the packaged desktop UI, then exercises the compiled assets with an in-memory simulator in Playwright. The desktop app contains no test bridge.

The voice test uses local audio fixtures by default. To check the current public clips in a muted browser, run `npm run test:voices -- --samples`. This optional check contacts OpenAI’s media CDN and requires no account.

The documentation check looks for missing images, broken internal links and outdated download names. Stage any new help files before running it. The setup test exercises keyboard focus and runs automated accessibility checks at desktop size. Inspect the other viewport sizes with `npm run test:setup -- --inspect`. The screenshots under `.qa/` use fictional values. The history check requires a full Git clone and scans the working tree, index, commits, and tags. Review visual media manually before publishing.

Two manual credential-store checks use temporary entries with test data. They are skipped by the normal Rust test run. On an isolated desktop account with an accessible OS vault, run them separately.

```sh
cargo test --manifest-path src-tauri/Cargo.toml --locked native_store_round_trip -- --ignored
cargo test --manifest-path src-tauri/Cargo.toml --locked native_profile_edits_and_removal -- --ignored
```

The [desktop workflow](../.github/workflows/desktop.yml) also audits dependencies and checks the native Windows and macOS builds. On fresh GitHub-hosted runners, the Windows check runs the per-user installer and compares its installed files with the inspected payload. The Mac check launches a disposable, ad hoc signed copy. Both wait for the local database and verify that startup created no calls or saved preferences. Neither check operates the user interface or tests the carrier. Keep live credentials, telephone calls and production call logs out of automated tests and continuous integration. Use a separate, explicitly authorized [supervised test](getting-started.md#6-call-your-own-phone) for carrier routing. A green build alone does not establish live calling or transfer behavior.

## Desktop smoke test

1. Start with a clean OS account. Verify that the free rehearsal needs no credentials and cannot dial. End it, inspect the summary, and make sure the next action is clear.
2. Walk through setup with synthetic profile data. Go back, skip a step, close the app, reopen it and check the saved progress. Confirm that a fresh profile starts with recording off and an AI introduction.
3. Check keyboard navigation, visible focus, reduced motion, long validation messages and scrolling at 920 × 650 and 1280 × 850. Keep **End call** within reach while simulating a call.
4. Test the scripted handoff outcomes and a callback request. Confirm that unapproved transcripts disappear once discarded. Approve a synthetic transcript, reopen it from History, then delete the entry.
5. Inspect a fresh install on the target OS. Confirm that it starts without a development server and cannot access a different build’s saved credentials.

## Package

Run `npm run package` to build for your current operating system. The wrapper uses locked Cargo dependencies and remaps local source paths embedded by Rust. The Windows build creates a [per-user NSIS installer](https://v2.tauri.app/distribute/windows-installer/) in `src-tauri/target/release/bundle/nsis/`. The macOS build targets an [application bundle](https://v2.tauri.app/distribute/macos-application-bundle/) and disk image. Treat generated macOS bundles as development artifacts until native launch, signing and distribution checks are complete.

To reproduce the unsigned bundle builds used for validation, choose the command for your platform.

| Target | Command |
| --- | --- |
| Windows x64 installer | `npm run package -- --ci --no-sign --bundles nsis` |
| macOS app only | `npm run package -- --ci --no-sign --bundles app` |

For a Windows x64 release candidate, install 7-Zip and run `npm run release:stage` after packaging. It checks the installer and its extracted contents before staging versioned files under `releases/`. Review the checksum and run the desktop smoke test from the installer before publishing. Keep binaries and working data out of Git.

When dependencies change, run `npm run notices` and review the updated `THIRD_PARTY_NOTICES.txt`. The desktop package includes the notices and the project’s [MIT license](../LICENSE).
