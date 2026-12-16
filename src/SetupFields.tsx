import { Button, Field, Choice, Problem } from "./Controls";
import { RadioGroup, RadioGroupItem } from "@/components/motion/radio";
import { DigitSwap } from "@/components/motion/digit-swap";
import { StatusIcon } from "@/components/motion/status-icon";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clipboard,
  X,
  KeyRound,
  Phone,
  Trash2,
  Eye,
  Mic2,
  Info,
  Bot,
  UserRound,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "./Common";
import {
  CARD_TARGET_CLASS,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
} from "@/components/motion/card";
import { Checkbox } from "@/components/motion/checkbox";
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
type IdentityProps = {
  identity: Identity;
  change: (i: Identity) => void;
};

export function AssistantName({ identity, change }: IdentityProps) {
  return (
    <label>
      Assistant name
      <Field
        autoComplete="off"
        maxLength={36}
        value={identity.assistant}
        onChange={(value) => change({ ...identity, assistant: value })}
      />
    </label>
  );
}

export function OwnerFields({ identity, change }: IdentityProps) {
  return (
    <>
      <label>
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
    </>
  );
}

export function IntroductionChoices({
  identity,
  change,
  showGreetingAudience = false,
}: IdentityProps & { showGreetingAudience?: boolean }) {
  const owner = identity.owner.trim();
  return (
    <div className="choice-block">
      <span className="field-name">Introduction</span>
      <RadioGroup
        className="pair-choices"
        aria-label="Introduction"
        orientation={showGreetingAudience ? "horizontal" : "vertical"}
        value={identity.neutral && owner ? "neutral" : "ai"}
        onValueChange={(value) =>
          change({ ...identity, neutral: value === "neutral" && !!owner })
        }
      >
        <RadioGroupItem
          value="ai"
          className="pick"
          label="AI assistant"
          labelIcon={<Bot />}
          description={
            "“" + introduction({ ...identity, neutral: false }) + "”"
          }
        />
        <RadioGroupItem
          value="neutral"
          className="pick"
          label="Assistant only"
          labelIcon={<UserRound />}
          disabled={!owner}
          description={
            owner
              ? "“" + introduction({ ...identity, neutral: true }) + "”"
              : "Add your public name to use this greeting."
          }
        />
      </RadioGroup>
      {showGreetingAudience ? (
        <div className="greeting-guidance empty-state-surface">
          <Info aria-hidden="true" />
          <div>
            <strong>What people hear</strong>
            <p className={identity.neutral && owner ? "warning" : "muted"}>
              People, screeners and voicemail may hear your greeting and call
              reason. Use the neutral greeting only where allowed. Your
              assistant identifies itself as AI when asked.
            </p>
          </div>
        </div>
      ) : (
        <p className={identity.neutral && owner ? "warning" : "muted"}>
          Use a neutral greeting only where allowed. Your assistant is
          instructed to identify itself as AI when asked.
        </p>
      )}
    </div>
  );
}

export function IdentityFields(props: IdentityProps) {
  return (
    <div className="form-stack">
      <div className="profile-grid">
        <AssistantName {...props} />
        <OwnerFields {...props} />
      </div>
      <IntroductionChoices {...props} showGreetingAudience />
    </div>
  );
}

