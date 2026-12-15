# Switchboard

Supervise AI phone calls from your desktop. Describe the goal, approve the call, then follow both speakers in a live transcript. Send new instructions, use the keypad, request a handoff or end the call.

**[Download for Windows x64](https://github.com/DylanOpet/Switchboard/releases/download/v0.4.0/Switchboard-Desktop_0.4.0_x64-setup.exe)** · [First call with screenshots](docs/getting-started.md) · [Build on macOS](docs/development.md#build-from-source)

The Windows installer is unsigned. [Verify the download](docs/development.md#verify-a-download) against the [v0.4.0 checksum](https://github.com/DylanOpet/Switchboard/releases/download/v0.4.0/SHA256SUMS.txt) before running it.

https://github.com/user-attachments/assets/ec8214ac-1c24-41fa-95b2-cbc72c18ccd9

*Friday?* · 30-second simulated call · Unmute for dialogue · [Video and transcript](docs/friday.md)

## Try it without an account

Open Switchboard and choose **Try a free simulation**. Watch the Assistant and Remote tracks as Avery checks for an appointment. Send an instruction, choose **End call**, and inspect the summary. No phone rings and no provider is charged.

**In the 0.5.0 test build**, choose **Settings → Simulate call** and open **Review simulation → Rehearsal**. Choose an appointment, billing credit, support case or general inquiry. Select a time in the summary to see the exact message behind it. Use the **Simulation** menu to compare the other examples instantly. The Windows download above is the published 0.4.0 release.

To practice a handoff, start a new simulation and select a scenario in **Review simulation**. You can rehearse an answered transfer, a missed transfer, or a request to call from your own number.

<details>
<summary>Watch the free simulator in action</summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/console.png">
  <img src="docs/images/demo.webp" alt="A free simulation starts on the welcome screen. Avery asks an auto shop for Friday availability. The operator follows the transcript, ends the call, reviews the summary and opens assistant setup." width="100%">
</picture>

*An accelerated, scripted rehearsal with fictional details. [View the console as a still image](docs/images/console.png).*

</details>

## Call your own phone

Live calling uses your own [OpenAI API project](https://platform.openai.com/) and [Telnyx](https://portal.telnyx.com/) line. Both services can charge for use. You need a voice-enabled outbound number and a different phone to answer.

1. Choose **Set up live calls**. Give your assistant a name, choose a voice and preview the introduction. You can resume at **Settings → Setup guide**.
2. Import your project key and SIP credentials in the desktop app. **See examples** walks you through each provider. The checks can verify model visibility and SIP authentication without dialing.
3. Confirm your outbound line, choose time and spending limits, and keep recording off for the sound check. Enter your receiving phone and choose **Prepare test call**. This adds it to your local allowlist and opens the review.
4. Check the number, greeting, objective and estimated charges. Only authorize and select **Dial** if you have permission to call and transcribe. Answer your phone, say a test word, and listen for it back.

[Follow the illustrated setup guide](docs/getting-started.md) for billing, secure media, outbound routing and trial-account restrictions. A successful credential check cannot prove that a carrier will connect a call. [Check the original call before redialing](docs/troubleshooting.md#call-status-is-unknown) if its status is uncertain.

## Make it yours

| What you want | Where to change it |
| --- | --- |
| “Hi, I’m Avery, Alex Reed’s AI assistant.” | **Profile → AI assistant** is the default. Add pronunciation hints and a short public reason suitable for voicemail. |
| “Hi, this is Avery, Alex Reed’s assistant.” | **Profile → Assistant only** requires a public name. Use it only where permitted and when disclosure requirements are met. The assistant is instructed to identify itself as AI when asked. |
| A longer conversation | **Settings → Limits** includes a 30-minute preset. The earlier of the time limit and estimated budget ends the session. Carrier fees and actual charges can exceed the estimate. |
| An additional destination | Enter it in **Live** and choose **Allow this number**. Review or remove numbers under **Settings → Limits**. |
| Help with verification | Save optional details in **Profile**. Each review starts with none selected. You can send one during a call after checking who is asking. |
| Someone asks to speak to you | Offer a callback or request a transfer to an allowed phone. Carrier support varies. A submitted transfer does not prove someone answered. |

## What stays private

- The desktop app uses [GPT-Live 1.1](https://developers.openai.com/api/docs/models/gpt-live-1.1) and [outbound SIP](https://developers.openai.com/api/docs/guides/voice-sip) directly. There is no Switchboard account server. OpenAI and the carrier process live calls. Your project key and SIP credentials are stored in the operating system’s credential store.
- The test build offers optional AI recaps for connected live calls under **Settings → Privacy**. They send spoken dialogue to OpenAI for a separate paid summary. Local highlights work with this option off.
- The assistant uses live transcription even when recording is off. Saving a transcript requires your approval. Audio recording is off by default, with separate controls for the spoken notice and a per-call consent confirmation.
- Call metadata, saved transcripts and optional recordings stay on your device. Protect the local files and backups. Confirm permission to call, use an AI voice, transcribe and record before dialing. A greeting setting cannot determine which rules apply.

[Call controls and handoff](docs/call-controls.md) · [Data, consent and deletion](docs/privacy.md) · [Troubleshooting](docs/troubleshooting.md) · [Report a security issue](SECURITY.md)

## Build from source

Install [Node.js 24, Rust and the platform tools](docs/development.md#build-from-source). The desktop app uses Tauri 2, Rust, SQLite, React, TypeScript, Vite, Tailwind CSS and Motion.

```sh
git clone https://github.com/DylanOpet/Switchboard.git
cd Switchboard
npm ci
npm run desktop
```

For just the browser simulator, use `npm run dev` in place of the last command. Use fictional data. The browser preview cannot import credentials or dial.

[Build and test](docs/development.md) · [Contribute](CONTRIBUTING.md) · [Desktop checks](https://github.com/DylanOpet/Switchboard/actions/workflows/desktop.yml) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)
