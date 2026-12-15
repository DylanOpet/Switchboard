import { useState } from "react";
import {
  BookOpen,
  Cable,
  ChevronRight,
  Gauge,
  ScanLine,
  ShieldCheck,
  UserRound,
  CircleCheck,
} from "lucide-react";
import { Dialog } from "./Common";
import {
  api,
  phone,
  voices,
  introduction,
  type Config,
  type ProfileSummary,
} from "./model";
import {
  Caller,
  Credentials,
  GuideLink,
  Limits,
  Personal,
  RecordDefaults,
  ProfileButton,
} from "./SetupFields";
import {
  international,
  hasCredentials,
  useCarrierConfig,
  type Prefs,
  type Connection,
} from "./setup";

const tabs = [
  ["Connections", Cable],
  ["Assistant", UserRound],
  ["Privacy", ShieldCheck],
  ["Limits", Gauge],
  ["Diagnostics", ScanLine],
] as const;
type Tab = (typeof tabs)[number][0];
export function Settings({
  config,
  close,
  saved,
  prefs,
  connection,
  profile,
  editProfile,
  guide,
  persist,
}: {
  config: Config;
  close: () => void;
  saved: (c: Config, p: Prefs) => void;
  prefs: Prefs;
  connection: Connection;
  profile: ProfileSummary;
  editProfile: () => void;
  guide: () => void;
  persist: (p: Prefs) => Promise<Prefs>;
}) {
  const [section, choose] = useState<Tab>("Connections");
  const [local, set] = useCarrierConfig(config, connection);
  const [next, write] = useState(prefs);
  const [numbers, update] = useState(config.allowlist.join("\n"));
  const [error, fail] = useState("");
  const [saving, wait] = useState(false);
  const [confirmGuide, askToSave] = useState(false);
  const edited =
    JSON.stringify(local) !== JSON.stringify(config) ||
    JSON.stringify(next) !== JSON.stringify(prefs) ||
    numbers !== config.allowlist.join("\n");
  const pending = !!connection.pending || saving;
  const patch = (p: Partial<Config>) => set((c) => ({ ...c, ...p }));
  const defaults = (p: Partial<Prefs>) => write((c) => ({ ...c, ...p }));
  async function save(openGuide = false) {
    if (pending) return;
    askToSave(false);
    wait(true);
    fail("");
    try {
      const allowlist = numbers
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (local.caller.trim() && !international(local.caller)) {
        choose("Connections");
        throw Error("Enter your caller ID with its country code.");
      }
      if (local.verified && !local.caller.trim()) {
        choose("Connections");
        throw Error("Add the caller ID you verified.");
      }
      if (allowlist.length > 100 || allowlist.some((n) => !international(n))) {
        choose("Limits");
        throw Error("Use up to 100 allowed numbers with country codes.");
      }
      if (
        !Number.isInteger(local.seconds) ||
        ![local.budget, local.carrierRate].every(Number.isFinite) ||
        local.seconds < 10 ||
        local.seconds > 7200 ||
        local.budget < 0.01 ||
        local.budget > 100 ||
        local.carrierRate < 0 ||
        local.carrierRate > 20
      ) {
        choose("Limits");
        throw Error(
          "Use 10–7200 whole seconds, $0.01–100 for the budget and $0–20 for the carrier rate.",
        );
      }
      const updated = await api<Config>("configure", {
        config: { ...local, allowlist },
      });
      const savedPrefs = await persist(next);
      saved(updated, savedPrefs);
      if (openGuide) guide();
    } catch (e) {
      fail(String(e).replace(/^Error: /, ""));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      heading="Settings"
      wide
      close={() => {
        if (!pending) close();
      }}
    >
      <div className="preferences">
        <div
          className="settings-tabs"
          role="navigation"
          aria-label="Preferences"
        >
          {tabs.map(([tab, Icon]) => (
            <button
              key={tab}
              aria-current={section === tab ? "page" : undefined}
              onClick={() => {
                choose(tab);
                fail("");
              }}
            >
              <Icon />
              {tab}
            </button>
          ))}
          <button
            disabled={pending}
            onClick={() => (edited ? askToSave(true) : guide())}
          >
            <BookOpen />
            Setup guide
            <ChevronRight />
          </button>
        </div>
        <div className="settings-body form-stack" key={section}>
          {section === "Connections" && (
            <>
              <div className="form-title">
                <h3>OpenAI</h3>
                <GuideLink page="openaiKeys">API keys</GuideLink>
              </div>
              <Credentials service="openai" connection={connection} />
              <div className="form-divider" />
              <div className="form-title">
                <h3>Telnyx</h3>
                <GuideLink page="telnyx">Mission Control</GuideLink>
              </div>
              <p className="muted">
                {config.host} · TLS 5061 · SDES-SRTP · Digest
              </p>
              <Credentials service="sip" connection={connection} />
              <Caller config={local} change={patch} />
            </>
          )}
          {section === "Assistant" && (
            <>
              <h3>Public introduction</h3>
              <p className="opening">{introduction(profile.identity)}</p>
              <label>
                Default voice
                <select
                  value={next.voice}
                  onChange={(e) => defaults({ voice: e.target.value })}
                >
                  {voices.map((v) => (
                    <option key={v} value={v.toLowerCase()}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted">
                The introduction and a short reason can be heard by people, call
                screeners and voicemail.
              </p>
              <ProfileButton open={editProfile} profile={profile} />
              <div className="form-divider" />
              <h3>When someone needs you</h3>
              <p>
                Save a personal phone in your profile and add it to the allowed
                numbers under Limits. Use a different number from your caller ID
                and the person you’re calling.
              </p>
              <p className="muted">
                Offer a callback or transfer the call to your phone. Enable one
                automatic handoff in review only if you want it on that call.
                Carrier fees may continue.
              </p>
            </>
          )}
          {section === "Privacy" && (
            <>
              <h3>Audio and transcripts</h3>
              <RecordDefaults prefs={next} change={defaults} />
              <div className="form-divider" />
              <Personal profile={profile} edit={editProfile} />
              <p className="muted">
                Live audio goes to OpenAI and your carrier. Call metadata, saved
                transcripts and recordings are stored on this device. You can
                delete them from History.
              </p>
            </>
          )}
          {section === "Limits" && (
            <>
              <h3>Call limits</h3>
              <Limits config={local} change={patch} />
              <div className="form-divider" />
              <label>
                Allowed numbers
                <textarea
                  rows={4}
                  placeholder="+1 415 555 0142"
                  value={numbers}
                  onChange={(e) => update(e.target.value)}
                />
              </label>
              <p className="muted">
                Enter one number with country code per line. An empty list
                blocks all live calls and transfers. You can also allow a
                destination in the composer.
              </p>
            </>
          )}
          {section === "Diagnostics" && (
            <>
              <h3>Connection checks</h3>
              <p className="muted">
                Checks are read-only. They cannot confirm billing, destination
                permissions or two-way audio.
              </p>
              {(["openai", "sip"] as const).map((service) => {
                const verified =
                  connection.checks[service]?.status === "verified";
                const ready = hasCredentials(connection.slots, service);
                return (
                  <div className="diagnostic-row" key={service}>
                    <div className="form-title">
                      <strong>
                        {service === "openai"
                          ? "OpenAI · GPT-Live 1.1"
                          : "Telnyx · SIP Digest"}
                      </strong>
                      {ready ? (
                        <button
                          disabled={pending}
                          onClick={() => void connection.check(service)}
                        >
                          {connection.pending === service + "-check"
                            ? "Checking…"
                            : "Check now"}
                        </button>
                      ) : (
                        <button onClick={() => choose("Connections")}>
                          Connections
                          <ChevronRight />
                        </button>
                      )}
                    </div>
                    <p className={verified ? "safe" : "muted"}>
                      {verified && <CircleCheck />}
                      {connection.checks[service]?.message ||
                        (ready
                          ? "Stored · Not yet checked"
                          : "Needs credentials")}
                    </p>
                  </div>
                );
              })}
              <div className="form-title">
                <strong>Caller ID</strong>
                <span>{config.caller ? phone(config.caller) : "Not set"}</span>
              </div>
              <p className="muted">
                {config.verified
                  ? "Confirmed by you"
                  : "Awaiting your confirmation"}{" "}
                · {config.allowlist.length} allowed numbers
              </p>
              <GuideLink page="sipDocs">OpenAI SIP requirements</GuideLink>
            </>
          )}
        </div>
      </div>
      {error && (
        <div role="alert" className="dialog-error">
          {error}
        </div>
      )}
      <div className="actions">
        <span className="settings-footnote">
          {section === "Connections"
            ? "Credential changes apply immediately."
            : "Defaults apply to new calls."}
        </span>
        <button disabled={pending} onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={pending}
          onClick={() => void save()}
        >
          Save settings
        </button>
      </div>
      {confirmGuide && (
        <Dialog
          heading="Save settings before setup?"
          close={() => askToSave(false)}
        >
          <div className="dialog-body">
            <p>
              Your changes will carry over to the setup guide if you save them.
              Credential changes already apply.
            </p>
          </div>
          <div className="actions">
            <button onClick={() => askToSave(false)}>Keep editing</button>
            <button onClick={guide}>Discard changes</button>
            <button className="primary" onClick={() => void save(true)}>
              Save and open
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
