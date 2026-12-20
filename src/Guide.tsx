import { StatusIcon } from "@/components/motion/status-icon";
import { SetupFilm } from "./SetupFilm";
import { Card, CardContent } from "@/components/motion/card";
import { ExpandingArrowButton } from "@/components/motion/expanding-arrow-button";
import { Button, Field, Problem, showSaveSuccess } from "./Controls";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  PanelsTopLeft,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  phone,
  native,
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
  isTelnyxStep,
  steps,
  setupTab,
  setupTabs,
  testDraft,
  type Step,
  type Prefs,
  type Connection,
} from "./setup";
import {
  Credentials,
  GuideLink,
  Limits,
  Personal,
  RecordDefaults,
} from "./SetupFields";
import { PortalTour } from "./PortalTour";
import { VoicePrint } from "./VoicePrint";
import { TelnyxSetup } from "./TelnyxSetup";
import { AssistantSetup } from "./AssistantSetup";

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
  openai: ["Connect OpenAI", "Live calls use your project’s API balance."],
  limits: ["Set your limits", "Choose a time and budget for each call."],
  privacy: ["Your privacy", "Choose what to share and what to save."],
  review: [
    "Try a call to yourself",
    "Use a phone you can answer. You’ll review the call before dialing.",
  ],
};

function OpenAIInstructions() {
  const [tour, show] = useState(false);
  return (
    <div className="instructions">
      <SetupFilm name="openai" suspended={tour} />
      <div className="portal-actions">
        <GuideLink page="openaiKeys">Open API keys</GuideLink>
        <Button className="text-action" onClick={() => show(true)}>
          <PanelsTopLeft /> See examples
        </Button>
      </div>
      {tour && (
        <PortalTour source="openai" start={0} close={() => show(false)} />
      )}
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
  const tab = setupTab(stage);
  const tabIndex = setupTabs.indexOf(tab);
  const personal =
    stage === "assistant" || stage === "owner" || stage === "greeting";
  const carrier = isTelnyxStep(stage);
  const blocked = saving || !!connection.pending;
  const [exitSave, setExitSave] = useState<"idle" | "loading" | "success">(
    "idle",
  );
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
      step: "sip" as const,
      ready:
        hasCredentials(connection.slots, "sip") &&
        checks.sip?.status === "verified",
      detail: "Check SIP",
    },
    {
      label: "Caller ID and routing",
      step: "callerId" as const,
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
      if (personal && !identity.assistant.trim())
        throw Error("Enter an assistant name.");
      if (
        personal &&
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
        (carrier || stage === "limits") &&
        JSON.stringify(local) !== JSON.stringify(config)
      ) {
        if (stage === "callerId" && local.caller.trim() && !line)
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
      if (action === "close" && !welcome) {
        setExitSave("success");
        await showSaveSuccess();
      }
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
      setExitSave("idle");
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
  const title = welcome || personal || carrier ? null : intro[stage];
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
          pending={welcome ? undefined : exitSave === "loading"}
          pendingText="Saving…"
          saved={welcome ? undefined : exitSave === "success"}
          savedText="Setup saved"
          statefulIcon={<ArrowUpRight />}
          onClick={() => {
            if (!welcome) setExitSave("loading");
            void move(welcome ? "assistant" : stage, "close");
          }}
        >
          {welcome ? "Open console" : "Save and exit"}
          {welcome && <ArrowUpRight />}
        </Button>
      </div>
      {!welcome && (
        <div className="step-nav" role="navigation" aria-label="Setup progress">
          {setupTabs.slice(1).map((id, n) => (
            <Button
              type="button"
              aria-current={tab === id ? "step" : undefined}
              disabled={blocked}
              key={id}
              onClick={() => move(id)}
            >
              <span>{n + 1}</span>
              {labels[n + 1]}
              {tab === id && (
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
        aria-label={labels[tabIndex]}
      >
        <AnimatePresence mode="wait" initial={false}>
          {welcome ? (
            <motion.div
              key="welcome"
              className="arrival"
              exit={{ opacity: 0, y: reduced ? 0 : -8 }}
              transition={{ duration: reduced ? 0 : 0.17 }}
            >
              <div className="hero-figure">
                <VoicePrint />
              </div>
              <motion.div
                className="hello"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...transition, delay: reduced ? 0 : 0.06 }}
              >
                <h1>Calls with {profile.identity.assistant}</h1>
                <p>
                  Give your AI assistant a goal and approve the call. Follow the
                  transcript live and guide your assistant as you go.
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
              className={
                personal
                  ? "guide-stage assistant-stage"
                  : carrier
                    ? "guide-stage carrier-stage"
                    : "guide-stage setup-" + stage
              }
              key={stage}
              initial={{ opacity: 0, x: reduced ? 0 : reverse ? -14 : 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={transition}
            >
              {personal ? (
                <AssistantSetup
                  stage={stage}
                  identity={identity}
                  change={edit}
                  voice={choices.voice}
                  selectVoice={(voice) => update({ voice })}
                  move={move}
                  blocked={blocked}
                />
              ) : carrier ? (
                <TelnyxSetup
                  stage={stage}
                  config={local}
                  change={patch}
                  connection={connection}
                  move={move}
                  blocked={blocked}
                />
              ) : (
                <>
                  <div className="stage-intro">
                    <span className="step-no">
                      Step {tabIndex} of {setupTabs.length - 1}
                    </span>
                    <h1>{title?.[0]}</h1>
                    <p>{title?.[1]}</p>
                    {stage === "openai" && <OpenAIInstructions />}
                    {stage === "limits" && (
                      <SetupFilm name="limits" config={local} />
                    )}
                    {stage === "review" && <SetupFilm name="review" />}
                    {stage === "privacy" && (
                      <div className="privacy-note">
                        <p>OpenAI processes audio. Telnyx connects the call.</p>
                        <p>
                          Live text works without recording. Transcripts and
                          recaps stay in memory until you save them.
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="guide-form">
                    {stage === "openai" && (
                      <>
                        <div className="form-title">
                          <h2>OpenAI API key</h2>
                          <span>GPT-Live 1.1</span>
                        </div>
                        <Credentials service="openai" connection={connection} />
                        <p className="muted">
                          Your key is stored locally and sent only to OpenAI.
                        </p>
                      </>
                    )}
                    {stage === "limits" && (
                      <>
                        <h2>Call limits</h2>
                        <Limits config={local} change={patch} />
                        <Card size="compact" className="approval-note">
                          <CardContent className="form-note">
                            <ShieldCheck />
                            <p>
                              Only approved numbers can receive calls or
                              transfers. Manage them in Settings.
                            </p>
                          </CardContent>
                        </Card>
                      </>
                    )}
                    {stage === "privacy" && (
                      <>
                        <h2>Call preferences</h2>
                        <RecordDefaults prefs={choices} change={update} />
                        <Personal profile={profile} edit={editProfile} />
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
                            Only Dial starts a paid call.
                          </p>
                        )}
                        <div className="test-readout">
                          <span>{line ? phone(line) : "No caller ID"}</span>
                          <span>{time(local.seconds * 1000)} max</span>
                          <span>{money(local.budget)} est. limit</span>
                        </div>
                        <p className="muted">
                          Recording and automatic transfer are off for this
                          test.
                        </p>
                      </>
                    )}
                  </div>
                </>
              )}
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
                {carrier && stage !== "callerId"
                  ? "Next step"
                  : (stage === "openai" &&
                        checks.openai?.status !== "verified") ||
                      (stage === "callerId" &&
                        (!line ||
                          !local.verified ||
                          checks.sip?.status !== "verified"))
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
