# Troubleshooting

[Setup guide](getting-started.md) · [Call controls](call-controls.md) · [Privacy](privacy.md)

## Call status is unknown

**Do not redial.** A timeout can happen after a real phone has started ringing. Switchboard sends the call creation request once and blocks new live calls while an unresolved call remains.

1. If **End call** is available, use it. Check the receiving phone and the [Telnyx portal](https://portal.telnyx.com/) for an active call. If necessary, contact the carrier to terminate it.
2. Open **History** and select the uncertain entry. If it has a session ID, choose **Request hang-up** and confirm. This targets the existing session.
3. If the app cannot request a hang-up, verify independently that the original call and any transferred leg have ended. Then use **I verified the call ended → Confirm resolution**. This records your confirmation locally. It sends no hang-up request.
4. Check both providers’ usage records before trying again. Never clear the database to bypass the block.

## I’m setting up the app

Open **Settings → Connections** to manage credentials. In **Settings → Diagnostics**, select **Check now** for either service without calling. Saving a credential and verifying that the provider accepts it are two separate steps.

| What you see | What to do |
| --- | --- |
| Import is disabled | Open the installed desktop app. The browser preview is for sample data only. |
| Empty credential field | Copy one value. Paste it into the matching desktop field and select **Import**, or select **Import** directly. Both paths require clipboard access. |
| Ready to import | Press Enter in the field or select **Import** to save. Use Escape to discard the paste. |
| Paste expired | Copy and paste again. Pending values expire after 90 seconds or when you leave the form. |
| Clipboard unavailable | Close other clipboard tools, check system permissions and copy a single plain-text value again. |
| Vault locked or unavailable | Unlock your OS account or Keychain and allow the trusted app to use it. Reopen Settings. Avoid overwriting stored values while access is blocked. |
| Replace value | Replace the affected item. Copy a single line without labels, quotes or extra spaces. An OpenAI key belongs only in the OpenAI field. |
| Stored, but clipboard could not be cleared | Clear the clipboard and any history manually. Check the stored status before importing again. |
| Connection result disappears | After replacing a credential, rerun the relevant check. An earlier result no longer applies. |
| New profile or empty history after building from source | Development builds have separate local data and credential storage. Reopen your installed release to see its records. |

### OpenAI check failed

- **401** — Confirm the key is active in your intended [API project](https://platform.openai.com/api-keys). Replace a revoked or expired key.
- **403 or 404 during model lookup** — Check organization and project membership, model permissions and whether this key can read the GPT-Live 1.1 model. See [project management](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).
- **429** — Review [billing](https://platform.openai.com/settings/organization/billing/overview), available credits and rate limits. Wait for a temporary limit to clear before running the check again.
- **Timeout or offline** — Check network and proxy access to `api.openai.com` over HTTPS. Live monitoring also uses a secure WebSocket to OpenAI.

A successful model lookup says nothing about your Telnyx balance, SIP route or ability to use every Live session control.

## The SIP check is inconclusive or failed

1. Open [Voice → SIP Trunking](https://portal.telnyx.com/#/voice/connections). Select your **Credentials** connection. Check **Authentication & Routing** for its username and password. These are different from your portal login and API keys.
2. Ensure this computer can reach `sip.telnyx.com` on TCP port `5061` with a valid TLS certificate. Check the system clock. Keep certificate validation enabled. See [Telnyx TLS and SRTP](https://support.telnyx.com/en/articles/4404575-tls-and-srtp).
3. Rerun the SIP check after fixing credentials or network access. **Failed** can mean Telnyx denied authentication or the registration query. **Inconclusive** means the app could not confirm a challenged Digest exchange. Contact Telnyx about connection policy if this persists.

The check only queries SIP bindings. It does not register your desktop as an inbound phone. The [outbound call](https://developers.openai.com/api/docs/guides/voice-sip#place-an-outbound-call) will originate through OpenAI’s infrastructure, so confirm that the trunk permits that route.

## Checks passed but the phone did not ring

First establish that no call is active. Then inspect the failed call and carrier record.

| Symptom | Check |
| --- | --- |
| Caller number requires verification | Confirm that the line is active, belongs to you and meets [Telnyx caller ID requirements](https://support.telnyx.com/en/articles/3546251-caller-id-number-policy). Make the override and the app’s caller number agree. Confirm the line again if you edited it. |
| Destination blocked by Switchboard | Enter a full international number and explicitly add it to your local allowlist. Use a phone different from the outgoing line. |
| Destination blocked by the carrier | Check [account verification](https://support.telnyx.com/en/articles/1130595-account-verification), funding, regional permissions, any destination checks and the [outbound profile](https://support.telnyx.com/en/articles/4320411-more-about-outbound-voice-profiles) attached to this exact connection. |
| Session rejected with HTTP 400 or 422 | Check both numbers, trunk credentials, selected voice and the [Live session format](https://developers.openai.com/api/reference/resources/live/methods/create). |
| Telnyx SIP 403 | Check authentication, caller ID, account and profile channel limits, rate limits and daily spend. Use the [carrier response code](https://support.telnyx.com/en/articles/4409457-telnyx-sip-response-codes) for detail. |
| Connected without a ringing indicator | Some routes answer before a ringing event is visible. Verify the receiving phone and both sides of the conversation. |
| Connected but silent, or only one side hears audio | End the test. Confirm TLS signaling, SDES-SRTP support and compatible codecs on the trunk. Check [Telnyx call completion guidance](https://support.telnyx.com/en/articles/5025298-troubleshooting-call-completion). |

Only authorize another test after the prior call has ended and you have addressed the problem.

### Decode a Telnyx rejection

Check the carrier’s call record for the additional code. Several different problems can produce the same SIP 403. These are common entries from [Telnyx’s response reference](https://support.telnyx.com/en/articles/4409457-telnyx-sip-response-codes).

| Code | Next check |
| --- | --- |
| D13 | Check the destination country on the attached outbound profile. |
| D22 | Look for another active or transferred call before changing the channel limit. |
| D24 | Compare the destination rate with the maximum rate allowed by the profile. |
| D35 or D51 | Confirm the outgoing number, any caller ID override and authorization to present that number. |
| D38 | Assign the outbound voice profile to this SIP connection. |
| D60 | Check the receiving phone’s eligibility. [Trial accounts](https://developers.telnyx.com/docs/account-setup/levels-and-capabilities/trial#voice) can dial only their verified phone. Adding a number in Switchboard cannot change carrier permission. |

If Telnyx requests proof of phone ownership, follow its [Verified Numbers instructions](https://support.telnyx.com/en/articles/6790265-verified-numbers-faq). Enter verification codes in the provider’s portal only.

## During or after a call

**Review expired.** Close the review and review the call again. A review is single-use and expires after two minutes. Changing settings, credentials or the profile also invalidates it.

**The phone rang after Switchboard showed Connected.** A call screener can answer the network leg first. Look for a name-and-reason prompt in the transcript. A quiet line after that prompt triggers the [screening timer](call-controls.md#when-a-screener-answers). Choose **Keep waiting** if you expect a delay. If someone is talking and the app still shows a screener, choose **Person answered**.

**No voicemail was left.** Check the [reviewed voicemail action](call-controls.md#preview-a-voicemail) and the summary. In iPhone Call Screening, the request for a name and reason gets a short introduction. The later invitation to leave an additional message should change the status to **Waiting for tone**. A missing transcription or unrecognized beep can prevent a message. On a quiet mailbox without a tone, the app hangs up after 20 seconds. **Leaving message** means Switchboard observed assistant speech. Check the receiving phone to confirm delivery before considering another call.

**The call ended early.** Look at the reason in History and check **Settings → Limits**. The timer includes dialing and ringing. The estimated spend limit is independent of time, and the app also stops unanswered ringing after three minutes. Include the carrier rate when choosing a realistic budget. Check the profile’s daily limit separately.

**The final estimate changed.** While the call is running, Switchboard uses the greater of elapsed time and reported usage for both rates. When available, the final estimate uses OpenAI’s reported voice seconds plus the carrier rate for the connected time. For example, 30 active and connected minutes at $0.05 for voice plus a hypothetical $0.01 carrier rate would cost about $1.80. A $1.50 estimated budget would stop the call around 25 minutes at that combined rate. Check both providers’ billing records for actual charges.

**Transfer unavailable or unconfirmed.** Follow the [handoff checklist](call-controls.md#hand-a-call-to-yourself). A carrier can accept a transfer request without a human answering. Check both phones before taking another action. If the recipient is still on the line, offer a callback.

**Transcript missing.** Unsaved transcripts disappear when you discard the current call or quit. Enabling recording saves separate audio tracks. It does not approve transcript storage.

**Where do I replay a call?** Open **History**, choose the call and press **Play recording** at the bottom of the summary. Choose **Assistant** or **Remote** to isolate a speaker. A saved transcript alone contains text. Recording must have been enabled for the call.

**An older call said “Voicemail not sent.”** Earlier versions could show that warning when the assistant spoke without a separate send instruction. Reopen the summary to check the original recording and saved transcript. **Voicemail attempted** means there is evidence of speech. If the opening overlaps the beep, the mailbox may have missed the first words. A review menu alone cannot confirm delivery.

**Recording incomplete or unavailable.** Check [local storage](privacy.md#what-stays-on-the-computer), permissions and free space. A transfer, manual stop or interrupted session can end recording. A recording request in History does not guarantee two complete tracks. If only one is readable, you can still play that side.

## Replace a credential

For routine rotation, wait until no call is active. Disable clipboard history and sync before copying any value.

- **OpenAI** — Create a replacement in the same [project](https://platform.openai.com/api-keys). In **Settings → Connections**, choose **Replace** beside **Project key**, rerun the OpenAI check, then revoke the old key. Follow [OpenAI key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
- **Telnyx** — Change the credentials on the [SIP connection](https://support.telnyx.com/en/articles/4245868-sip-connection-types), update each changed field in Switchboard, then run the SIP check. Changing either SIP value clears the old connection’s confirmation even if you cancel out of Settings. Confirm the caller ID, outbound routing and secure media for the new connection, then save. Plan for any other clients using those credentials.

If a credential may have leaked, **revoke or reset it at the provider immediately** and review activity and billing. Removing a local copy cannot revoke a provider credential. Never include a secret, full phone number, session ID, transcript, recording or unredacted screenshot in an issue. Follow the [security policy](../SECURITY.md).
