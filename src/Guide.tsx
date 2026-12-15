import { StatusIcon } from "@/components/motion/status-icon";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { ExpandingArrowButton } from "@/components/motion/expanding-arrow-button";
import { Button, Field, Problem } from "./Controls";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  PanelsTopLeft,
  LockKeyhole,
  PhoneOutgoing,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  phone,
  native,
  introduction,
  money,
  time,
  type Config,
  type ProfileSummary,
  type Draft,
} from "./model";
import {
  allowedConfig,
  hasCredentials,
  useCarrierConfig,
  international,
  steps,
  testDraft,
  type Step,
  type Prefs,
  type Connection,
} from "./setup";
import {
  Caller,
  Credentials,
  GuideLink,
  IdentityFields,
  Limits,
  Personal,
  RecordDefaults,
} from "./SetupFields";
import { PortalTour } from "./PortalTour";
import { VoicePrint } from "./VoicePrint";

import { Wordmark } from "./Common";

const labels = [
  "Welcome",
  "Assistant",
  "OpenAI",
  "Telnyx",
  "Limits",
  "Privacy",
  "Test call",
];
const intro = {
  assistant: [
    "Meet your assistant",
    "Choose a name and voice. Your public greeting also goes to call screeners and voicemail.",
  ],
  openai: [
    "Connect OpenAI",
    "Your own OpenAI project gives your assistant a voice. Live calls use your project’s API balance.",
  ],
  telnyx: [
    "Connect Telnyx",
    "Use a funded Telnyx account and a voice number for outgoing calls.",
  ],
  limits: [
    "Set your limits",
    "Choose how long a call can run and how much you want to spend. Whichever limit comes first ends the call.",
  ],
  privacy: [
    "Keep control of your data",
    "Decide what stays on your device and what your assistant can share. Start with as little as you like.",
  ],
  review: [
    "Try a call to yourself",
    "Use a phone you can answer. You’ll see the instructions, destination and estimated cost before authorizing a single call.",
  ],
};
const guideContent = {
  openai: [
    [
      "Choose a project",
      <>
        In the OpenAI Platform, select the organization and project you want to
        bill. Confirm API billing is active and the project can access GPT-Live
        1.1. A ChatGPT subscription is separate.{" "}
        <GuideLink page="openaiBilling">Check API billing</GuideLink>
      </>,
    ],
    [
      "Create a project key",
      <>
        In API keys, choose <b>Create new secret key</b>. Name it Switchboard.
        The project must allow model access and Live sessions. Store a secure
        backup before closing the key dialog.
      </>,
    ],
    [
      "Import and check",
      <>
        Copy the key, then select <b>Import</b> here. Check access to confirm
        model visibility. A successful check does not verify billing or a phone
        connection.
      </>,
    ],
  ],
  telnyx: [
    [
      "Prepare your number",
      <>
        In Mission Control, complete verification and add funds if needed. In{" "}
        <b>Numbers → My Numbers</b>, find a voice-enabled number you control. On
        a trial, verify your receiving mobile separately.
      </>,
    ],
    [
      "Create a SIP connection",
      <>
        In <b>Voice → SIP Trunking</b>, add a connection named Switchboard with
        Credentials authentication. Copy and import the SIP username and
        password separately. These are distinct from your portal login.
      </>,
    ],
    [
      "Secure the line",
      <>
        Use TLS on port 5061, SDES-SRTP media and Opus where offered. Some
        portal options affect inbound calls only. Confirm outbound secure media
        with your carrier. Leave carrier recording off.{" "}
        <GuideLink page="telnyxDocs">SIP trunk guide</GuideLink>
      </>,
    ],
    [
      "Enable outbound calling",
      <>
        Create an <b>Outbound Voice Profile</b> and attach the connection. Allow
        only your destinations, such as the US. Start with one channel and a $5
        daily cap where supported.{" "}
        <GuideLink page="profiles">Voice profiles</GuideLink>
      </>,
    ],
    [
      "Set the caller ID",
      <>
        Assign your number to the connection and use that same number as the
        outbound caller ID. Confirm any destination restrictions. The SIP check
        validates authentication only. Routing and audio need a supervised test.
      </>,
    ],
  ],
} satisfies Record<string, [string, ReactNode][]>;
export function Instructions({ name }: { name: keyof typeof guideContent }) {
  const [expanded, select] = useState(0);
  const [tour, show] = useState(false);
  return (
    <div className="instructions">
      <div className="portal-actions">
        <GuideLink page={name === "openai" ? "openaiKeys" : "telnyx"}>
          {name === "openai" ? "Open API keys" : "Open Mission Control"}
        </GuideLink>
        <Button className="text-action" onClick={() => show(true)}>
          <PanelsTopLeft />
          See examples
        </Button>
      </div>
      {tour && (
        <PortalTour
          source={name}
          start={Math.max(expanded, 0)}
          close={() => show(false)}
        />
      )}
      <BouncyAccordion
        className="guide-accordion"
        value={expanded < 0 ? null : String(expanded)}
        onValueChange={(id) => select(id === null ? -1 : Number(id))}
        items={guideContent[name].map(([title, description], index) => ({
          id: String(index),
          title,
          description,
          icon: index + 1,
        }))}
        classNames={{
          item: "guide-item",
          trigger: "guide-trigger",
          icon: "guide-index",
          title: "guide-title",
          content: "guide-panel",
          description: "guide-explanation",
        }}
      />
    </div>
  );
}
type Props = {
  prefs: Prefs;
  start: Step;
  config: Config;
  profile: ProfileSummary;
  connection: Connection;
  setConfig: (c: Config) => void;
  updateProfile: (p: ProfileSummary) => void;
  editProfile: () => void;
  persist: (p: Prefs) => Promise<Prefs>;
  leave: (p: Prefs, test?: Draft) => Promise<void>;
  demo: (p: Prefs) => Promise<void>;
};
export function Guide({
  prefs,
  start,
  config,
  profile,
  connection,
  updateProfile,
  editProfile,
  setConfig,
  persist,
  leave,
  demo,
}: Props) {
  const [stage, setStage] = useState<Step>(start);
  const [identity, edit] = useState(profile.identity);
  const [choices, write] = useState(prefs);
  const [local, set] = useCarrierConfig(config, connection);
  const [test, number] = useState("");
  const [error, fail] = useState("");
  const [saving, wait] = useState(false);
  const inFlight = useRef(false);
  const scroll = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [reverse, backwards] = useState(false);
  const i = steps.indexOf(stage);
  const blocked = saving || !!connection.pending;
  const patch = (v: Partial<Config>) => {
    fail("");
    set((c) => ({ ...c, ...v }));
  };
  const update = (v: Partial<Prefs>) => write((p) => ({ ...p, ...v }));
  useEffect(() => {
    edit(profile.identity);
  }, [profile]);
  useEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = 0;
      scroll.current.focus({ preventScroll: true });
    }
  }, [stage]);
  const line = international(local.caller);
  const target = international(test);
  const checks = connection.checks;
  const readiness = [
    {
      label: "OpenAI project",
      step: "openai" as const,
      ready:
        hasCredentials(connection.slots, "openai") &&
        checks.openai?.status === "verified",
      detail: "Check access",
    },
    {
      label: "Telnyx credentials",
      step: "telnyx" as const,
      ready:
        hasCredentials(connection.slots, "sip") &&
        checks.sip?.status === "verified",
      detail: "Check SIP",
    },
    {
      label: "Caller ID and routing",
      step: "telnyx" as const,
      ready: !!line && local.verified,
      detail: "Confirm settings",
    },
  ];
  const missing = readiness.find((s) => !s.ready);
  const available = !!target && target !== line && !missing && native;
  async function move(
    next: Step,
    action: "walk" | "close" | "test" | "demo" = "walk",
  ) {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    wait(true);
    fail("");
    try {
      if (
        stage === "assistant" &&
        JSON.stringify(identity) !== JSON.stringify(profile.identity)
      ) {
        const saved = await api<ProfileSummary>("save_profile", {
          revision: profile.revision,
          identity,
          details: null,
        });
        updateProfile(saved);
      }
      if (
        (stage === "telnyx" || stage === "limits") &&
        JSON.stringify(local) !== JSON.stringify(config)
      ) {
        if (stage === "telnyx" && local.caller.trim() && !line)
          throw Error(
            "Enter a caller ID with its country code, such as +1 415 555 0100.",
          );
        if (
          ![local.budget, local.seconds, local.carrierRate].every(
            Number.isFinite,
          ) ||
          !Number.isInteger(local.seconds) ||
          local.seconds < 10 ||
          local.seconds > 7200 ||
          local.budget < 0.01 ||
          local.budget > 100 ||
          local.carrierRate < 0 ||
          local.carrierRate > 20
        )
          throw Error(
            "Choose 10–7200 whole seconds, $0.01–100 for the budget and a $0–20 carrier rate.",
          );
        const saved = await api<Config>("configure", { config: local });
        setConfig(saved);
        set(saved);
      }
      if (action === "test") {
        if (!available)
          throw Error(
            "Complete the checks and enter your receiving phone first.",
          );
        const saved = await api<Config>("configure", {
          config: allowedConfig(local, target),
        });
        setConfig(saved);
        set(saved);
      }
      const updated = await persist({
        ...choices,
        step: next,
        finished: action !== "walk",
      });
      write(updated);
      if (action === "demo") await demo(updated);
      else if (action !== "walk")
        await leave(
          updated,
          action === "test" ? testDraft(updated, target) : undefined,
        );
      else {
        backwards(steps.indexOf(next) < i);
        setStage(next);
      }
    } catch (e) {
      fail(String(e).replace(/^Error: /, ""));
    } finally {
      wait(false);
      inFlight.current = false;
    }
  }
  function discard() {
    if (blocked) return;
    fail("");
    edit(profile.identity);
    set(config);
    write(prefs);
  }
  const welcome = stage === "welcome";
  const reduced = !!reduce;
  const title = welcome ? null : intro[stage];
  const transition = {
    duration: reduced ? 0 : 0.22,
    ease: [0.22, 1, 0.36, 1] as const,
  };
  return (
    <div className={"guide " + (welcome ? "welcome" : "")}>
      <div className="guide-bar">
        <Wordmark />
        {!welcome && <span className="guide-loc">Setup</span>}
        <Button
          className="text-action"
          disabled={blocked}
          onClick={() => move(welcome ? "assistant" : stage, "close")}
        >
          {welcome ? "Open console" : "Save and exit"}
          <ArrowUpRight />
        </Button>
      </div>
      {!welcome && (
        <div className="step-nav" role="navigation" aria-label="Setup progress">
          {steps.slice(1).map((id, n) => (
            <Button
              type="button"
              aria-current={stage === id ? "step" : undefined}
              disabled={blocked}
              key={id}
              onClick={() => move(id)}
            >
              <span>{n + 1}</span>
              {labels[n + 1]}
              {stage === id && (
                <motion.i layoutId="guide-active" transition={transition} />
              )}
            </Button>
          ))}
        </div>
      )}
      <div
        className="stage-scroll"
        ref={scroll}
        tabIndex={-1}
        role="region"
        aria-label={labels[i]}
      >
        <AnimatePresence mode="wait" initial={false}>
          {welcome ? (
            <motion.div
              key="welcome"
              className="arrival"
              exit={{ opacity: 0, y: reduced ? 0 : -8 }}
              transition={{ duration: reduced ? 0 : 0.17 }}
            >
              <motion.div
                layoutId="audio-print"
                className="hero-figure"
                transition={transition}
              >
                <VoicePrint />
              </motion.div>
              <motion.div
                className="hello"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...transition, delay: reduced ? 0 : 0.06 }}
              >
                <h1>Calls with {profile.identity.assistant}</h1>
                <p>
                  Tell your AI assistant what you need, review the details, then
                  follow the call live.
                </p>
                <div className="hero-actions">
                  <ExpandingArrowButton
                    compact
                    className="simulate-start"
                    accentClassName="simulate-tile"
                    labelClassName="simulate-text"
                    disabled={blocked}
                    onClick={() => move("assistant", "demo")}
                  >
                    Try a free simulation
                  </ExpandingArrowButton>
                  <Button disabled={blocked} onClick={() => move("assistant")}>
                    Set up live calls
                    <ArrowRight />
                  </Button>
                </div>
                <div className="assurance">
                  No account needed for the offline simulation
                </div>
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              className="guide-stage"
              key={stage}
              initial={{ opacity: 0, x: reduced ? 0 : reverse ? -14 : 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={transition}
            >
              <div className="stage-intro">
                <span className="step-no">Step {i} of 6</span>
                <h1>{title?.[0]}</h1>
                <p>{title?.[1]}</p>
                {stage === "assistant" && (
                  <>
                    <motion.div
                      layoutId="audio-print"
                      className="voice-sample"
                      transition={transition}
                    >
                      <VoicePrint solo voice={choices.voice} />
                    </motion.div>
                    <p className="quote">“{introduction(identity)}”</p>
                  </>
                )}
                {(stage === "openai" || stage === "telnyx") && (
                  <Instructions name={stage} />
                )}
                {stage === "limits" && (
                  <div className="aside-hint">
                    <ShieldCheck />
                    <p>
                      A 30-minute limit is a ceiling. You pay for usage. Set a
                      daily spending cap with your carrier for extra protection.
                    </p>
                  </div>
                )}
                {stage === "privacy" && (
                  <div className="aside-hint">
                    <LockKeyhole />
                    <p>
                      OpenAI processes your live conversation and Telnyx carries
                      the call. Local audio recording is optional and requires
                      separate consent.
                    </p>
                  </div>
                )}
                {stage === "review" && (
                  <div className="aside-hint">
                    <PhoneOutgoing />
                    <p>
                      Your assistant will check the sound, repeat a word you say
                      and hang up. Recording and automatic transfer are off for
                      this test.
                    </p>
                  </div>
                )}
              </div>
              <div className="guide-form">
                {stage === "assistant" && (
                  <IdentityFields
                    identity={identity}
                    change={edit}
                    voice={choices.voice}
                    selectVoice={(voice) => update({ voice })}
                  />
                )}
                {stage === "openai" && (
                  <>
                    <div className="form-title">
                      <h2>OpenAI API key</h2>
                      <span>GPT-Live 1.1</span>
                    </div>
                    <Credentials service="openai" connection={connection} />
                    <div className="form-note">
                      <LockKeyhole />
                      <p>
                        Your key goes directly from your device to OpenAI.
                        Switchboard has no account server.
                      </p>
                    </div>
                  </>
                )}
                {stage === "telnyx" && (
                  <>
                    <div className="form-title">
                      <h2>SIP connection</h2>
                      <span>sip.telnyx.com · 5061</span>
                    </div>
                    <Credentials service="sip" connection={connection} />
                    <Caller config={local} change={patch} />
                  </>
                )}
                {stage === "limits" && (
                  <>
                    <h2>Call limits</h2>
                    <Limits config={local} change={patch} />
                    <div className="form-note">
                      <ShieldCheck />
                      <p>
                        Only approved numbers can receive a call or transfer.
                        Add your own phone in the last step, or manage the list
                        in Settings.
                      </p>
                    </div>
                  </>
                )}
                {stage === "privacy" && (
                  <>
                    <h2>Verification and handoff</h2>
                    <Personal profile={profile} edit={editProfile} />
                    <div className="form-divider" />
                    <h2>Audio and transcripts</h2>
                    <RecordDefaults prefs={choices} change={update} />
                  </>
                )}
                {stage === "review" && (
                  <>
                    <h2>Check your setup</h2>
                    <div className="readiness">
                      {readiness.map((s) => (
                        <Button
                          key={s.label}
                          onClick={() => move(s.step)}
                          disabled={blocked}
                        >
                          <span>{s.label}</span>
                          <span className={s.ready ? "safe" : "next-link"}>
                            {s.ready ? (
                              <>
                                <StatusIcon
                                  decorative
                                  size={16}
                                  status="success"
                                />
                                {s.step === "openai"
                                  ? "Model visible"
                                  : s.label.includes("Caller")
                                    ? "Confirmed by you"
                                    : "Authenticated"}
                              </>
                            ) : (
                              <>
                                {s.detail}
                                <ArrowRight />
                              </>
                            )}
                          </span>
                        </Button>
                      ))}
                    </div>
                    <label>
                      Phone to call
                      <Field
                        type="tel"
                        value={test}
                        maxLength={32}
                        autoComplete="off"
                        placeholder="+1 415 555 0142"
                        onChange={(value) => number(value)}
                      />
                    </label>
                    {test && (!target || target === line) ? (
                      <Problem className="warning">
                        {!target
                          ? "Include the country code, starting with +."
                          : "Use a different phone from your outbound caller ID."}
                      </Problem>
                    ) : (
                      <p className="muted">
                        {target && config.allowlist.includes(target)
                          ? "This number is already allowed."
                          : "Preparing the test adds this phone to your allowed numbers."}{" "}
                        Only the final Dial button starts a paid call.
                      </p>
                    )}
                    <div className="test-readout">
                      <span>{line ? phone(line) : "No caller ID"}</span>
                      <span>{time(local.seconds * 1000)} max</span>
                      <span>{money(local.budget)} est. limit</span>
                    </div>
                    {!native && (
                      <p className="warning">
                        Live setup requires the desktop app. This browser
                        preview cannot dial.
                      </p>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {error && (
        <Problem className="stage-problem">
          <span>{error}</span>
          <Button className="text-action" onClick={discard}>
            Discard unsaved edits
          </Button>
        </Problem>
      )}
      {!welcome && (
        <div className="guide-footer">
          <Button
            type="button"
            className="text-action"
            onClick={() => move(steps[i - 1])}
            disabled={blocked}
          >
            <ArrowLeft />
            Back
          </Button>
          <div className="footer-safe">
            <LockKeyhole />
            Setup never dials
          </div>
          <div className="step-buttons">
            {stage === "review" ? (
              <>
                <Button disabled={blocked} onClick={() => move(stage, "close")}>
                  Finish later
                </Button>
                {missing ? (
                  <Button
                    className="primary"
                    disabled={blocked}
                    onClick={() => move(missing.step)}
                  >
                    {missing.detail}
                    <ArrowRight />
                  </Button>
                ) : (
                  <Button
                    className="primary"
                    disabled={blocked || !available}
                    onClick={() => move(stage, "test")}
                  >
                    Prepare test call
                    <ArrowRight />
                  </Button>
                )}
              </>
            ) : (
              <Button
                className="primary"
                disabled={blocked}
                onClick={() => move(steps[i + 1])}
              >
                {(stage === "openai" && checks.openai?.status !== "verified") ||
                (stage === "telnyx" &&
                  (!local.verified || checks.sip?.status !== "verified"))
                  ? "Continue for now"
                  : "Continue"}
                <ArrowRight />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
