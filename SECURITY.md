# Security policy

## Report a problem privately

If you find a credential leak, unexpected call, missing authorization step, or exposure of private audio or text, use **Report a vulnerability** in the [repository's Security tab](https://github.com/DylanOpet/Switchboard/security). See [GitHub's private reporting instructions](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability). If that option is unavailable, open a public issue asking for a private reporting channel. Leave out the problem details and any evidence until a channel is available.

Include the app version, operating system, whether you used the simulator or desktop app, the expected behavior and a minimal reproduction with synthetic data. Never send keys, passwords, session identifiers, live phone numbers, recordings, transcripts, home directories, or screenshots of a provider account. Please give maintainers a chance to investigate and release a fix before disclosing details publicly.

Security fixes target the latest stable release. Use the [official release page](https://github.com/DylanOpet/Switchboard/releases) and [verify the installer](docs/development.md#verify-a-download) before use. Older builds and development snapshots can lack recent fixes.

## If a credential or call is at risk

1. End any unintended call immediately. Check the carrier portal before attempting another call, especially if the desktop app shows an unknown status.
2. Revoke any exposed OpenAI key in [the OpenAI project](https://platform.openai.com/api-keys). Replace affected SIP credentials in [Telnyx Mission Control](https://portal.telnyx.com/). Review provider usage and charges.
3. Remove compromised local entries and import replacements into the native app. Review clipboard history, synchronized devices, backups and any shared files. Removing a local credential does not revoke a provider key.
4. If private data reached GitHub, revoke affected credentials first and report the location privately. Deleting a line from the current branch can leave earlier copies accessible.

## What to protect

Switchboard uses your own OpenAI project and telephone provider for live calls. Credentials live in your operating system's credential store. Local call metadata, approved transcripts and optional recordings can contain personal information. Treat the app's data directory and backups as sensitive. The [privacy guide](docs/privacy.md) covers data flow, storage, retention and deletion.

Use a fresh simulator profile for support work. Avoid live calling from untrusted forks. Repository checks help catch mistakes but cannot replace a review of the files and media being shared.
