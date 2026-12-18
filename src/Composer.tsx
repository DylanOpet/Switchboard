import {
  Button,
  Field,
  Choice,
  VoiceChoice,
  Disclosure,
  Problem,
} from "./Controls";
import { useState } from "react";
import { PromptEditor } from "@/components/agents/prompt-input";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/motion/popover";
import {
  AudioLines,
  Info,
  Phone,
  ShieldCheck,
  PhoneOutgoing,
  RotateCcw,
  Play,
  ClipboardCheck,
} from "lucide-react";
import { example, scenarios } from "./recap";
import { Destination, type SaveDestination } from "./Destination";
import { international } from "./setup";
import { Check, Dialog, Pairs } from "./Common";
import { MessagePreview, VoicemailEditor } from "./VoicemailEditor";
import { splitObjective, messageLimit } from "./voicemail";
import {
  busy,
  time,
  money,
  phone,
  title,
  fieldLabels,
  introduction,
  type DetailField,
  type Identity,
  type Config,
  type Draft,
  type Review,
  type Rehearsal,
  type Call,
} from "./model";
type Props = {
  identity: Identity;
  draft: Draft;
  change: (d: Draft) => void;
  config: Config;
  call: Call | null;
  review: () => void;
  allow: SaveDestination;
  setup: () => void;
  reset: () => void;
  exitSimulation?: () => void;
  pending: boolean;
};
export function Composer({
  identity,
  draft,
  change,
  config,
  call,
  review,
  allow,
  setup,
  reset,
  exitSimulation,
  pending,
}: Props) {
  const locked = !!call || pending;
  const dest = international(draft.destination);

  const edit = (p: Partial<Draft>) => change({ ...draft, ...p });
  const [moved, setMoved] = useState(false);
  const separated = moved && draft.voicemail.mode === "custom";
  const canSplit =
    draft.voicemail.mode === "suggested" && !draft.voicemail.message;
  const showHint = canSplit && !locked && !splitObjective(draft.objective);
  const overLimit =
    draft.voicemail.mode === "custom" &&
    Array.from(draft.voicemail.message).length > messageLimit;
  function editObjective(value: string, caret: number) {
    const pair =
      canSplit &&
      caret === value.length &&
      !splitObjective(draft.objective) &&
      splitObjective(value);
    if (!pair) return edit({ objective: value });
    setMoved(true);
    edit({
      objective: pair.objective,
      voicemail: { ...draft.voicemail, mode: "custom", message: pair.message },
    });
  }
  const setDestination = (value: string) =>
    edit({
      destination: value,
      voicemail:
        dest === international(value)
          ? draft.voicemail
          : { ...draft.voicemail, callback: "" },
    });
  return (
    <aside>
      <div className="flex items-center justify-between">
        <h2>Call composer</h2>
      </div>
      <fieldset disabled={locked}>
        {draft.live && !call ? (
          <Destination
            value={draft.destination}
            config={config}
            change={setDestination}
            save={allow}
            locked={locked}
          />
        ) : (
          <label>
            Destination
            <Field
              leftIcon={<Phone />}
              type="tel"
              value={call ? phone(draft.destination) : draft.destination}
              autoComplete="off"
              placeholder="+1 (415) 555-0142"
              maxLength={32}
              onChange={setDestination}
            />
          </label>
        )}
        <VoiceChoice
          label="Assistant voice"
          value={draft.voice}
          icon={<AudioLines />}
          disabled={locked}
          onChange={(voice) => edit({ voice })}
        />
        <div>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
            <label htmlFor="call-objective">Call objective</label>
            {showHint && (
              <span id="objective-hint" className="muted text-xs">
                Blank line for voicemail
              </span>
            )}
          </div>
          <PromptEditor
            id="call-objective"
            aria-describedby={showHint ? "objective-hint" : undefined}
            className="draft-editor"
            value={draft.objective}
            placeholder="What should the assistant accomplish?"
            maxLength={3000}
            onValueChange={editObjective}
          />
        </div>
        <Disclosure
          className="intro-editor"
          title={
            <>
              <ShieldCheck size={20} />
              <span>{identity.assistant} · Introduction</span>
            </>
          }
        >
          <p className="opening">{introduction(identity, draft.topic)}</p>
          <label>
            Opening topic
            <Field
              value={draft.topic}
              maxLength={100}
              autoComplete="off"
              placeholder="Auto from objective"
              onChange={(value) => edit({ topic: value })}
            />
          </label>
          <p className="muted">
            Use a public topic like “appointment availability.” Screeners and
            voicemail may hear it.
          </p>
        </Disclosure>
        <VoicemailEditor
          key={separated ? "separate" : "regular"}
          separated={separated}
          undo={() => {
            setMoved(false);
            edit({
              objective: draft.objective + "\n\n" + draft.voicemail.message,
              voicemail: { ...draft.voicemail, mode: "suggested", message: "" },
            });
          }}
          draft={draft}
          identity={identity}
          config={config}
          disabled={locked}
          onChange={(voicemail) => {
            setMoved(separated && voicemail.mode === "custom");
            edit({ voicemail });
          }}
        />
        {draft.live && (
          <Check
            value={draft.record}
            set={(v) => edit({ record: v, omitRecordingNotice: false })}
          >
            Record audio locally
          </Check>
        )}
        {draft.live && draft.record && (
          <Check
            value={!draft.omitRecordingNotice}
            set={(announce) => edit({ omitRecordingNotice: !announce })}
          >
            Announce recording at the start
          </Check>
        )}
      </fieldset>
      {call && !busy(call) ? (
        <Button className="primary w-full" onClick={reset}>
          <RotateCcw />
          New call
        </Button>
      ) : (
        <Button
          className="primary w-full"
          onClick={review}
          disabled={locked || overLimit}
        >
          {call ? (
            "Call in progress"
          ) : (
            <>
              <ClipboardCheck />
              {draft.live ? "Review live call" : "Review simulation"}
            </>
          )}
        </Button>
      )}
      {draft.live && !locked && (!config.verified || !config.caller) && (
        <Button className="setup-call" onClick={setup}>
          Set up live calls
        </Button>
      )}
      {exitSimulation && !busy(call) && (
        <Button
          className="setup-call"
          onClick={exitSimulation}
          disabled={pending}
        >
          Exit simulation
        </Button>
      )}
      <section className="session">
        <div className="session-title">
          <h3>Session</h3>
          <Popover side="top" align="end" panelRadius={12} sideOffset={8}>
            <PopoverTrigger>
              <Button className="icon" aria-label="How session limits work">
                <Info />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="session-help"
              aria-label="Session limits"
            >
              <strong>
                {draft.live ? "Estimated call cost" : "Offline simulation"}
              </strong>
              <p>
                {draft.live ? (
                  <>
                    The estimate uses $
                    {(0.05 + config.carrierRate).toFixed(
                      config.carrierRate ? 4 : 2,
                    )}{" "}
                    per minute
                    {config.carrierRate
                      ? ", including your carrier estimate"
                      : ", excluding carrier charges"}
                    . Actual charges can exceed the spend limit.
                  </>
                ) : (
                  "The simulator runs on this device. It won’t dial the number or use provider credits."
                )}
              </p>
              {draft.live && (
                <p>
                  Adjust time and spending limits in Settings under Limits
                  before your next call.
                </p>
              )}
            </PopoverContent>
          </Popover>
        </div>
        <Pairs
          items={[
            ["Model", "GPT-Live 1.1"],
            ["Route", draft.live ? "Telnyx · SIP" : "Simulator"],
            ["Time limit", time(config.seconds * 1000)],
            [
              draft.live ? "Spend limit" : "Cost",
              draft.live ? money(config.budget) : "Free simulation",
            ],
          ]}
        />
      </section>
    </aside>
  );
}

