import { type ReactNode, useState } from "react";
import {
  ArrowUpRight,
  Check as Tick,
  CircleAlert,
  Clipboard,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Phone,
  ShieldCheck,
  Trash2,
  Eye,
  Mic2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "./Common";
import {
  api,
  native,
  voices,
  fieldLabels,
  introduction,
  time,
  type Config,
  type ProfileSummary,
  type Identity,
} from "./model";
import {
  costMinutes,
  guideUrls,
  hasCredentials,
  type Connection,
  type Prefs,
  type Service,
  type Slot,
} from "./setup";

export function GuideLink({
  page,
  children,
}: {
  page: keyof typeof guideUrls;
  children: ReactNode;
}) {
  const [failed, fail] = useState(false);
  return (
    <span className="guide-link">
      <button
        type="button"
        className="link-button"
        onClick={async () => {
          if (!native) {
            window.open(guideUrls[page], "_blank", "noopener,noreferrer");
            return;
          }
          try {
            await api("open_guide", { page });
            fail(false);
          } catch {
            fail(true);
          }
        }}
      >
        {children}
        <ArrowUpRight />
      </button>
      {failed && (
        <span className="guide-fallback" role="alert">
          Open this address in your browser
          <br />
          {guideUrls[page]}
        </span>
      )}
    </span>
  );
}
export function IdentityFields({
  identity,
  change,
  voice,
  selectVoice,
}: {
  identity: Identity;
  change: (i: Identity) => void;
  voice?: string;
  selectVoice?: (s: string) => void;
}) {
  const owner = identity.owner.trim();
  return (
    <div className="form-stack">
      <div className="profile-grid">
        <label>
          Assistant name
          <input
            autoComplete="off"
            maxLength={36}
            value={identity.assistant}
            onChange={(e) => change({ ...identity, assistant: e.target.value })}
          />
        </label>
        {selectVoice && (
          <label>
            Voice
            <select value={voice} onChange={(e) => selectVoice(e.target.value)}>
              {voices.map((v) => (
                <option key={v} value={v.toLowerCase()}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={selectVoice ? "span-all" : ""}>
          Calling for <span className="hint">Optional</span>
          <input
            autoComplete="off"
            placeholder="Your public name"
            maxLength={90}
            value={identity.owner}
            onChange={(e) =>
              change({
                ...identity,
                owner: e.target.value,
                neutral: !!e.target.value.trim() && identity.neutral,
              })
            }
          />
        </label>
        <label className="span-all">
          Name pronunciation <span className="hint">Optional</span>
          <input
            autoComplete="off"
            spellCheck={false}
            placeholder="For example, Reed rhymes with seed"
            maxLength={90}
            value={identity.pronunciation}
            onChange={(e) =>
              change({ ...identity, pronunciation: e.target.value })
            }
          />
        </label>
      </div>
      <div className="choice-block">
        <span className="field-name">Introduction</span>
        <div className="pair-choices" role="group" aria-label="Introduction">
          {[false, true].map((neutral) => (
            <button
              type="button"
              key={String(neutral)}
              className="pick"
              disabled={neutral && !owner}
              aria-pressed={neutral === !!(identity.neutral && owner)}
              onClick={() => change({ ...identity, neutral })}
            >
              <span>
                {neutral ? "Assistant only" : "AI assistant"}
                <i>{neutral === !!(identity.neutral && owner) && <Tick />}</i>
              </span>
              <small>
                {neutral && !owner
                  ? "Add your public name to use this greeting."
                  : "“" + introduction({ ...identity, neutral }) + "”"}
              </small>
            </button>
          ))}
        </div>
        <p className={identity.neutral && owner ? "warning" : "muted"}>
          Use a neutral greeting only where allowed. Your assistant is
          instructed to identify itself as AI when asked.
        </p>
      </div>
    </div>
  );
}

const labels = {
  openai: "Project key",
  "sip-user": "SIP username",
  "sip-password": "SIP password",
};
const help = {
  stored: "Stored",
  missing: "Not set",
  invalid: "Replace value",
  locked: "Vault locked",
};
export function CredentialGuidance() {
  return (
    <p className="muted credential-guidance">
      {native
        ? "Turn off clipboard history and sync. Import one value at a time. Switchboard saves it in your system credential store and clears the clipboard if unchanged."
        : "Use the desktop app to import and check credentials. Never paste keys into this browser preview."}
    </p>
  );
}

export function Credentials({
  service,
  connection: c,
  showGuidance = true,
}: {
  showGuidance?: boolean;
  service: Service;
  connection: Connection;
}) {
  const [confirm, setConfirm] = useState("");
  const result = c.checks[service],
    checking = c.pending === service + "-check";
  const company = service === "openai" ? "OpenAI" : "SIP";
  const fields: Slot[] =
    service === "openai" ? ["openai"] : ["sip-user", "sip-password"];
  return (
    <div className="credential-area">
      <div className="slot-list">
        {fields.map((slot) => {
          const state = c.slots?.[slot];
          const filled = state === "stored" || state === "invalid";
          return (
            <div key={slot}>
              <div className="slot-row">
                <span className="slot-icon">
                  {slot === "sip-user" ? <Phone /> : <KeyRound />}
                </span>
                <div>
                  <strong>{labels[slot]}</strong>
                  <div
                    className={
                      state === "stored"
                        ? "safe"
                        : state === "locked" || state === "invalid"
                          ? "warning"
                          : "muted"
                    }
                  >
                    {state
                      ? help[state]
                      : c.problem
                        ? "Unavailable"
                        : "Checking…"}
                  </div>
                </div>
                <button
                  className="import"
                  type="button"
                  aria-label={(filled ? "Replace " : "Import ") + labels[slot]}
                  disabled={
                    !native || !!c.pending || !state || state === "locked"
                  }
                  onClick={() => {
                    setConfirm("");
                    void c.change(slot, false);
                  }}
                >
                  <Clipboard />
                  {c.pending === slot
                    ? "Saving…"
                    : filled
                      ? "Replace"
                      : "Import"}
                </button>
                {filled && (
                  <button
                    className={
                      "danger " + (confirm === slot ? "remove-confirm" : "icon")
                    }
                    aria-label={
                      (confirm === slot ? "Confirm removal of " : "Remove ") +
                      labels[slot]
                    }
                    disabled={!!c.pending}
                    onClick={() => {
                      if (confirm === slot) {
                        setConfirm("");
                        void c.change(slot, true);
                      } else setConfirm(slot);
                    }}
                  >
                    {confirm === slot ? "Remove?" : <Trash2 />}
                  </button>
                )}
              </div>
              {c.slotProblem[slot] && (
                <p role="alert" className="warning inline-alert">
                  {c.slotProblem[slot]}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {showGuidance && <CredentialGuidance />}
      {(c.problem || fields.some((f) => c.slots?.[f] === "locked")) && (
        <p className="warning">
          {c.problem || "Unlock your operating system’s credential store."}{" "}
          <button className="link-button" onClick={c.refresh}>
            Check again
          </button>
        </p>
      )}
      <div className="check-actions">
        <button
          type="button"
          onClick={() => void c.check(service)}
          disabled={!native || !hasCredentials(c.slots, service) || !!c.pending}
        >
          {checking ? <LoaderCircle className="turn" /> : <ShieldCheck />}
          {checking
            ? "Checking…"
            : "Check " +
              company +
              (service === "openai" ? " access" : " credentials")}
        </button>
        <span className="muted">No call is placed</span>
      </div>
      <AnimatePresence>
        {result && (
          <motion.div
            key={result.status}
            role="status"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className={
              "result " + (result.status === "verified" ? "safe" : "warning")
            }
          >
            {result.status === "verified" ? <Tick /> : <CircleAlert />}
            <span>{result.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
export function Caller({
  config: c,
  change,
}: {
  config: Config;
  change: (p: Partial<Config>) => void;
}) {
  return (
    <div className="form-stack">
      <label>
        Outbound caller ID
        <input
          type="tel"
          autoComplete="off"
          placeholder="+1 415 555 0100"
          value={c.caller}
          onChange={(e) => change({ caller: e.target.value, verified: false })}
        />
      </label>
      <Check value={c.verified} set={(verified) => change({ verified })}>
        I confirmed this caller ID, outbound routing and secure media with my
        carrier.
      </Check>
    </div>
  );
}
export function Limits({
  config,
  change,
}: {
  config: Config;
  change: (p: Partial<Config>) => void;
}) {
  const duration = costMinutes(config);
  return (
    <div className="form-stack">
      <div className="presets" role="group" aria-label="Limit presets">
        {(
          [
            ["Quick test", 45, 0.25],
            ["Everyday", 300, 1],
            ["Long call", 1800, 1.5],
          ] as const
        ).map(([title, seconds, budget]) => (
          <button
            key={title}
            type="button"
            className="pick"
            aria-pressed={
              config.seconds === seconds && config.budget === budget
            }
            onClick={() => change({ seconds, budget })}
          >
            <span>{title}</span>
            <small>
              {seconds < 60 ? seconds + " sec" : seconds / 60 + " min"} · $
              {budget.toFixed(2)}
            </small>
          </button>
        ))}
      </div>
      <div className="limits">
        {(
          [
            ["seconds", "Time limit (sec)", 10, 7200, 1],
            ["budget", "Budget ($)", 0.01, 100, 0.01],
            ["carrierRate", "Carrier $/min", 0, 20, 0.0001],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              value={Number.isFinite(config[key]) ? config[key] : ""}
              onChange={(e) => change({ [key]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <div className="runtime">
        <span>Estimated time available</span>
        <strong>
          {Number.isFinite(duration) && duration > 0
            ? time(duration * 60000)
            : "—"}
        </strong>
      </div>
      <p className="muted">
        Applies to future calls. The timer starts at dialing. Estimated spend
        uses $0.05/min for GPT-Live plus your carrier rate.{" "}
        {config.carrierRate === 0 ? "Carrier charges are excluded. " : ""}Actual
        charges can exceed the estimate.
      </p>
    </div>
  );
}
export function RecordDefaults({
  prefs: p,
  change,
}: {
  prefs: Prefs;
  change: (partial: Partial<Prefs>) => void;
}) {
  return (
    <div className="form-stack">
      <Check value={p.autoRecap} set={(autoRecap) => change({ autoRecap })}>
        Automatically summarize live calls
      </Check>
      <p className="muted">
        After a connected call ends, send the spoken transcript to OpenAI for a
        separate paid GPT-6 Luna recap. Spoken personal details may be included.
        Operator notes and audio are excluded. Recaps stay in memory until you
        save the transcript. Simulations are free.
      </p>
      <Check
        value={p.recordByDefault}
        set={(recordByDefault) =>
          change({ recordByDefault, announceByDefault: true })
        }
      >
        Preselect local recording for live calls
      </Check>
      {p.recordByDefault && (
        <>
          <Check
            value={p.announceByDefault}
            set={(announceByDefault) => change({ announceByDefault })}
          >
            Announce recording at the start
          </Check>
          {!p.announceByDefault && (
            <p className="warning">
              No spoken recording notice. Use only with any required prior
              consent and disclosures in place.
            </p>
          )}
        </>
      )}
      {p.recordByDefault && (
        <p className="muted">
          If consent is withdrawn, select <strong>Stop recording</strong>{" "}
          immediately. Only you can stop local capture. End the call to stop
          live transcription.
        </p>
      )}
      <p className="muted">
        You confirm consent for each recording. Live text works with recording
        off. Transcripts stay in memory unless you approve saving them.
      </p>
    </div>
  );
}
export function Personal({
  profile,
  edit,
}: {
  profile: ProfileSummary;
  edit: () => void;
}) {
  return (
    <div className="form-stack">
      <div className="personal-line">
        <LockKeyhole />
        <div>
          <strong>Private details</strong>
          <p className="muted">
            {profile.available.length
              ? profile.available.map((f) => fieldLabels[f]).join(" · ")
              : "None saved"}
          </p>
        </div>
        <button type="button" onClick={edit}>
          <Eye />
          {profile.available.length ? "Edit details" : "Add details"}
        </button>
      </div>
      <p className="muted">
        Save optional verification details in your OS credential store. You
        choose what to share each call. A saved phone can also be a transfer
        destination if allowed.
      </p>
    </div>
  );
}
export function ProfileButton({
  open,
  profile,
}: {
  open: () => void;
  profile: ProfileSummary;
}) {
  return (
    <button className="profile-action" onClick={open}>
      <Mic2 />
      {profile.identity.assistant} · Edit profile
    </button>
  );
}
