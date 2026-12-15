import { Button, Field, VoiceChoice, Problem } from "./Controls";
import { RadioGroup, RadioGroupItem } from "@/components/motion/radio";
import { DigitSwap } from "@/components/motion/digit-swap";
import { StatusIcon } from "@/components/motion/status-icon";
import { type ReactNode, useState } from "react";
import {
  ArrowUpRight,
  Clipboard,
  KeyRound,
  LockKeyhole,
  Phone,
  Trash2,
  Eye,
  Mic2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "./Common";
import {
  api,
  native,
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
      <Button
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
      </Button>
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
          <Field
            autoComplete="off"
            maxLength={36}
            value={identity.assistant}
            onChange={(value) => change({ ...identity, assistant: value })}
          />
        </label>
        {selectVoice && (
          <VoiceChoice
            label="Voice"
            value={voice ?? ""}
            onChange={selectVoice}
          />
        )}
        <label className={selectVoice ? "span-all" : ""}>
          Calling for <span className="hint">Optional</span>
          <Field
            autoComplete="off"
            placeholder="Your public name"
            maxLength={90}
            value={identity.owner}
            onChange={(value) =>
              change({
                ...identity,
                owner: value,
                neutral: !!value.trim() && identity.neutral,
              })
            }
          />
        </label>
        <label className="span-all">
          Name pronunciation <span className="hint">Optional</span>
          <Field
            autoComplete="off"
            spellCheck={false}
            placeholder="For example, Reed rhymes with seed"
            maxLength={90}
            value={identity.pronunciation}
            onChange={(value) => change({ ...identity, pronunciation: value })}
          />
        </label>
      </div>
      <div className="choice-block">
        <span className="field-name">Introduction</span>
        <RadioGroup
          className="pair-choices"
          aria-label="Introduction"
          orientation="horizontal"
          value={identity.neutral && owner ? "neutral" : "ai"}
          onValueChange={(value) =>
            change({ ...identity, neutral: value === "neutral" && !!owner })
          }
        >
          <RadioGroupItem
            value="ai"
            className="pick"
            label="AI assistant"
            description={
              "“" + introduction({ ...identity, neutral: false }) + "”"
            }
          />
          <RadioGroupItem
            value="neutral"
            className="pick"
            label="Assistant only"
            disabled={!owner}
            description={
              owner
                ? "“" + introduction({ ...identity, neutral: true }) + "”"
                : "Add your public name to use this greeting."
            }
          />
        </RadioGroup>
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

export function CheckStatus({
  connection,
  service,
}: {
  connection: Connection;
  service: Service;
}) {
  const result = connection.checks[service]?.status;
  const status =
    connection.pending === service + "-check"
      ? "syncing"
      : result === "verified"
        ? "success"
        : result === "failed"
          ? "error"
          : result === "inconclusive"
            ? "warning"
            : "idle";
  return <StatusIcon decorative size={17} status={status} />;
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
                <Button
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
                </Button>
                {filled && (
                  <Button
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
                  </Button>
                )}
              </div>
              {c.slotProblem[slot] && (
                <Problem className="warning inline-alert">
                  {c.slotProblem[slot]}
                </Problem>
              )}
            </div>
          );
        })}
      </div>
      {showGuidance && <CredentialGuidance />}
      {(c.problem || fields.some((f) => c.slots?.[f] === "locked")) && (
        <p className="warning">
          {c.problem || "Unlock your operating system’s credential store."}{" "}
          <Button className="link-button" onClick={c.refresh}>
            Check again
          </Button>
        </p>
      )}
      <div className="check-actions">
        <Button
          type="button"
          onClick={() => void c.check(service)}
          disabled={!native || !hasCredentials(c.slots, service) || !!c.pending}
        >
          <CheckStatus connection={c} service={service} />
          {checking
            ? "Checking…"
            : "Check " +
              company +
              (service === "openai" ? " access" : " credentials")}
        </Button>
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
        <Field
          type="tel"
          autoComplete="off"
          placeholder="+1 415 555 0100"
          value={c.caller}
          onChange={(value) => change({ caller: value, verified: false })}
        />
      </label>
      <Check value={c.verified} set={(verified) => change({ verified })}>
        I confirmed this caller ID, outbound routing and secure media with my
        carrier.
      </Check>
    </div>
  );
}
const presets = [
  { label: "Quick test", seconds: 45, budget: 0.25 },
  { label: "Everyday", seconds: 300, budget: 1 },
  { label: "Long call", seconds: 1800, budget: 1.5 },
];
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
      <RadioGroup
        className="presets"
        aria-label="Limit presets"
        orientation="horizontal"
        value={
          presets.find(
            (p) => p.seconds === config.seconds && p.budget === config.budget,
          )?.label ?? ""
        }
        onValueChange={(value) => {
          const selected = presets.find((p) => p.label === value);
          if (selected)
            change({ seconds: selected.seconds, budget: selected.budget });
        }}
      >
        {presets.map(({ label, seconds, budget }) => (
          <RadioGroupItem
            key={label}
            value={label}
            label={label}
            className="pick"
            description={
              (seconds < 60 ? seconds + " sec" : seconds / 60 + " min") +
              " · $" +
              budget.toFixed(2)
            }
          />
        ))}
      </RadioGroup>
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
            <Field
              type="number"
              min={min}
              max={max}
              step={step}
              value={Number.isFinite(config[key]) ? String(config[key]) : ""}
              onChange={(value) =>
                change({ [key]: value === "" ? NaN : Number(value) })
              }
            />
          </label>
        ))}
      </div>
      <div className="runtime">
        <span>Estimated time available</span>
        <strong>
          {Number.isFinite(duration) && duration > 0 ? (
            <DigitSwap
              value={time(duration * 60000)}
              duration={0.25}
              stagger={0}
            />
          ) : (
            "—"
          )}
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
        <Button type="button" onClick={edit}>
          <Eye />
          {profile.available.length ? "Edit details" : "Add details"}
        </Button>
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
    <Button className="profile-action" onClick={open}>
      <Mic2 />
      {profile.identity.assistant} · Edit profile
    </Button>
  );
}
