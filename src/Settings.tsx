import {
  AnimatedSidebar,
  AnimatedSidebarFooter,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarProvider,
} from "@/components/motion/animated-sidebar";
import { Button, VoiceChoice, Problem, showSaveSuccess } from "./Controls";
import { useState } from "react";
import { AllowedNumbers } from "./AllowedNumbers";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import {
  BookOpen,
  Cable,
  ChevronRight,
  Gauge,
  Phone,
  PhoneForwarded,
  ScanLine,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Dialog } from "./Common";
import {
  api,
  phone,
  introduction,
  type Config,
  type ProfileSummary,
} from "./model";
import {
  Caller,
  CredentialGuidance,
  Credentials,
  CheckStatus,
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
  ["Allowed numbers", PhoneForwarded],
  ["Diagnostics", ScanLine],
] as const;
type Tab = (typeof tabs)[number][0];
type Shortcut = "setup" | "simulation";
export function Settings({
  config,
  close,
  saved,
  prefs,
  connection,
  profile,
  editProfile,
  guide,
  simulate,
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
  simulate: (p?: Prefs) => void;
  persist: (p: Prefs) => Promise<Prefs>;
}) {
  const [section, choose] = useState<Tab>("Connections");
  const [local, set] = useCarrierConfig(config, connection);
  const [next, write] = useState(prefs);
  const [error, fail] = useState("");
  const [saving, wait] = useState(false);
  const [complete, markSaved] = useState(false);
  const [shortcut, askToSave] = useState<Shortcut | null>(null);
  const edited =
    JSON.stringify(local) !== JSON.stringify(config) ||
    JSON.stringify(next) !== JSON.stringify(prefs);
  const pending = !!connection.pending || saving;
  const patch = (p: Partial<Config>) => set((c) => ({ ...c, ...p }));
  const defaults = (p: Partial<Prefs>) => write((c) => ({ ...c, ...p }));
  function openShortcut(target: Shortcut, p?: Prefs) {
    if (target === "setup") guide();
    else simulate(p);
  }
  function followShortcut(target: Shortcut) {
    if (edited) askToSave(target);
    else openShortcut(target);
  }
  async function save(target?: Shortcut) {
    if (pending) return;
    wait(true);
    fail("");
    try {
      const allowlist = local.allowlist;
      if (local.caller.trim() && !international(local.caller)) {
        choose("Connections");
        throw Error("Enter your caller ID with its country code.");
      }
      if (local.verified && !local.caller.trim()) {
        choose("Connections");
        throw Error("Add the caller ID you verified.");
      }
      if (allowlist.length > 100 || allowlist.some((n) => !international(n))) {
        choose("Allowed numbers");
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
      markSaved(true);
      await showSaveSuccess();
      saved(updated, savedPrefs);
      if (target) openShortcut(target, savedPrefs);
    } catch (e) {
      askToSave(null);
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
      <AnimatedSidebarProvider
        className="preferences"
        open
        openMobile={false}
        style={{ "--sidebar-width": "100%" }}
      >
        <AnimatedSidebar
          className="settings-rail"
          panelClassName="settings-tabs"
          collapsible="none"
          ariaLabel="Preferences"
          role="navigation"
        >
          <AnimatedSidebarMenu hoverClassName="settings-hover-highlight">
            {tabs.map(([tab, Icon]) => (
              <AnimatedSidebarMenuItem key={tab}>
                <AnimatedSidebarMenuButton
                  icon={<Icon />}
                  isActive={section === tab}
                  animateHighlight={false}
                  onSelect={() => {
                    choose(tab);
                    fail("");
                  }}
                >
                  {tab}
                </AnimatedSidebarMenuButton>
              </AnimatedSidebarMenuItem>
            ))}
          </AnimatedSidebarMenu>
          <AnimatedSidebarFooter className="settings-shortcuts">
            <AnimatedSidebarMenuButton
              disabled={pending}
              onSelect={() => followShortcut("setup")}
              icon={<BookOpen />}
              badge={<ChevronRight />}
            >
              Setup guide
            </AnimatedSidebarMenuButton>
            <AnimatedSidebarMenuButton
              disabled={pending}
              onSelect={() => followShortcut("simulation")}
              icon={<Phone />}
              badge={<ChevronRight />}
            >
              Simulate call
            </AnimatedSidebarMenuButton>
          </AnimatedSidebarFooter>
        </AnimatedSidebar>
        <div
          className={`settings-body form-stack${section === "Allowed numbers" ? " settings-allowed-numbers" : ""}`}
          key={section}
        >
          {section === "Connections" && (
            <>
              <CredentialGuidance />
              <div className="form-title">
                <h3>OpenAI</h3>
                <GuideLink page="openaiKeys">API keys</GuideLink>
              </div>
              <Credentials
                service="openai"
                connection={connection}
                showGuidance={false}
              />
              <div className="form-divider" />
              <div className="form-title">
                <h3>Telnyx</h3>
                <GuideLink page="telnyx">Mission Control</GuideLink>
              </div>
              <p className="muted">
                {config.host} · TLS 5061 · SDES-SRTP · Digest
              </p>
              <Credentials
                service="sip"
                connection={connection}
                showGuidance={false}
              />
              <Caller config={local} change={patch} />
            </>
          )}
          {section === "Assistant" && (
            <>
              <Card size="compact" className="assistant-settings-card">
                <CardHeader>
                  <CardTitle as="h3">Public introduction</CardTitle>
                  <CardDescription>
                    People, call screeners and voicemail may hear this greeting.
                  </CardDescription>
                </CardHeader>
                <CardContent className="form-stack">
                  <p className="opening">{introduction(profile.identity)}</p>
                  <ProfileButton open={editProfile} profile={profile} />
                </CardContent>
              </Card>
              <Card size="compact" className="assistant-settings-card">
                <CardContent>
                  <VoiceChoice
                    label="Default voice"
                    value={next.voice}
                    onChange={(voice) => defaults({ voice })}
                  />
                </CardContent>
              </Card>
              <Card size="compact" className="assistant-settings-card">
                <CardHeader>
                  <CardTitle as="h3">Callbacks and transfers</CardTitle>
                  <CardDescription>
                    Save your phone in your profile and add it to Allowed
                    numbers. Use a number different from your caller ID and the
                    person you’re calling.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="muted">
                    You can approve one automatic handoff when you review a
                    call. Carrier fees may continue after transfer.
                  </p>
                </CardContent>
              </Card>
            </>
          )}
          {section === "Privacy" && (
            <>
              <h3>Audio and transcripts</h3>
              <RecordDefaults prefs={next} change={defaults} />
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
            </>
          )}
          {section === "Allowed numbers" && (
            <AllowedNumbers config={local} change={patch} />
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
                        <Button
                          disabled={pending}
                          onClick={() => void connection.check(service)}
                        >
                          {connection.pending === service + "-check"
                            ? "Checking…"
                            : "Check now"}
                        </Button>
                      ) : (
                        <Button onClick={() => choose("Connections")}>
                          Connections
                          <ChevronRight />
                        </Button>
                      )}
                    </div>
                    <p className={verified ? "safe" : "muted"}>
                      <CheckStatus connection={connection} service={service} />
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
      </AnimatedSidebarProvider>
      {error && <Problem className="dialog-error">{error}</Problem>}
      <div className="actions">
        <span className="settings-footnote">
          {section === "Connections"
            ? "Credential changes apply immediately."
            : "Defaults apply to new calls."}
        </span>
        <Button disabled={pending} onClick={close}>
          Cancel
        </Button>
        <Button
          className="primary"
          disabled={pending}
          pending={pending}
          saved={complete}
          savedText="Settings saved"
          pendingText="Saving…"
          onClick={() => void save()}
        >
          Save settings
        </Button>
      </div>
      {shortcut && (
        <Dialog
          heading={
            shortcut === "setup"
              ? "Save settings before setup?"
              : "Save settings before simulating?"
          }
          close={() => {
            if (!pending) askToSave(null);
          }}
        >
          <div className="dialog-body">
            <p>
              Save your changes or discard them before continuing. Credential
              changes already apply.
            </p>
          </div>
          <div className="actions">
            <Button disabled={pending} onClick={() => askToSave(null)}>
              Keep editing
            </Button>
            <Button disabled={pending} onClick={() => openShortcut(shortcut)}>
              Discard changes
            </Button>
            <Button
              className="primary"
              disabled={pending}
              pending={pending}
              pendingText="Saving…"
              saved={complete}
              savedText="Settings saved"
              onClick={() => void save(shortcut)}
            >
              Save and open
            </Button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
