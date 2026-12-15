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

Keep Avery or choose a name. **Calling for** is the public name the assistant may say. If pronunciation matters, try a plain hint such as “Reed rhymes with seed.” Choose a voice and check the introduction preview.

Choose **AI assistant** for your first test. The [greeting guide](call-controls.md#choose-an-introduction) explains the optional neutral wording and how to keep the reason for calling safe for voicemail.

![Assistant setup shows how the introduction will read](images/assistant.png)

## 2. Connect OpenAI

1. Open [OpenAI Platform](https://platform.openai.com/). Select the organization whose credits you intend to use. Keep an existing project or [create a dedicated project](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) called **Switchboard**.
2. Check [API billing](https://platform.openai.com/settings/organization/billing/overview) and project model access. Switchboard uses [GPT-Live 1.1](https://developers.openai.com/api/docs/models/gpt-live-1.1). API usage is [billed separately from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
3. Open [API keys](https://platform.openai.com/api-keys) with that project selected. Choose **Create new secret key** and give it a recognizable name. Your key needs model lookup and Live session access, including monitoring and call controls.
4. Turn off clipboard history and cross-device clipboard sync before copying secrets. Copy the new key once. In the desktop app, select **Import** beside **Project key**. The app saves it in your operating system’s credential store. Keep keys out of chat, screenshots, objectives and support tickets.
5. Select **Check OpenAI access**. A successful result means the key can see the model. Project funding, live permissions and phone routing still need separate checks.

![The OpenAI step separates credential storage from the model check](images/openai.png)

## 3. Connect Telnyx

Open [Mission Control](https://portal.telnyx.com/). Switchboard guides you through the portal. Select **See examples** on either provider screen to step through sample settings. It does not need a Telnyx account password or management API key.

### Prepare the account

Check your balance, [account level or verification status](https://support.telnyx.com/en/articles/1130595-account-verification) and authorization to call your test destination. Complete any required verification directly with Telnyx. In [My Numbers](https://portal.telnyx.com/#/voice/my-numbers), confirm your outgoing number is active and voice enabled. Reuse an eligible line and review any purchase or funding request yourself.

**On a [Telnyx trial account](https://developers.telnyx.com/docs/account-setup/levels-and-capabilities/trial#voice), the receiving phone must be your verified number.** Check your mobile in Mission Control. Account identity verification and verifying a phone number are separate steps.

### Set up the outgoing line

1. In [Voice → SIP Trunking](https://portal.telnyx.com/#/voice/connections), create a **Credentials** connection named **Switchboard**. Find the generated username and password in [Authentication & Routing](https://support.telnyx.com/en/articles/4245868-sip-connection-types). Use a unique SIP password. Copy the username, select **Import** beside **SIP username**, then repeat for **SIP password**.
2. Enable encrypted media and Opus where offered. Some controls cover only inbound traffic. For outbound calls, the Live service connects with TLS signaling and requires SDES-SRTP media. Confirm your trunk supports both. The two endpoints negotiate audio on the call.
3. In **Outbound Voice Profiles**, create a profile for this connection. Allow US domestic calls for the initial test. Leave unneeded destinations disabled. Under advanced settings, choose **1** concurrent channel and a **$5 daily spend limit per connection** where available. This carrier limit resets at midnight UTC. Leave outbound call recording off.
4. Attach the connection to that profile. Check the connection’s **Outbound** settings to confirm the selected profile and caller ID. If using a caller ID override, set it to the same eligible Telnyx number you will enter in Switchboard.
5. In **My Numbers**, assign your dedicated number to this connection. Reassigning an existing number can change where incoming calls go. Check any existing routing first. Leave carrier recording off on the number, too.

| Setting | Value for this setup |
| --- | --- |
| SIP endpoint | `sips:sip.telnyx.com:5061` |
| Authentication | SIP Digest using the connection username and password |
| Media | SDES-SRTP, with Opus enabled where available |
| Caller ID | Your authorized outbound number in international format |
| Inbound webhook | None needed for outbound dialing |

Telnyx has illustrated guides for [connection setup](https://support.telnyx.com/en/articles/8096455-how-to-configure-a-sip-trunk), [outbound profiles and limits](https://support.telnyx.com/en/articles/4320411-more-about-outbound-voice-profiles) and [TLS and SRTP](https://support.telnyx.com/en/articles/4404575-tls-and-srtp). See also [OpenAI’s outbound SIP requirements](https://developers.openai.com/api/docs/guides/voice-sip#place-an-outbound-call).

![The interactive setup guide shows sample carrier limits](images/example.png)

### Check without calling

Enter **Outbound caller ID** in Switchboard. Confirm caller ID, outbound routing and secure media only after checking them with your carrier. Choose **Check SIP credentials**. It tests Digest authentication over TLS without dialing. If the result is inconclusive, [check the connection policy](troubleshooting.md#the-sip-check-is-inconclusive-or-failed). Only an answered test can establish whether audio works in both directions.

![The Telnyx step guides you through carrier settings and SIP credentials](images/telnyx.png)

## 4. Set your limits

Choose **Quick test** for your first call. You can change the preset or enter custom values in **Settings → Limits**. **These limits apply to future calls**, including the test. The timer starts when dialing begins, so ringing counts. The first limit reached ends the local call.

| Preset | Time limit | Estimated budget |
| --- | --- | --- |
| Quick test | 45 seconds | $0.25 |
| Everyday | 5 minutes | $1.00 |
| Long call | 30 minutes | $1.50 |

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

3. In **Authorize outbound call**, check caller ID, destination, AI greeting, objective, time and cost. Leave private details, recording and automatic transfer off. If you have permission to call and transcribe, authorize **one** paid call and select **Dial** once. If the two-minute review expires, go **Back** and choose **Review live call** again.

   ![The authorization dialog shows a fictional number, estimated charges and the unchecked paid-call permission. Dial is disabled.](images/authorize.png)

4. Answer your phone. Verify the greeting, say “ocean,” and listen for the reply. Check that the transcript shows both speakers. Select **End call** when done.
5. Read the summary and compare [OpenAI usage](https://platform.openai.com/usage) with the Telnyx call record. Save a transcript only if you want a local copy.

![The console shows the two speaker tracks, current call status and transcript](images/console.png)

The allowlist controls who Switchboard can call or transfer to. An empty list blocks both. For future calls, use **Allow this number** in the composer or edit **Settings → Limits → Allowed numbers** and choose **Save settings**. You only need to change the Telnyx portal if the carrier restricts the destination.

If the connection drops or status becomes uncertain, [check the original call before redialing](troubleshooting.md#call-status-is-unknown). When you are ready, explore [live instructions, keypad tones and handoff](call-controls.md).