export function ReviewDialog({
  review: r,
  autoRecap,
  close,
  submit,
  pending,
  error,
}: {
  review: Review;
  autoRecap: boolean;
  close: () => void;
  submit: (
    consent: boolean,
    fields: DetailField[],
    autoHandoff: boolean,
    scenario: Rehearsal,
  ) => void;
  pending: boolean;
  error: string;
}) {
  const [confirm, setConfirm] = useState(false),
    [consent, setConsent] = useState(false);
  const [fields, setFields] = useState<DetailField[]>([]);
  const [autoHandoff, setAutoHandoff] = useState(false);
  const [scenario, setScenario] = useState<Rehearsal>("conversation");
  const { draft: d, config: c } = r;
  const sample = d.live ? undefined : example(scenario);
  return (
    <Dialog
      heading={d.live ? "Authorize outbound call" : "Review simulation"}
      close={close}
    >
      <div
        data-select-boundary
        className={d.live ? "dialog-body live-review" : "dialog-body"}
      >
        <h3 className="number">
          {phone(sample?.destination ?? d.destination)}
        </h3>
        <p className="muted">
          {title(d.voice)} ·{" "}
          {d.live
            ? "GPT-Live 1.1 · " +
              time(c.seconds * 1000) +
              " max · " +
              money(c.budget) +
              " estimated limit"
            : "Free simulation"}
        </p>
        {d.live ? (
          <p className="warning">
            From {phone(c.caller)} via Telnyx. OpenAI and carrier charges apply.
            Estimated at $
            {(0.05 + c.carrierRate).toFixed(c.carrierRate > 0 ? 4 : 2)}/min
            {c.carrierRate === 0 ? " excluding carrier charges" : ""}. Actual
            charges can exceed the limit.
            {autoRecap &&
              " AI recap is on. OpenAI will receive the spoken transcript for a separate paid summary after the call."}
          </p>
        ) : (
          <>
            <p className="safe">
              This simulation runs offline. No one is called or charged.
            </p>
            <div className="field-name">
              Rehearsal
              <Choice<Rehearsal>
                label="Rehearsal"
                value={scenario}
                disabled={pending}
                onChange={setScenario}
                options={[
                  { value: "conversation", label: "Standard conversation" },
                  { value: "voicemail", label: "Voicemail · After screening" },
                  { value: "screening", label: "Screening · Someone answers" },
                  { value: "screeningTimeout", label: "Screening · No answer" },
                  ...scenarios.map((key) => ({
                    value: key,
                    label: example(key)?.label ?? title(key),
                  })),
                  { value: "answered", label: "Handoff · I answer" },
                  { value: "unavailable", label: "Handoff · No answer" },
                  {
                    value: "requiresCallerId",
                    label: "They need a call from my number",
                  },
                ]}
              />
            </div>
          </>
        )}
        <h4>Objective</h4>
        <p className="preserve">{sample?.objective ?? d.objective}</p>
        <h4>Public introduction</h4>
        <p className="opening">{sample?.lines[0].text ?? r.intro}</p>
        {(d.live || d.record) && (
          <p className="muted">
            {d.live &&
              !d.topic &&
              "A short, general reason will be drawn from the objective. "}
            {d.live && "A screener may hear this introduction."}
            {d.record &&
              (d.omitRecordingNotice
                ? " Recording will start without a spoken notice."
                : " The assistant will be asked to announce recording. Verify that you hear it.")}
          </p>
        )}
        {(d.live || scenario === "voicemail") && (
          <MessagePreview script={r.voicemailPreview} />
        )}
        {(d.live || scenario === "screeningTimeout") &&
          (c.screeningSeconds ?? 90) > 0 && (
            <p className="muted">
              After screening, {c.screeningSeconds ?? 90} seconds of silence
              ends the call. Choose Keep waiting during the call to extend it.
            </p>
          )}
        <Disclosure title="Assistant rules">
          <p>{r.greeting}</p>
          <p className="preserve mt-3">{r.rules}</p>
        </Disclosure>
        {d.live && r.handoff && (
          <section className="handoff-review">
            <h4>If they need to speak to you</h4>
            {r.handoff.suffix ? (
              <fieldset disabled={pending}>
                <Check
                  value={autoHandoff}
                  set={(on) => {
                    setAutoHandoff(on);
                    setConfirm(false);
                  }}
                >
                  Allow one automatic transfer to my phone ending in{" "}
                  {r.handoff.suffix}
                </Check>
                <p className="muted">
                  {autoHandoff
                    ? "After they agree, the carrier can ring your phone. Answering or voicemail can take over the call. Carrier fees may continue beyond local limits."
                    : "You can still transfer manually during the call."}{" "}
                  A transfer sends your number to OpenAI and Telnyx for routing.
                  It doesn’t let the assistant read it aloud.
                  {d.record && " Local recording stops when a transfer starts."}
                </p>
              </fieldset>
            ) : (
              <p className="muted">{r.handoff.unavailable}</p>
            )}
            <Disclosure title="Preview verification replies">
              {autoHandoff && (
                <>
                  <h5>Offer a handoff</h5>
                  <p>{r.handoff.offer}</p>
                </>
              )}
              <h5>Ask for a callback</h5>
              <p>{r.handoff.callback}</p>
              <h5>They require a call from your phone</h5>
              <p>{r.handoff.direct}</p>
            </Disclosure>
          </section>
        )}
        {d.live && (
          <section className="verification">
            <h4>Private details for this call</h4>
            {r.profile.available.length > 0 ? (
              <>
                <p className="muted">
                  Only checked values go to OpenAI at dialing.{" "}
                  {r.profile.identity.assistant} is instructed to wait for the
                  intended person to ask. You can also wait and send a detail
                  live. Spoken details may appear in transcripts.
                  {fields.includes("phone") &&
                    " Phone number also allows a requested callback number."}
                </p>
                <fieldset className="profile-grid" disabled={pending}>
                  {r.profile.available.map((f) => (
                    <Check
                      key={f}
                      value={fields.includes(f)}
                      set={(on) => {
                        setFields((old) =>
                          on ? [...old, f] : old.filter((x) => x !== f),
                        );
                        setConfirm(false);
                      }}
                    >
                      {fieldLabels[f]}
                    </Check>
                  ))}
                </fieldset>
              </>
            ) : (
              <p className="muted">
                No verification details saved. Add them in Profile.
              </p>
            )}
          </section>
        )}
      </div>
      <div className="actions">
        {(d.live || error) && (
          <fieldset className="review-consent" disabled={pending}>
            {d.live && (
              <Check value={confirm} set={setConfirm}>
                I have permission to call and transcribe this destination. I
                authorize this one paid call
                {r.voicemailPreview ? " and the voicemail shown above" : ""}
                {autoHandoff ? " and the optional paid transfer" : ""}.
              </Check>
            )}
            {d.record && (
              <Check value={consent} set={setConsent}>
                I confirm the required recording consent is in place. Save both
                audio tracks locally.
              </Check>
            )}
            {error && <Problem className="danger">{error}</Problem>}
          </fieldset>
        )}
        <Button onClick={close} disabled={pending}>
          Back
        </Button>
        <Button
          className="primary"
          disabled={pending || (d.live && !confirm) || (d.record && !consent)}
          onClick={() => submit(consent, fields, autoHandoff, scenario)}
        >
          {d.live ? (
            <>
              <PhoneOutgoing />
              Dial {phone(d.destination)}
            </>
          ) : (
            <>
              <Play />
              Start simulation
            </>
          )}
        </Button>
      </div>
    </Dialog>
  );
}
