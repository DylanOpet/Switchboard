# Make the assistant your own

[First call](getting-started.md) · [Data and consent](privacy.md) · [Troubleshooting](troubleshooting.md)

## Choose an introduction

Open **Profile** or choose **Settings → Assistant → Edit profile**. Enter a name, the public name of the person represented and an optional pronunciation hint. The **public name** can be heard on a call screener, voicemail, or speakerphone. Use only the part you intend to share. Select **Save profile**. Choose a voice in the composer, or set one for future calls under **Settings → Assistant → Default voice**.

| Choice | Example |
| --- | --- |
| **AI assistant**, the default | “Hi, I’m Avery, Alex Reed’s AI assistant.” |
| **Assistant only**, with a public name | “Hi, this is Avery, Alex Reed’s assistant.” |
| Short public reason | “I’m calling about a service appointment.” |

The **Assistant only** option requires a public name. Use it only when permitted and when any required AI disclosure is already addressed. The assistant is instructed to identify itself as AI if asked and never to pretend to be you. The greeting preview describes the intended wording. Generated speech can vary. Monitor the conversation and stop if a required disclosure is missing. See [OpenAI’s SIP guidance](https://developers.openai.com/api/docs/guides/voice-sip) and [disclosure playback considerations](https://developers.openai.com/api/docs/guides/live-conversations#deliver-a-disclosure).

### Write an objective

Give the assistant a goal, a fallback, and a clear boundary.

> Ask whether there’s an opening for an oil change on Friday afternoon. If Friday is full, ask for the first opening next week. Get the price before booking. Do not agree to extra work.

Expand **Introduction** in the composer. Enter a short **Opening topic**, such as “Friday availability.” If you leave it blank, the assistant is prompted to derive a general reason from the objective. It waits for screening prompts, repeats the introduction for a new listener and keeps voicemail brief. Never place sensitive facts, login codes or payment details in the objective.

## Share one detail at a time

1. Open **Private details** in the assistant profile. Add only what you need. The available fields are full name, date of birth, phone number, email address and mailing address. Review spelling. Use a country code for the phone and `YYYY-MM-DD` for the date.
2. Leave all details unchecked while reviewing a call if you prefer to wait for a request. Each new call starts with none selected.
3. During a connected call, verify who is asking. Open **Details**, select the requested item, and choose **Send selected detail**. OpenAI receives that value for the rest of the call. Alternatively, select a field in review to send it at dialing.
4. Watch the transcript. The assistant receives spelling guidance, but transcription and pronunciation can still be wrong. End the call if the recipient or the request seems unusual.

A saved record or a successful identity check does not grant permission to access someone else’s information. Respect the recipient’s verification process. If they need you directly, use a handoff or callback.

## During a call

| Control | Use it for |
| --- | --- |
| **Assistant instruction** | Give a short correction, such as “Ask for the total with tax.” Press **Enter** to send or **Shift+Enter** for a new line. Instructions can appear in the transcript. |
| **Auto-scroll** | Turn this off to read an earlier exchange. Turn it back on to follow new messages. |
| **Keypad** | Send individual touch tones to a phone menu. Avoid entering private codes or payment data. |
| **Offer callback** | Ask the recipient to call the person on file. This cancels pending automatic handoff. It does not schedule another call or text anyone. |
| **Transfer** | Review and confirm a different allowed destination. Additional phone charges can apply. |
| **End call** | Request an immediate hang-up. Wait for the final status. If it is unclear, [check the carrier](troubleshooting.md#call-status-is-unknown). |

The status above the conversation distinguishes dialing, ringing and pauses between speakers. A waiting indicator is a visual cue only. The two speaker tracks show activity reported by the call or simulator.

## Hand a call to yourself

A handoff asks the carrier to connect the recipient to your phone so the assistant can step out. The assistant leaves the conversation once the transfer completes. Voicemail can answer a transferred call.

### Rehearse first

Choose **Settings → Simulate call**, then **Review simulation** and select an answer, no-answer or caller-ID rehearsal. Use these scripted scenarios to learn the controls. They cannot verify a carrier transfer.

### Prepare the carrier and the app

1. In Telnyx, open the SIP connection’s **Configuration → Advanced settings** and enable **Confirm blind transfer** if available. This lets the carrier wait for the transfer outcome and keep the original call on a failed attempt. Check the [Telnyx transfer guide](https://support.telnyx.com/en/articles/2026120101-transfer-calls-using-sip-refer) and [channel limits](https://support.telnyx.com/en/articles/1130717-limits-on-concurrent-outbound-calls). A one-channel limit may restrict a second leg. Check before changing any limits.
2. In Switchboard, save a public name and your personal phone in the assistant profile. Under **Settings → Allowed numbers**, choose **Add number**, give it a name, enter the phone number and save settings.
3. Choose a **different** consenting test contact and add that number as well. Your Telnyx caller ID, the contact and your mobile must all be different. You cannot practice a real transfer back to the phone that is already answering.
4. Check that the original person agrees before a manual transfer. Select **Transfer to me**, verify the final digits, then **Confirm transfer**. For a different allowed number, use **Transfer → Review transfer → Confirm transfer**.

For automatic handoff, explicitly approve **one automatic transfer** during call review. The assistant can offer to connect you when a person asks to speak with you. The app looks for an eligible request, an offer and a clear acceptance. Remain present. If the response is unclear, verify it yourself before acting.

**A request sent to the carrier is not proof that you answered.** [OpenAI forwards the transfer request](https://developers.openai.com/api/docs/guides/voice-sip) and the carrier manages the remaining connection. Check the actual phone and carrier record. Local recording stops when the transfer starts. A transferred leg can continue beyond the app’s time and cost limits.

### When the office requires your own phone

If the original recipient is still present, **Offer callback** prompts the assistant to ask for a call to the number already on file. If the office requires you to initiate the call, the assistant can ask for a direct number or extension instead. Routing a transfer to your mobile and granting permission to speak its digits are separate choices. Approve **Phone number** only when you want that value available to the assistant.

## After the call

The call summary shows the main result and follow-up steps next to the transcript. Click a timestamp beside a highlight to see the words it came from. The selected time and matching words are highlighted together. Confirm commitments against the conversation, especially when someone has offered a time without booking it. Use the copy icon beside a case or confirmation code to put it on the system clipboard.

- Press **Ctrl+F** on Windows or **Command+F** on Mac to find messages. **Enter** advances, **Shift+Enter** goes back and **Escape** clears the search. Compact windows have separate **Highlights** and **Transcript** views.
- Open **Session details** for elapsed time, usage, termination reason, audio status and cost estimates. **Recording requested** indicates the setting at dial time. Check the local tracks before relying on a recording.
- By default, live highlights use local excerpts. For an additional paid summary, enable **Settings → Privacy → Automatically summarize live calls** before review. The review shows a notice when enabled. An AI recap can make mistakes. Check the linked quotes before acting. [See what gets sent and saved](privacy.md#optional-ai-recaps).
- **Save transcript → Approve and save** stores the conversation, including operator instructions and any AI recap, on this computer. Leave it unsaved and start another call or quit to discard the dialogue and recap. Metadata and any separately approved recordings remain.

In **History**, select a column header for **Started**, **Destination** or **Duration** to change the sort order. Press **Ctrl+F** or **Command+F** to find a call by number, date, time, status, duration or mode. Use the arrow keys to choose a match, **Page Down** or **Page Up** to change pages and **Enter** to open it. History search uses call details only. To search the conversation, open that call first.

To try the examples offline, open **Review simulation → Rehearsal** and choose **Appointment availability**, **Billing credit**, **Technical support** or **General inquiry**. Let the script finish. The **Simulation** menu in a complete example opens the other scripted summaries immediately. Each selection creates a local simulation history entry. An interrupted example shows only the lines already heard.
