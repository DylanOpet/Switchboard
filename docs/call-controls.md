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

Expand **Introduction** in the composer. Enter a short **Opening topic**, such as “Friday availability.” If you leave it blank, the assistant is prompted to derive a general reason from the objective. It waits for a screener’s prompt, gives a short introduction, then waits for a person to pick up. Never place sensitive facts, login codes or payment details in the objective.

## Preview a voicemail

Expand **Voicemail** under **Introduction**. Choose what should happen if a mailbox answers this call.

For a separate voicemail, start in **From objective** and paste two paragraphs into **Call objective** with a blank line between them. Switchboard keeps paragraph one as the live instructions and moves paragraph two into **Write a message**. You can also type the two paragraphs. Choose **Undo** to put them back together. A single line break stays in your instructions. Existing custom messages and **Hang up without a message** take precedence.

Write just the words to say after the greeting. Switchboard adds the introduction for you. Check the full **Voicemail preview** before authorizing. If you have more than two paragraphs, use **Write a message** directly.

| Choice | What the assistant receives |
| --- | --- |
| **From objective** | Your public opening topic, or a short phrase selected locally from common topics. Unrecognized objectives use “I’m following up on a request.” |
| **Write a message** | Up to 1,200 characters after the public greeting. Keep it short enough for the mailbox. Write only what anyone with access to the mailbox may hear. |
| **Hang up without a message** | Switchboard requests a hang-up when it detects a mailbox. |

The preview includes the public greeting, the recording notice if selected, and an optional **Callback number**. To include a number, choose a different allowed phone from the list. This authorizes reading that number in the message. It grants no transfer permission. Switchboard never fills this field from your private profile. Changing the destination clears the callback selection.

Check the complete wording in **Review live call** before authorizing. The objective, greeting and any separately approved details go to OpenAI at dialing. Switchboard holds the prepared message locally until it recognizes a mailbox prompt and either detects the end of a likely recording tone or receives your manual confirmation.

Switchboard listens through business announcements, menu options and hold music. It checks for a short, pure 440 Hz beep as well as higher tones. If you know the recording tone has finished and **Waiting for tone** is still showing, select **Send prepared voicemail now** during a quiet gap. The button sends only the reviewed wording. It cannot start a call, repeat a message, or bypass **Hang up without a message**. If a person takes over, select **Person answered**.

Switchboard requests a hang-up when it recognizes the mailbox review or send menu. It never presses a key automatically or retries the message. Some systems require a separate confirmation. If the assistant starts speaking on its own, the summary can show **Voicemail attempted** even without a separate send instruction. Use **Play from** to check the opening and listen for the mailbox prompt that follows. A local recording can show what the assistant said. Only the other end can confirm what the mailbox saved or what the recipient did.

To try it offline, open **Settings → Simulate call**, edit **Voicemail**, and select **Review simulation → Rehearsal → Voicemail · After screening**. The final timestamp in the summary takes you to the simulated message.

## When a screener answers

**Ringing** and **Connected** reflect the phone connection. A screener can answer while the receiving phone is still ringing. Switchboard infers screening, waiting, conversation, hold and mailbox activity from the remote transcript and audio. Recognition currently uses English prompts.

With iPhone Call Screening, the assistant gives only its short public introduction and reason when asked for a name. During “please stay on the line,” it listens. If a person picks up, the conversation continues. If the screener says the person is unavailable and invites an additional message after the tone, Switchboard waits for that tone to end before requesting the reviewed voicemail. The first screening tone and an unavailable announcement alone cannot trigger the message.

After a recognized screener, 30 seconds of silence shows a countdown. At 60 seconds it warns you and at 90 seconds it requests a hang-up. Change this under **Settings → Limits → Silence after call screening**, or turn it off. **Keep waiting** disables this timer for the current call. If someone picks up and the display still shows screening or a voicemail greeting, select **Person answered** to stop automatic voicemail handling before dispatch.