const labels = {
  openai: "Project key",
  "sip-user": "SIP username",
  "sip-password": "SIP password",
};
export function CredentialGuidance() {
  return native ? (
    <p className="muted credential-guidance">
      Turn off clipboard history and sync before copying credentials.
    </p>
  ) : null;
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

// Rust keeps the paste itself. Only an opaque, single-use receipt crosses IPC.
function discardPaste(slot: Slot, id: string) {
  void api("discard_paste", { slot, id }).catch(() => {
    // Rust also expires unclaimed pastes independently.
  });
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
  const [reading, setReading] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Slot, string>>>({});
  const receipts = useRef(new Map<Slot, string>());
  const mounted = useRef(false);
  const [staged, setStaged] = useState(new Map<Slot, string>());
  const expiry = useRef(new Map<Slot, number>());
  const fields: Slot[] =
    service === "openai" ? ["openai"] : ["sip-user", "sip-password"];
  const checking = c.pending === service + "-check";
  const busy = !!c.pending || !!reading;
  const ready = hasCredentials(c.slots, service);
  const result = c.checks[service];
  useEffect(() => {
    mounted.current = true;
    const pending = receipts.current;
    const timers = expiry.current;
    return () => {
      mounted.current = false;
      pending.forEach((id, slot) => discardPaste(slot, id));
      pending.clear();
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);
  function clearPaste(slot: Slot, discard = true) {
    const id = receipts.current.get(slot);
    if (id && discard) discardPaste(slot, id);
    receipts.current.delete(slot);
    clearTimeout(expiry.current.get(slot));
    expiry.current.delete(slot);
    setStaged(new Map(receipts.current));
    setErrors((e) => ({ ...e, [slot]: undefined }));
  }

  async function stage(slot: Slot) {
    if (!native || busy) return;
    setConfirm("");
    setReading(slot);
    clearPaste(slot);
    try {
      const id = await api<string>("stage_paste", { slot });
      if (!mounted.current) return discardPaste(slot, id);
      receipts.current.set(slot, id);
      expiry.current.set(
        slot,
        window.setTimeout(() => {
          if (receipts.current.get(slot) !== id) return;
          clearPaste(slot);
          setErrors((e) => ({
            ...e,
            [slot]: "Paste expired. Copy the value again.",
          }));
        }, 90000),
      );
      setStaged(new Map(receipts.current));
    } catch (error) {
      setErrors((e) => ({ ...e, [slot]: String(error) }));
    } finally {
      setReading("");
    }
  }
  function save(slot: Slot, remove = false) {
    if (busy || !native) return;
    const id = receipts.current.get(slot);
    setConfirm("");
    clearPaste(slot, remove);
    void c.change(slot, remove, id);
  }
  return (
    <div className="credential-area">
      {fields.map((slot) => {
        const state = c.slots?.[slot];
        const filled = state === "stored" || state === "invalid";
        const disabled = !native || !!c.pending || !state || state === "locked";
        const pasted = staged.has(slot);
        const name = labels[slot];
        const action = filled ? "Replace" : "Import";
        let status = "";
        if (reading === slot) status = "Reading…";
        else if (pasted) status = "Ready to import";
        else if (!native)
          status = slot === "sip-password" ? "" : "Desktop only";
        else if (!state) status = "Checking…";
        else if (state === "stored") status = "Stored";
        else if (state === "locked") status = "Vault locked";
        else if (state === "invalid") status = "Replace value";
        const message = errors[slot] || (!pasted && c.slotProblem[slot]);
        return (
          <div key={slot}>
            <div className="credential-label">
              <label htmlFor={"secret-" + slot}>{name}</label>
              <span
                role="status"
                id={"secret-state-" + slot}
                className={pasted || state === "stored" ? "safe" : "muted"}
              >
                {status}
              </span>
            </div>
            <div className="credential-entry">
              <Field
                id={"secret-" + slot}
                type="password"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={0}
                data-1p-ignore=""
                data-lpignore="true"
                value={pasted || filled ? "••••••••••••" : ""}
                placeholder={
                  slot === "openai"
                    ? "Paste your API key"
                    : slot === "sip-user"
                      ? "Paste SIP username"
                      : "Paste SIP password"
                }
                leftIcon={slot === "sip-user" ? <Phone /> : <KeyRound />}
                disabled={disabled}
                onBeforeInput={(e) => {
                  e.preventDefault();
                  if (!pasted)
                    setErrors((prev) => ({
                      ...prev,
                      [slot]: "Paste the copied value or choose Import.",
                    }));
                }}
                onDrop={(e) => e.preventDefault()}
                aria-describedby={"secret-state-" + slot}
                onPaste={(e) => {
                  e.preventDefault();
                  if (!disabled && !busy) void stage(slot);
                }}
                onKeyDown={(e) => {
                  if (pasted && e.key === "Enter") {
                    e.preventDefault();
                    save(slot);
                  }
                  if (
                    pasted &&
                    ["Backspace", "Delete", "Escape"].includes(e.key)
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    clearPaste(slot);
                  }
                }}
              />
              <div className="credential-buttons">
                {pasted && (
                  <Button
                    className="icon"
                    aria-label={"Discard pasted " + name}
                    disabled={busy}
                    onClick={() => clearPaste(slot)}
                  >
                    <X />
                  </Button>
                )}
                <Button
                  className={pasted ? "import primary" : "import"}
                  type="button"
                  title={
                    !native
                      ? "Credentials are disabled in browser preview"
                      : pasted
                        ? "Save this paste"
                        : "Import from clipboard"
                  }
                  aria-label={action + " " + name}
                  disabled={disabled || busy}
                  onClick={() => save(slot)}
                >
                  {!pasted && <Clipboard />}
                  {c.pending === slot ? "Saving…" : action}
                </Button>
                {filled && !pasted && (
                  <Button
                    className={
                      "danger " + (confirm === slot ? "remove-confirm" : "icon")
                    }
                    aria-label={
                      (confirm === slot ? "Confirm removal of " : "Remove ") +
                      name
                    }
                    disabled={busy}
                    onClick={() =>
                      confirm === slot ? save(slot, true) : setConfirm(slot)
                    }
                  >
                    {confirm === slot ? "Remove?" : <Trash2 />}
                  </Button>
                )}
              </div>
            </div>
            {message && (
              <Problem className="warning inline-alert">{message}</Problem>
            )}
          </div>
        );
      })}
      {showGuidance && !ready && <CredentialGuidance />}
      {(c.problem || fields.some((f) => c.slots?.[f] === "locked")) && (
        <p className="warning">
          {c.problem || "Unlock your operating system’s credential store."}{" "}
          <Button className="link-button" onClick={c.refresh}>
            Check again
          </Button>
        </p>
      )}
      {ready && !staged.size && (
        <div className="check-actions">
          <Button
            type="button"
            onClick={() => void c.check(service)}
            disabled={!native || busy}
          >
            <CheckStatus connection={c} service={service} />
            {checking
              ? "Checking…"
              : service === "openai"
                ? "Check OpenAI access"
                : "Check SIP credentials"}
          </Button>
          <AnimatePresence>
            {result && (
              <motion.div
                key={result.status}
                role="status"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className={
                  "result " +
                  (result.status === "verified" ? "safe" : "warning")
                }
              >
                <span>{result.message}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
type CallerProps = {
  config: Config;
  change: (p: Partial<Config>) => void;
};
export function CallerNumber({ config, change }: CallerProps) {
  return (
    <label>
      Outbound caller ID
      <Field
        type="tel"
        autoComplete="off"
        placeholder="+1 415 555 0100"
        value={config.caller}
        onChange={(caller) => change({ caller, verified: false })}
      />
    </label>
  );
}
export function RoutingConfirmation({ config, change }: CallerProps) {
  return (
    <Check value={config.verified} set={(verified) => change({ verified })}>
      I confirmed this caller ID, outbound routing and secure media with my
      carrier.
    </Check>
  );
}
export function Caller(props: CallerProps) {
  return (
    <div className="form-stack">
      <CallerNumber {...props} />
      <RoutingConfirmation {...props} />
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
        Timing starts at dialing. We estimate $0.05/min{" "}
        {config.carrierRate === 0
          ? "before carrier fees"
          : "plus your carrier rate"}
        . Actual charges may be higher.
      </p>
      <div className="screening-setting">
        <div>
          <h4>Silence after call screening</h4>
          <p className="muted">
            Hang up after this much silence. Conversations and holds keep the
            regular limit.
          </p>
        </div>
        <Choice
          label="Silence after call screening"
          value={String(config.screeningSeconds ?? 90)}
          onChange={(value) => change({ screeningSeconds: Number(value) })}
          options={[
            ...new Set([
              45,
              60,
              90,
              120,
              180,
              300,
              config.screeningSeconds ?? 90,
              0,
            ]),
          ].map((seconds) => ({
            value: String(seconds),
            label: seconds ? seconds + " seconds" : "Off",
          }))}
        />
      </div>
    </div>
  );
}
function PrivacyOption({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <Card
      size="compact"
      interactive
      selected={checked}
      className="privacy-card"
    >
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription id={id}>{description}</CardDescription>
        <CardAction>
          <Checkbox
            checked={checked}
            onCheckedChange={onChange}
            aria-label={title}
            aria-describedby={id}
            className={CARD_TARGET_CLASS + " check"}
          />
        </CardAction>
      </CardHeader>
    </Card>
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
    <div className="privacy-choices">
      <PrivacyOption
        title="Automatically summarize live calls"
        description="Send the transcript, including spoken personal details, to OpenAI for a separate paid recap."
        checked={p.autoRecap}
        onChange={(autoRecap) => change({ autoRecap })}
      />
      <PrivacyOption
        title="Preselect local recording for live calls"
        description="Save audio on this device. Confirm consent before each recording."
        checked={p.recordByDefault}
        onChange={(recordByDefault) =>
          change({ recordByDefault, announceByDefault: true })
        }
      />
      {p.recordByDefault && (
        <div className="recording-options">
          <Check
            value={p.announceByDefault}
            set={(announceByDefault) => change({ announceByDefault })}
          >
            Announce recording at the start
          </Check>
          {!p.announceByDefault && (
            <p className="warning">
              No spoken recording notice. Obtain required consent and give any
              required disclosures in advance.
            </p>
          )}
          <p className="muted">
            If consent changes, select <strong>Stop recording</strong>{" "}
            immediately. End the call to stop live text.
          </p>
        </div>
      )}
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
    <Card size="compact" className="privacy-card">
      <CardHeader>
        <CardTitle>Private details</CardTitle>
        <CardDescription>
          {profile.available.length
            ? profile.available.map((f) => fieldLabels[f]).join(" · ") + ". "
            : ""}
          Choose what to share on each call. An approved phone can receive
          transfers.
        </CardDescription>
        <CardAction>
          <Button type="button" onClick={edit}>
            <Eye />
            {profile.available.length ? "Edit details" : "Add details"}
          </Button>
        </CardAction>
      </CardHeader>
    </Card>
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
