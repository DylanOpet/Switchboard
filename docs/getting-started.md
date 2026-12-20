# Your first Switchboard call

**Start with the free simulation.** You can see a conversation unfold, send an instruction, and end the rehearsal without an account or a phone. Live calls use your own OpenAI project and Telnyx account. They can incur charges.

[Install](#install-and-try-it) · [Assistant](#1-meet-your-assistant) · [OpenAI](#2-connect-openai) · [Telnyx](#3-connect-telnyx) · [Limits](#4-set-your-limits) · [Privacy](#5-choose-what-to-share) · [First call](#6-call-your-own-phone)

## Install and try it

1. On Windows, get the **Switchboard Desktop** x64 setup executable and checksum from [GitHub Releases](https://github.com/DylanOpet/Switchboard/releases). Verify the [checksum and signing status](development.md#verify-a-download) before running the installer. For macOS or a source build, use the [developer guide](development.md).
2. Open Switchboard and choose **Try a free simulation**. Follow the sample conversation about an oil change. Watch the two speaker tracks, then select **End call**.
3. Read the summary. Choose **Set up live calls** or return through **Settings → Setup guide** later. In setup, use **Save and exit** to keep completed steps. **Continue for now** lets you explore the next screen before you finish a provider check.

![The first screen offers a free rehearsal and guided live setup](images/welcome.png)

### Gather two different numbers

| Number | Where it goes | What it does |
| --- | --- | --- |
| Your active Telnyx voice number | Outbound caller ID | Identifies the outgoing line. Use a number you control and Telnyx accepts. |
| Your mobile phone | Phone to call | Rings when you authorize your first paid test. |

For both fields, use the country code. For a US number, enter `+1` followed by the ten digits. The screenshots use fictional numbers and simulated connection results. Leave other destinations out until you need them.

## 1. Meet your assistant

1. **Voice** · Keep Avery or choose a name. Press Play beside any voice to hear a prerecorded OpenAI sample. Select the row to use that voice. Listening needs internet access and works before you add a key. You can listen again in the call composer or **Settings → Assistant**.
2. **Your name** · Enter the public name you want people to hear, or leave it blank. You can add a pronunciation hint such as “Reed rhymes with seed.”
3. **Introduction** · Check the greeting bubble for the words your assistant will use. Choose **AI assistant** for your first test. The [greeting guide](call-controls.md#choose-an-introduction) explains the optional neutral wording and how to keep the reason for calling safe for voicemail.

![Assistant setup with a greeting, voice samples and a play button beside each voice](images/assistant.png)

## 2. Connect OpenAI

The short animations in setup use example data. Pause or select a segment to revisit a step. Choose **See examples** for detailed provider settings.

1. Open [OpenAI Platform](https://platform.openai.com/). Select the organization whose credits you intend to use. Keep an existing project or [create a dedicated project](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) called **Switchboard**.
2. Check [API billing](https://platform.openai.com/settings/organization/billing/overview) and project model access. Switchboard uses [GPT-Live 1.1](https://developers.openai.com/api/docs/models/gpt-live-1.1). API usage is [billed separately from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
3. Open [API keys](https://platform.openai.com/api-keys) with that project selected. Choose **Create new secret key** and give it a recognizable name. Your key needs model lookup and Live session access, including monitoring and call controls.
4. Turn off clipboard history and cross-device clipboard sync before copying secrets. Copy the new key once. Paste into **Project key** in the desktop app, then select **Import** or press Enter. You can also select **Import** directly to save the clipboard value to your system credential store. The browser preview keeps these controls disabled. Keep keys out of chat, screenshots, objectives and support tickets.
5. Select **Check OpenAI access**. A successful result means the key can see the model. Project funding, live permissions and phone routing still need separate checks.

![The OpenAI step separates credential storage from the model check](images/openai.png)

### Which voice model should I use?

Switchboard uses **GPT-Live 1.1** for [outbound SIP calls](https://developers.openai.com/api/docs/guides/voice-sip). Choose the voice you like in Assistant. There is no model setting to configure.

OpenAI also lists GPT-Live 1.2 in its [Live session reference](https://developers.openai.com/api/reference/resources/live/methods/create). [Realtime 2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1) is a different model family. This release has no tested calling path for either alternative.

## 3. Connect Telnyx

Telnyx has five short pages inside step 3. Each animation repeats until you move on. Use the bars under the example to jump to a particular action, or pause while you work in [Mission Control](https://portal.telnyx.com/). Choose **Save and exit** and return through **Settings → Setup guide** to pick up on the same page. With reduced motion enabled, use the bars or press Play.

### Number

Open [My Numbers](https://portal.telnyx.com/#/voice/my-numbers) and find an active Telnyx voice number you control. You’ll enter it on the Caller ID page. The number in the animation is fictional. Your own receiving phone goes in the final test step.

If you’re setting up an account, check your balance and [Account Levels](https://portal.telnyx.com/#/account/account-levels). Older accounts may show [Verifications](https://support.telnyx.com/en/articles/1130595-account-verification). Complete verification directly with Telnyx. Review any requests for payment or a new number yourself.

**On a [trial account](https://developers.telnyx.com/docs/account-setup/using-trial-account), you can call only the verified phone.** Check your receiving mobile under [Verified Numbers](https://portal.telnyx.com/#/numbers/verified-numbers). This is separate from account verification.

![Telnyx number setup with the My Numbers walkthrough](images/telnyx.png)

### SIP connection

1. In [Voice → SIP Trunking](https://portal.telnyx.com/#/voice/connections), open your existing **Credentials** connection, or create one named **Switchboard**.
2. Open [Authentication and routing](https://support.telnyx.com/en/articles/4245868-sip-connection-types). Save a unique SIP username and password. Keep your Telnyx account login and management API key separate.
3. In the desktop app, copy the username into **SIP username** and choose **Import**. Then repeat for **SIP password**. Check the credentials before continuing. A successful check confirms SIP authentication only.

### Security

In [SIP Trunking](https://portal.telnyx.com/#/voice/connections), edit your connection and select **Outbound**. Enable **Encrypted Media** and save. Choose SDES-SRTP if prompted. Switchboard uses TLS on port 5061 automatically. The inbound transport setting controls a different direction. If your page looks different, check [Telnyx’s encryption guide](https://support.telnyx.com/en/articles/4404575-tls-and-srtp).

### Outbound

1. Open [Voice → Outbound Voice Profiles](https://portal.telnyx.com/#/outbound-profiles). Open a suitable existing profile or choose **Add New Profile**. Under **Configuration**, try one channel and a $5 daily spending limit per connection where available. Leave recording off.
2. Under **Allowed Destinations**, enable only the countries needed for the test. In **Connections and applications**, choose **Assign connection/app**, select your SIP connection and save.

### Caller ID

In [My Numbers](https://portal.telnyx.com/#/voice/my-numbers), check the SIP connection beside your line. Reassigning an existing number can redirect incoming calls. Leave carrier recording off. Copy the authorized number into **Outbound caller ID** in Switchboard.

If a [caller ID override](https://support.telnyx.com/en/articles/4404448-sip-connection-inbound-outbound-settings) applies to normal calls, confirm it matches that number. Tick the routing confirmation only after checking the actual settings.

| Setting | Value for this setup |
| --- | --- |
| SIP endpoint | `sips:sip.telnyx.com:5061` |
| Authentication | SIP Digest using the connection username and password |
| Media | SDES-SRTP. The endpoints negotiate the audio codec. |
| Caller ID | Your authorized outbound number in international format |
| Inbound webhook | None needed for outbound dialing |

Telnyx has illustrated guides for [connection setup](https://support.telnyx.com/en/articles/8096455-how-to-configure-a-sip-trunk), [outbound profiles and limits](https://support.telnyx.com/en/articles/4320411-more-about-outbound-voice-profiles) and [TLS and SRTP](https://support.telnyx.com/en/articles/4404575-tls-and-srtp). See also [OpenAI’s outbound SIP requirements](https://developers.openai.com/api/docs/guides/voice-sip#place-an-outbound-call).

![The interactive setup guide shows sample carrier limits](images/example.png)

### Check without calling

**Check SIP credentials** tests Digest authentication over TLS without dialing. If the result is inconclusive, [check the connection policy](troubleshooting.md#the-sip-check-is-inconclusive-or-failed). Only an answered test can establish whether audio works in both directions.

## 4. Set your limits

Choose **Quick test** for your first call. You can change the preset or enter custom values in **Settings → Limits**. **These limits apply to future calls**, including the test. The timer starts when dialing begins, so ringing counts. The first limit reached ends the local call.

| Preset | Time limit | Estimated budget |
| --- | --- | --- |
| Quick test | 45 seconds | $0.25 |
| Everyday | 5 minutes | $1.00 |
| Long call | 30 minutes | $1.50 |

Switchboard includes a [screening timeout](call-controls.md#when-a-screener-answers). The default is 90 seconds of silence after the app recognizes a call screener. This setting leaves the ordinary call limit in place for conversations and holds.

OpenAI lists an [active session rate of $0.05 per minute](https://developers.openai.com/api/docs/models/gpt-live-1.1). At that rate, 30 active minutes cost an estimated $1.50 for voice. Setting a 30-minute maximum does not prepay 30 minutes. Telnyx bills separately. If **Carrier $/min** is zero, the estimate excludes those charges. Enter your rate for a closer estimate and raise the budget if needed. The app’s limit cannot guarantee the final invoice.

![Call length, estimated budget and optional carrier rate appear together](images/limits.png)

## 5. Choose what to share

Leave **recording off** and skip private details for this test. Live transcription still runs. You decide at the end whether to save a transcript. Review the [data and consent guide](privacy.md) before calling anyone else.

![Privacy settings distinguish audio recording from other call data](images/privacy.png)

## 6. Call your own phone

Keep your mobile, the desktop app and the Telnyx portal nearby. A prepared draft and the review screen are safe places to stop. **Only press Dial when you want a real, paid call.**

1. Under **Check your setup**, look for **Model visible**, **Authenticated** and **Confirmed by you**. Select any incomplete row to fix it. If you restarted the app, rerun the provider checks.
2. Enter your mobile in **Phone to call**. Choose **Prepare test call**. This adds your mobile to the local allowlist and opens the review for a sound check. It makes no call.

   ![The final setup screen checks readiness before preparing a sound check](images/review.png)

3. In **Authorize outbound call**, check caller ID, destination, AI greeting, objective, [voicemail preview](call-controls.md#preview-a-voicemail), time and cost. Leave private details, recording and automatic transfer off. If you have permission to call and transcribe, authorize **one** paid call and select **Dial** once. If the two-minute review expires, go **Back** and choose **Review live call** again.

   ![The authorization dialog shows a fictional number, estimated charges and the unchecked paid-call permission. Dial is disabled.](images/authorize.png)

4. Answer your phone. Verify the greeting, say “ocean,” and listen for the reply. Check that the transcript shows both speakers. Select **End call** when done.
5. Read the summary and compare [OpenAI usage](https://platform.openai.com/usage) with the Telnyx call record. Save a transcript only if you want a local copy.

![The console shows the two speaker tracks, current call status and transcript](images/console.png)

The allowlist controls who Switchboard can call or transfer to. An empty list blocks both. In the live composer, type a name or part of a phone number in **Destination**. Use the arrow keys to highlight a contact, then press **Tab** or **Enter**, or click a match. **Esc** dismisses the list. Search uses local allowed numbers only.

For a new destination, enter the full number and choose **Add to allowed numbers**. Enter a display name, check the prefilled number, then choose **Add number**. This saves it immediately for calls and transfers and fills in the destination. Dialing still requires review and authorization.

To edit or remove contacts, open **Settings → Allowed numbers** and choose **Save settings** after your changes. Existing unnamed entries can still be found by number. You only need to change the Telnyx portal if the carrier restricts the destination.

If the connection drops or status becomes uncertain, [check the original call before redialing](troubleshooting.md#call-status-is-unknown). When you are ready, explore [live instructions, keypad tones and handoff](call-controls.md).
