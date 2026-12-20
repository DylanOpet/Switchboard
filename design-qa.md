# Switchboard 0.6.7 interface review

## Desktop polish

The latest pass keeps the console layout and gives priority to the next action, the two audio tracks and the source of each summary item. Orange marks primary actions and the assistant. Mint identifies the remote speaker. The system font is preferred on Apple platforms and Inter Variable is bundled for Windows. Both voices use a shared time scale.

- The composer fits at the minimum Windows size of 920 × 650. Disabled End call and Send controls stay neutral until they are available.
- The four summary examples fit both panes at 1,250 × 850. The selected time and quote move together, including when two highlights come from one message. At compact sizes, following a timestamp moves keyboard focus into the transcript.
- Search distinguishes the active result from other matches. Escape restores the previous selection. A long reply scrolls to the excerpt itself.
- History uses labeled columns across the window. Selecting a row opens its summary and closing the dialog restores keyboard focus. Browser preview saves expire on reload. The desktop still asks for approval before saving locally.
- The updated Windows test build opened a simulated appointment. Selecting the follow-up at 00:28, advancing to the second search result, clearing the search and returning to 00:16 all worked in the packaged app.

Use `npm run test:browser` and `npm run test:setup` to run the Chromium regressions with fictional data. Additional WebKit checks ran on Windows. A native macOS run and a live carrier call were outside this design test.

The comparison notes below describe the preceding summary design. They preserve the reference measurements from before the full-app polish.

## Original call summary review

**Findings**

No unresolved P0, P1 or P2 findings. The result, next steps, conversation and save controls are visible together at the desktop reference size. The appointment is explicitly marked as an offer. The billing example has a copyable reference, technical support has two numbered actions, and the general inquiry shows a policy and directions.

**Evidence**

All file paths below are relative to the local checkout. Generated design references and test captures are in the ignored `.qa/recaps/` directory. The captures contain fictional data. Run `node tests/summary.mjs --inspect` to refresh the implementation views.

| State | Approved source | Implementation | Full view, source on left |
| --- | --- | --- | --- |
| Offered time, 00:16 selected | `appointment-reference.png` | `appointment.png` | `appointment-pair.png` |
| Credit applied, 00:18 selected | `billing-reference.png` | `billing.png` | `billing-pair.png` |
| Second task, 00:34 selected | `support-reference.png` | `support.png` | `support-pair.png` |
| Patio policy, 00:09 selected | `inquiry-reference.png` | `inquiry.png` | `inquiry-pair.png` |

The source images are 1,550 × 1,015 pixels, with the inquiry image one pixel shorter. They contain the dialog only and have no recorded CSS viewport or device scale. At the comparison density of 1.5 pixels per CSS pixel their equivalent size is about 1,033 × 677 CSS pixels. The implementation ran in Chromium at 1,250 × 850 CSS pixels and 1.5× density. The captured dialog was 1,563 × 1,026 pixels, about 1,042 × 684 CSS pixels. Each side was normalized to 804 × 526 pixels for inspection. The divider falls at about 36% of the dialog width on both sides. The focused comparison `steps-detail.png` crops the same 400 × 565 area of each support view after scaling both to 1,112 × 730. Both steps, the result, the three statistics and the disclosure fit.

**Comparison history**

1. P2, support summary. The first pass pushed the lower disclosure below the fold. Tightened the numbered task spacing, shortened the ticket tile and moved live setup inside session details for completed examples. The support comparison and the layout check show no overflow in either pane at the reference size.
2. P2, header and transcript. A focus rectangle appeared on the simulation menu at launch. Text sizing left an isolated word in the appointment response. The dialog now starts at its heading, preserves keyboard focus indicators, and uses wider letter spacing and adjusted message padding. The appointment pair shows the new wrapping, tails and selection border.
3. P2, long transcript. On first open, the result could refer to an off-screen line. Selection now scrolls after the dialog has dimensions. The mock 80-message test checks that the quote is inside the visible pane on open, after a timestamp jump and after a search. In `ai.png`, the selected case appears at 01:49 alongside both tasks.
4. P2, reduced motion and handoff. An opacity transition temporarily reduced timestamp contrast and a transfer status appeared twice. The result now uses a short movement with reduced-motion support. The outcome appears in one place. The accessibility checks and all three handoff rehearsals pass.

**Implementation checklist**

- Verified transcript search, previous and next results, clearing the query, linked quotes, copy, saved history, deletion, missing transcripts, pending and failed summaries, uncertain-call safeguards and local fallback.
- Inspected compact views at 920 × 650 and 390 × 844. The narrow layout provides separate Highlights and Transcript views and preserves the action bar. The in-app browser opened the appointment and navigated to its quote without console errors.
- Opened the packaged Windows debug app at the default 1,280 × 850 client size. Selected the callback quote at 00:28, then switched to the billing example and verified the credit, code and linked quote.

**Open questions and test limits**

No design decision is outstanding. The live recap was tested with synthetic responses. Real model output, carrier behavior and macOS rendering need separate verification.

**Follow-up polish**

P3. Lucide receipt and ticket glyphs differ slightly from the reference drawings. The additional menu chevron makes example switching discoverable. Actual call dates and times come from the call record.

final result: passed
