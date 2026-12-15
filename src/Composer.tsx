import { useState } from "react";
import {
  AudioLines,
  ChevronDown,
  Plus,
  Check as Approved,
  Phone,
  ShieldCheck,
  PhoneOutgoing,
  RotateCcw,
  Play,
  ClipboardCheck,
} from "lucide-react";
import { example, scenarios } from "./recap";
import { international } from "./setup";
import { Check, Dialog, Pairs } from "./Common";
import {
  busy,
  time,
  money,
  phone,
  title,
  voices,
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
  allow: () => void;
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
  const allowed = !!dest && config.allowlist.includes(dest);
  const edit = (p: Partial<Draft>) => change({ ...draft, ...p });
  return (
    <aside>
      <div className="flex items-center justify-between">
        <h2>Call composer</h2>
      </div>
      <fieldset disabled={locked}>
        <label>
          Destination
          <div className="control">
            <Phone />
            <input
              type="tel"
              value={call ? phone(draft.destination) : draft.destination}
              autoComplete="off"
              placeholder="+1 (415) 555-0142"
              maxLength={32}
              onChange={(e) => edit({ destination: e.target.value })}
            />
          </div>
        </label>
        {draft.live && !call && dest && (
          <div className="quick-allow" aria-live="polite">
            {dest === config.caller ? (
              <span className="warning">
                Choose a different number from your caller ID.
              </span>
            ) : allowed ? (
              <span className="safe">
                <Approved />
                Allowed number
              </span>
            ) : (
              <button type="button" className="link-button" onClick={allow}>
                <Plus />
                Allow this number
              </button>
            )}
          </div>
        )}
        <label>
          Assistant voice
          <div className="control">
            <AudioLines />
            <select
              value={draft.voice}
              onChange={(e) => edit({ voice: e.target.value })}
            >
              {voices.map((v) => (
                <option key={v} value={v.toLowerCase()}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown className="drop" />
          </div>
        </label>
        <label>
          Call objective
          <textarea
            value={draft.objective}
            placeholder="What should the assistant accomplish?"
            maxLength={3000}
            onChange={(e) => edit({ objective: e.target.value })}
          />
        </label>
        <details className="intro-editor">
          <summary className="disclosure">
            <ShieldCheck size={20} />
            <span>{identity.assistant} · Introduction</span>
            <ChevronDown className="ml-auto" size={16} />
          </summary>
          <p className="opening">{introduction(identity, draft.topic)}</p>
          <label>
            Opening topic
            <input
              value={draft.topic}
              maxLength={100}
              autoComplete="off"
              placeholder="Auto from objective"
              onChange={(e) => edit({ topic: e.target.value })}
            />
          </label>
          <p className="muted">
            Use a short phrase like “appointment availability.” This may be
            heard by a screener or voicemail.
          </p>
        </details>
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
        <button className="primary w-full" onClick={reset}>
          <RotateCcw />
          New call
        </button>
      ) : (
        <button className="primary w-full" onClick={review} disabled={locked}>
          {call ? (
            "Call in progress"
          ) : (
            <>
              <ClipboardCheck />
              {draft.live ? "Review live call" : "Review simulation"}
            </>
          )}
        </button>
      )}
      {draft.live && !locked && (!config.verified || !config.caller) && (
        <button className="setup-call" onClick={setup}>
          Set up live calls
        </button>
      )}
      {exitSimulation && !busy(call) && (
        <button
          className="setup-call"
          onClick={exitSimulation}
          disabled={pending}
        >
          Exit simulation
        </button>
      )}
      <section className="session">
        <h3>Session</h3>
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
      <div className={d.live ? "dialog-body live-review" : "dialog-body"}>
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
            <label>
              Rehearsal
              <select
                value={scenario}
                disabled={pending}
                onChange={(e) => setScenario(e.target.value as Rehearsal)}
              >
                <option value="conversation">Standard conversation</option>
                <optgroup label="Example conversations">
                  {scenarios.map((key) => (
                    <option key={key} value={key}>
                      {example(key)?.label}
                    </option>
                  ))}
                </optgroup>
                <option value="answered">Handoff · I answer</option>
                <option value="unavailable">Handoff · No answer</option>
                <option value="requiresCallerId">
                  They need a call from my number
                </option>
              </select>
            </label>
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
            {d.live
              ? "The assistant is prompted to use the same opening for screening and voicemail."
              : null}
            {d.record &&
              (d.omitRecordingNotice
                ? " Recording will start without a spoken notice."
                : " The assistant will be asked to announce recording. Verify that you hear it.")}
          </p>
        )}
        <details>
          <summary>Assistant rules</summary>
          <p>{r.greeting}</p>
          <p className="preserve mt-3">{r.rules}</p>
        </details>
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
            <details>
              <summary>Preview verification replies</summary>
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
            </details>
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
                {autoHandoff ? " and the optional paid transfer" : ""}.
              </Check>
            )}
            {d.record && (
              <Check value={consent} set={setConsent}>
                I confirm the required recording consent is in place. Save both
                audio tracks locally.
              </Check>
            )}
            {error && (
              <p className="danger" role="alert">
                {error}
              </p>
            )}
          </fieldset>
        )}
        <button onClick={close} disabled={pending}>
          Back
        </button>
        <button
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
        </button>
      </div>
    </Dialog>
  );
}