Silence by itself never triggers a voicemail. Ordinary conversations and holds retain your normal call and spending limits, including the 30-minute **Long call** preset. The clock runs from dialing. All limits continue to apply during screening.

## Share one detail at a time

1. Open **Private details** in the assistant profile. Add only what you need. The available fields are full name, date of birth, phone number, email address and mailing address. Review spelling. Use a country code for the phone and `YYYY-MM-DD` for the date.
2. Leave all details unchecked while reviewing a call if you prefer to wait for a request. Each new call starts with none selected.
3. During a connected call, verify who is asking. Open **Details**, select the requested item, and choose **Send selected detail**. OpenAI receives that value for the rest of the call. Alternatively, select a field in review to send it at dialing.
4. Watch the transcript. The assistant receives spelling guidance, but transcription and pronunciation can still be wrong. End the call if the recipient or the request seems unusual.

A saved record or a successful identity check does not grant permission to access someone else’s information. Respect the recipient’s verification process. If they need you directly, use a handoff or callback.

## During a call

| Control | Use it for |
| --- | --- |
| **Quiet context** | The default. Send a note such as “Friday after 2 works too.” It can inform a later answer without requesting speech. |
| **Interrupt & instruct** | Give an immediate correction, such as “Stop, don’t book that time.” It may interrupt the assistant. The editor returns to quiet context after sending. |
| **Auto-scroll** | Turn this off to read an earlier exchange. Turn it back on to follow new messages. |
| **Keypad** | Send individual touch tones to a phone menu. Avoid entering private codes or payment data. |
| **Offer callback** | Ask the recipient to call the person on file. This cancels pending automatic handoff. It does not schedule another call or text anyone. |
| **Transfer** | Review and confirm a different allowed destination. Additional phone charges can apply. |
| **End call** | Request an immediate hang-up. Wait for the final status. If it is unclear, [check the carrier](troubleshooting.md#call-status-is-unknown). |

Press **Enter** to send or **Shift+Enter** for a new line. A receipt means GPT-Live acknowledged the update. It can still take time to influence a response. Both kinds of update go to OpenAI and can affect what the assistant says. They also appear in the transcript if you save it. See [GPT-Live context delivery](https://developers.openai.com/api/docs/guides/live-conversations).

The two speaker tracks show activity reported by the call or simulator.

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
- Open a recorded call in **History** and press **Play recording** at the bottom of the summary. Choose **Both**, **Assistant** or **Remote** without losing your place. Click the waveform to seek, or focus it and use the arrow keys to move five seconds at a time. A play icon beside a transcript timestamp starts playback near that line. Closing the summary stops playback.
- **Recording** reflects the audio found on this device. **Partial** means a track is missing or shorter than expected. **Unavailable** means Switchboard could not open a playable track. **Session details** also shows elapsed time, usage, termination reason and cost estimates.
- By default, live highlights use local excerpts. For an additional paid summary, enable **Settings → Privacy → Automatically summarize live calls** before review. The review shows a notice when enabled. An AI recap can make mistakes. Check the linked quotes before acting. [See what gets sent and saved](privacy.md#optional-ai-recaps).
- **Save transcript → Approve and save** stores the conversation, including operator instructions and any AI recap, on this computer. **Transcript saved locally** confirms the text was saved. Leave it unsaved and start another call or quit to discard the dialogue and recap. Metadata stays in History. You can play any separately approved recordings even without a transcript.

In **History**, select a column header for **Started**, **Destination** or **Duration** to change the sort order. Press **Ctrl+F** or **Command+F** to find a call by number, date, time, status, duration or mode. Use the arrow keys to choose a match, **Page Down** or **Page Up** to change pages and **Enter** to open it. History search uses call details only. To search the conversation, open that call first.

To try the examples offline, open **Review simulation → Rehearsal** and choose **Appointment availability**, **Billing credit**, **Technical support** or **General inquiry**. Let the script finish. The **Simulation** menu in a complete example opens the other scripted summaries immediately. Each selection creates a local simulation history entry. An interrupted example shows only the lines already heard.
