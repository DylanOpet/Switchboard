# Contributing to Switchboard

A useful change starts with a task someone is trying to complete. Describe what they expected, what happened, and how to reproduce it in **Simulator**. You can contribute documentation, keyboard and screen reader improvements, fixes, or a focused test case without owning a telephone number or paying a provider.

For security or privacy problems, read the [security policy](SECURITY.md) first. Never post a credential, call log, recording, real phone number, contact record, or screenshot of a signed-in account.

## Make a change

1. Fork the repository and create a branch for one change. Follow [Build and verify](docs/development.md) to set up the tools.
2. Start with `npm ci` and `npm run dev` for the browser simulator. Use `npm run desktop` to exercise the Rust backend. Keep any live account credentials out of development builds.
3. Add a test for the behavior you changed. A bug report is especially useful when the new test fails on the previous version.
4. Run the [checks](docs/development.md#run-the-checks). Include the commands, operating systems and remaining gaps in your pull request. Update the relevant help page if a step or a setting changed.

Use fictional contacts and reserved examples such as `+1 415 555 0142` and `alex@example.com`. When recording a demonstration, start from a fresh simulator session. Check every frame and any file metadata before sharing.

## Design and privacy checks

- Keep the primary action visible at 920 × 650 and 1280 × 850. Test keyboard focus, zoom and reduced motion. Keep **End call** in reach.
- Show the difference between simulated, observed, estimated and unknown outcomes. A carrier accepting a transfer request does not prove that the person answered.
- Keep API and SIP credentials in the Rust backend and operating system vault. Only the operator can approve a real call. An ambiguous timeout cannot trigger an automatic redial.
- Share private details only after explicit selection. Keep audio recording, consent and saving transcripts as separate decisions.
- Use synthetic fixtures for UI and integration tests. CI must be able to run without an account, native call history, paid network requests, or access to credentials.

## Dependency changes

Keep both lockfiles current. Run `npm run notices` after a dependency change, inspect the diff in [the notices](THIRD_PARTY_NOTICES.txt), then confirm `npm run notices -- --check`. The generator uses the installed npm packages and Cargo's locked dependency graph for Windows x64 and both Mac architectures. It may fetch missing crates. A missing grant or a new upstream source needs review before distribution. See [license sources](scripts/licenses/README.md).

## Releases and licensing

The [desktop workflow](.github/workflows/desktop.yml) tests the Windows and macOS builds. A matching version tag publishes a Windows installer and checksum only after all checks pass. The release job has separate permissions and runs no application code. Report a failed check with its step name and a short, sanitized error.

By submitting a contribution, you agree to make it available under the project's [MIT license](LICENSE). Preserve applicable third-party copyright notices.
