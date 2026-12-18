import { describe, expect, it } from "vitest";
import { defaultProfile, initial } from "./model";
import {
  splitObjective,
  suggestedBody,
  voicemailPreview,
  voicemailReport,
} from "./voicemail";
import { localRecap } from "./recap";

const identity = defaultProfile.identity;
describe("Public voicemail", () => {
  it("does not turn mailbox menus into tasks or claim a message was delivered", () => {
    const row = { live: true, destination: "+14155550142" };
    const lines = [
      {
        role: "Remote" as const,
        ms: 0,
        text: "At the tone, please record your message.",
      },
      { role: "Assistant" as const, ms: 1400, text: "Mm-hmm." },
      {
        role: "Remote" as const,
        ms: 2400,
        text: "To review, re-record or add to your message, press one.",
      },
      {
        role: "Remote" as const,
        ms: 9100,
        text: "Your message has been sent.",
      },
    ];
    expect(localRecap(row, lines).highlights).toEqual([]);
    expect(voicemailReport(row, lines)?.warning).toBe(true);
    expect(
      voicemailReport({ ...row, voicemailStatus: "notSent" }, [])?.title,
    ).toBe("Voicemail not sent");
    expect(
      voicemailReport({ ...row, voicemailStatus: "incomplete" }, [])?.warning,
    ).toBe(true);
    expect(
      voicemailReport({ ...row, voicemailStatus: "attempted" }, [])?.detail,
    ).toContain("unconfirmed");
    expect(
      voicemailReport({ ...row, voicemailStatus: "disabled" }, [])?.warning,
    ).toBe(false);
    expect(voicemailReport(row, [])).toBeUndefined();
  });
  it("separates exactly two paragraphs and keeps wrapped lines together", () => {
    expect(
      splitObjective(
        "Call about service.\r\n \r\nPlease call back.\r\nThank you.",
      ),
    ).toEqual({
      objective: "Call about service.",
      message: "Please call back.\r\nThank you.",
    });
    for (const input of [
      "one\nline",
      "one\n\n",
      "one\n\ntwo\n\nprivate",
      "\n\nbody",
    ]) {
      expect(splitObjective(input)).toBeNull();
    }
  });

  it("prioritizes explicit cancellations over a mention of not rescheduling", () => {
    expect(
      suggestedBody({
        objective: "Cancel all remaining appointments. No need to reschedule.",
        topic: "",
      }),
    ).toBe("I’m calling about an appointment cancellation.");
  });
  it("picks a general phrase locally and never quotes arbitrary objective details", () => {
    const draft = initial(true);
    draft.objective =
      "Reschedule my dentist appointment, account 19377, birth date August 1.";
    expect(voicemailPreview(draft, identity)).toBe(
      "Hi, I’m Avery, an AI assistant. I’m calling about rescheduling an appointment. Thank you.",
    );
    draft.objective = "A surchargeable item with case 6789";
    expect(suggestedBody(draft)).toBe("I’m following up on a request.");
    draft.topic = " a service appointment?! ";
    expect(voicemailPreview(draft, identity)).toBe(
      "Hi, I’m Avery, an AI assistant. I’m calling about a service appointment. Thank you.",
    );
  });

  it("previews the introduction, optional recording notice and opt-in callback exactly", () => {
    const draft = initial(true);
    draft.record = true;
    draft.voicemail = {
      mode: "custom",
      message: " Please confirm\n the time ",
      callback: "+14155550188",
    };
    const neutral = {
      ...identity,
      neutral: true,
      owner: "Alex Reed",
      pronunciation: "Reed rhymes with seed",
    };
    expect(voicemailPreview(draft, neutral)).toBe(
      "Hi, this is Avery, Alex Reed’s assistant. This call is being recorded. Please confirm the time. Please call back at +1 (415) 555-0188. Thank you.",
    );
    draft.omitRecordingNotice = true;
    draft.voicemail.callback = "";
    draft.voicemail.message = "Could you confirm the time?";
    expect(voicemailPreview(draft, neutral)).toBe(
      "Hi, this is Avery, Alex Reed’s assistant. Could you confirm the time?",
    );
    draft.voicemail.mode = "none";
    expect(voicemailPreview(draft, neutral)).toBeNull();
    expect(initial(true).voicemail).toEqual({
      mode: "suggested",
      callback: "",
      message: "",
    });
  });

  it("keeps screening prompts and context out of follow-up tasks", () => {
    const row = { live: true, destination: "+14155550142" };
    expect(
      localRecap({ ...row, pickup: "waiting" }, [
        {
          role: "Remote",
          text: "Please record your name and reason for calling.",
          ms: 0,
        },
      ]).highlights,
    ).toEqual([]);
    expect(
      localRecap({ ...row, pickup: "leavingMessage" }, [
        {
          role: "Remote",
          text: "Please leave a message after the beep.",
          ms: 0,
        },
      ]).highlights,
    ).toEqual([]);
    expect(
      JSON.stringify(
        localRecap(row, [
          { role: "Context", ms: 0, text: "Send an email to Alex." },
        ]),
      ),
    ).not.toContain("Alex");
  });
});
