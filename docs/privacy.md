# What happens to your call data

[First call](getting-started.md) · [Call controls](call-controls.md) · [Replace credentials](troubleshooting.md#replace-a-credential)

**For a low-exposure first test, use your own phone, keep audio recording off, leave all private details unchecked and skip transcript saving.** A live call still sends audio to OpenAI and the phone network, generates a live transcript and creates a local history entry.

## Before calling

Confirm that you can contact the destination, use an AI voice and transcribe the call. Check the rules that apply to everyone involved, including disclosure, consent, calling hours and opt-outs. If you are unsure, use the simulator. Honor a request to stop the call immediately.

- **AI introduction** identifies the assistant. Use neutral greeting wording only where permitted. The assistant must answer honestly if asked about its identity.
- **Transcription** runs during live calls regardless of audio recording. If transcription is inappropriate for a call, do not dial with Switchboard.
- **Local audio recording** starts off on a fresh install. In **Settings → Privacy**, choose **Preselect local recording for live calls** to change the default. Each recorded call still requires your separate confirmation. The guided sound check starts with recording off. If someone withdraws consent, select **Stop recording** immediately. The assistant cannot switch off local capture for you. End the call to stop live transcription.
- **Announce recording at the start** is a separate instruction to the assistant. It is on by default when recording. Omit it only where permitted and where any required disclosure or consent has already been handled. Capture can begin before a spoken notice. Obtain any required prior consent before dialing.
- **Save transcript** is a separate decision at the end. Check the transcript first. It can include operator messages, names, verification details and other private speech.

The app cannot determine the law for a particular call or guarantee what a listener heard. See [OpenAI’s telephony guidance](https://developers.openai.com/api/docs/guides/voice-sip) and [guidance on verifying spoken disclosures](https://developers.openai.com/api/docs/guides/live-conversations#deliver-a-disclosure). For regulated or confidential information, check your provider agreements and required safeguards before use.

## Which services receive data?

| Action | Data flow |
| --- | --- |
| Simulate a call | Switchboard runs a local scripted conversation. The desktop app keeps local history. The simulation makes no OpenAI or Telnyx call. |
| Play a voice sample | Pressing Play requests a prerecorded clip from `cdn.openai.com`. The request identifies the voice and exposes normal connection information such as your IP address. It excludes your name, greeting, call details and API key. The player stops when you leave the screen. |
| Import credentials | The desktop app reads the clipboard in Rust. Pasting reserves a value in native memory for up to 90 seconds. The field displays a fixed mask. Import saves it to the OS credential manager. Leaving the form discards pending pastes. The browser preview cannot import credentials. |
| Check OpenAI | Switchboard authenticates to OpenAI and requests the model description. It creates no call session. |
| Check SIP | Switchboard contacts the Telnyx registrar over TLS and answers its Digest challenge. The check asks for registration status without adding a binding or dialing. |
| Authorize a call | The desktop backend sends an authenticated [Live session request](https://developers.openai.com/api/reference/resources/live/methods/create) to OpenAI. It includes the caller and destination numbers, SIP endpoint, SIP username and password, voice, objective, greeting instructions and selected profile facts. OpenAI uses the trunk credentials to place the call through Telnyx. |
| Talk and monitor | OpenAI and the carrier handle call audio. The desktop receives status, transcript changes, reflected audio and usage through a [sideband connection](https://developers.openai.com/api/docs/guides/voice-server-controls). Even with recording off, the desktop uses audio in memory for the meters, silence detection and mailbox tone checks. |
| Leave a voicemail | Switchboard builds the script locally. When a greeting and tone are detected, it sends the reviewed script and any selected callback number to OpenAI for speech. Anyone with mailbox access may hear it. The script is excluded from call metadata. It may appear in saved speech or recordings. |
| Send context, an instruction, a detail or a tone | OpenAI receives the selected content or keypad event. Quiet context can influence later speech. Both quiet notes and instructions appear in an approved transcript. The person or system on the other end can hear spoken answers or tones. A detail sent to the session can remain available for the rest of the call. |
| Request a transfer | OpenAI and the carrier receive the target number for routing. This is separate from permission for the assistant to read the number aloud. |

Switchboard requests `store: false` for GPT-Live sessions. OpenAI’s [API data controls](https://developers.openai.com/api/docs/guides/your-data) describe separate abuse-monitoring retention and organization-specific controls. The carrier can also retain routing and billing records. Check [Telnyx recording settings](https://support.telnyx.com/en/articles/5377454-call-recording) separately. Local recording preferences cannot change a carrier or recipient’s recording behavior.

## Optional AI recaps

Switchboard keeps **Automatically summarize live calls** off by default, including upgrades. Turn it on under **Settings → Privacy** only when you have permission to send the spoken dialogue for additional processing. The choice applies to subsequent live calls, independently of audio recording and local transcript saving.

After an eligible connected call ends, Switchboard makes one text request to the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) with `store: false` using your project key. The request contains speaker roles, line numbers and the words spoken by the assistant and the other party. Those words can include personal details. It excludes audio, operator-only notes, profile fields, routing details and the original objective unless someone says them aloud. Provider retention controls still apply.

At the listed [GPT-6 Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna), a recap with 2,000 input and 200 output tokens costs an estimated $0.0003, in addition to voice and carrier charges. The summary shows the estimated recap charge when usage is available. History lists the voice and carrier estimate. Check your provider bills for actual charges, including a response that timed out or could not be displayed.

Simulations and opening History never request a new recap. The app falls back to local excerpts when the setting is off, the transcript is ineligible, the estimated cost would exceed the budget, the service fails or the response cannot be validated. You can save a transcript while the recap is pending. A late result can update an approved transcript but cannot recreate a deleted entry. Copying a code can put it in clipboard history or on synchronized devices.

## What stays on the computer?

| Location | Contents |
| --- | --- |
| Windows Credential Manager or macOS Keychain | OpenAI project key, SIP username, SIP password and the assistant profile, including optional verification details. |
| Local SQLite database | Setup progress, preferences, caller ID, allowed phone numbers, limits, call metadata and individually saved transcripts with any associated recaps. Call records can include destination, timestamps, voice, session ID, usage, estimated cost, outcome and transfer status. |
| Memory | Current draft, unsaved dialogue and recaps, live controls and active session data. The current unsaved transcript is lost when discarded, replaced or closed. |
| Local recordings folder | When authorized, separate assistant and remote WAV files. Each track is mono, 24 kHz, 16-bit PCM. Missing audio events or interruptions can leave gaps or incomplete files. |

Opening a recorded call in **History** reads the local tracks to show the waveform and, for voicemail, check the timing of speech near a possible beep. Press Play to listen. Switchboard mixes the tracks in memory in short blocks, without creating a combined file or sending audio to an external service. Saving or discarding the text transcript is a separate choice.

The release build uses the following [application data folder](https://v2.tauri.app/reference/javascript/api/namespacepath/#applocaldatadir). Look for `switchboard.sqlite3` and, after recording, the `recordings` subfolder.

- Windows — `%LOCALAPPDATA%\io.github.dylanopet.switchboard\`
- macOS — `~/Library/Application Support/io.github.dylanopet.switchboard/`

**SQLite and WAV files have no additional app-level encryption.** Use a protected OS account and disk encryption. Consider whether backups or sync tools can copy the folder. A personal phone saved for handoff can also appear in the allowlist and call history.

## Remove local data

- In **History**, open a completed call and confirm **Delete** to remove its record, saved transcript, recap and associated local recordings. Resolve an uncertain call before deleting it.
- Stopping a recording leaves previously recorded audio on disk. A transfer also stops local recording.
- To remove a verification detail, edit the profile, clear the field and save. Check the allowlist separately. Existing transcripts and recordings can still contain an earlier value.
- Remove saved credentials in **Settings → Connections**. [Rotate or revoke provider credentials](troubleshooting.md#replace-a-credential) if retiring a device or handling a leak.
- Clear clipboard history if you copied a secret while it was enabled. The app can clear the current clipboard value after import, but it cannot erase clipboard-manager history, synchronized copies, backups or provider records.

Never post a call recording, transcript, screenshot with identifiers, database or credential in a public issue. Use the project’s [security guidance](../SECURITY.md) for confidential reports.
