import { useState, useEffect, useRef } from "react";
import {
  Monitor as ConsoleIcon,
  History as HistoryIcon,
  Settings as Gear,
  UserRound,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import {
  api,
  busy,
  defaults,
  defaultProfile,
  initial,
  type DetailField,
  type ProfileSummary,
  type Call,
  type Config,
  type Draft,
  type Review,
  type Rehearsal,
  type Row,
  type Line,
} from "./model";
import { Guide, Wordmark } from "./Guide";
import {
  allowedConfig,
  firstRun,
  newDraft,
  useConnections,
  useCarrierConfig,
  withNewDefaults,
  type Prefs,
  type Step,
} from "./setup";
import { Composer, ReviewDialog } from "./Composer";
import { Monitor } from "./Monitor";
import { Settings } from "./Settings";
import { Profile } from "./Profile";
import { Summary, History } from "./History";

export default function App() {
  const [prefs, setPrefs] = useState<Prefs>(firstRun);
  const [guide, showGuide] = useState<Step | null>(null);
  const guideDefaults = useRef<Prefs>(firstRun);
  const connection = useConnections();
  const [draft, change] = useState(initial()),
    [config, configure] = useCarrierConfig(defaults, connection),
    [call, update] = useState<Call | null>(null);
  const [settings, showSettings] = useState(false),
    [profile, setProfile] = useState(defaultProfile),
    [editing, editProfile] = useState(false),
    [history, showHistory] = useState(false),
    [version, refresh] = useState(0);
  const [review, showReview] = useState<Review | null>(null),
    [detail, showDetail] = useState<{ row: Row; lines: Line[] } | null>(null);
  const [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [ready, setReady] = useState(false);
  const inFlight = useRef(false);
  const active = busy(call);
  async function attempt(run: () => Promise<void>) {
    fail("");
    try {
      await run();
      return true;
    } catch (e) {
      fail(String(e));
      return false;
    }
  }
  function restore(c: Call | null) {
    update(c);
    if (c) {
      change({
        ...initial(c.live),
        objective: "",
        destination: c.destination,
        voice: c.voice,
        record: c.recording,
      });
    }
  }
  async function load() {
    await attempt(async () => {
      const [current, config, p] = await Promise.all([
        api<Call | null>("snapshot"),
        api<Config>("settings"),
        api<Prefs>("setup_state"),
      ]);
      configure(config);
      setPrefs(p);
      if (current) restore(current);
      else change(newDraft(false, p));
      if (!p.finished && !current) {
        guideDefaults.current = p;
        showGuide(p.step);
      }
      setReady(true);
      setProfile(await api<ProfileSummary>("assistant_profile"));
    });
  }
  useEffect(() => {
    void load();
  }, []);
  async function persist(p: Prefs) {
    const saved = await api<Prefs>("save_setup", { prefs: p });
    setPrefs(saved);
    return saved;
  }
  function resume(step?: Step) {
    if (active || pending) return;
    showSettings(false);
    showDetail(null);
    showHistory(false);
    fail("");
    guideDefaults.current = prefs;
    showGuide(step ?? (prefs.step === "welcome" ? "assistant" : prefs.step));
    void connection.refresh();
  }
  function edit() {
    if (active || pending) return;
    void attempt(async () => {
      setProfile(await api<ProfileSummary>("assistant_profile"));
      editProfile(true);
    });
  }
  async function leave(p: Prefs, test?: Draft) {
    if (active) return;
    if (test) {
      await api("discard");
      update(null);
      change(test);
      showGuide(null);
      await prepare(test);
    } else {
      if (!call) change(withNewDefaults(draft, guideDefaults.current, p));
      showGuide(null);
    }
  }
  async function runDemo(p: Prefs) {
    if (active || inFlight.current) return;
    inFlight.current = true;
    try {
      if (call) await api("discard");
      const demo = newDraft(false, p);
      const r = await api<Review>("review", { draft: demo });
      if (r.draft.live !== false) throw new Error("Simulation unavailable.");
      const result = await api<Call>("authorize", {
        token: r.token,
        confirmed: true,
        consent: false,
        fields: [],
        autoHandoff: false,
        scenario: "conversation",
      });
      change(demo);
      update(result);
      showGuide(null);
    } finally {
      inFlight.current = false;
    }
  }
  async function allow() {
    if (active || pending || !draft.live) return;
    wait(true);
    await attempt(async () => {
      const saved = await api<Config>("configure", {
        config: allowedConfig(config, draft.destination),
      });
      configure(saved);
    });
    wait(false);
  }
  useEffect(() => {
    if (!active) return;
    let cancel = false;
    let timer: number;
    const poll = async () => {
      try {
        const c = await api<Call | null>("snapshot");
        if (!cancel && c) {
          update(c);
          if (!busy(c)) {
            showDetail({ row: c, lines: c.lines });
            return;
          }
        }
      } catch {
        if (!cancel)
          fail("Monitor unavailable. Try End call and check the carrier.");
      }
      if (!cancel) timer = window.setTimeout(poll, 130);
    };
    poll();
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [active, call?.id]);
  function send(kind: string, value = "") {
    return attempt(async () => {
      await api("control", { kind, value, id: call?.id });
    });
  }
  async function reset(next?: Draft) {
    if (active) return;
    await attempt(async () => {
      await api("discard");
      update(null);
      change(next ?? { ...newDraft(draft.live, prefs), voice: draft.voice });
      showDetail(null);
    });
  }
  function mode(live: boolean) {
    showHistory(false);
    if (live === draft.live || pending || active || inFlight.current) return;
    reset(newDraft(live, prefs));
  }
  async function prepare(target = draft) {
    if (pending || active) return;
    wait(true);
    await attempt(async () =>
      showReview(await api<Review>("review", { draft: target })),
    );
    wait(false);
  }
  async function authorize(
    consent: boolean,
    fields: DetailField[],
    autoHandoff: boolean,
    scenario: Rehearsal,
  ) {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    wait(true);
    await attempt(async () => {
      const c = await api<Call>("authorize", {
        token: review.token,
        confirmed: true,
        consent,
        fields,
        autoHandoff,
        ...(review.draft.live ? {} : { scenario }),
      });
      showReview(null);
      update(c);
      change(review.draft);
    });
    wait(false);
    inFlight.current = false;
  }
  function open(row: Row) {
    attempt(async () =>
      showDetail({
        row,
        lines:
          row.id === call?.id
            ? call.lines
            : row.saved
              ? await api<Line[]>("transcript", { id: row.id })
              : [],
      }),
    );
  }
  async function save() {
    if (!detail) return;
    await api("approve_transcript", { id: detail.row.id });
    const c = await api<Call>("snapshot");
    update(c);
    showDetail({ row: c, lines: c.lines });
    refresh((n) => n + 1);
  }
  function changed() {
    refresh((n) => n + 1);
    attempt(async () => {
      const c = await api<Call | null>("snapshot");
      update(c);
      if (!c) change(newDraft(draft.live, prefs));
    });
  }
  const blocked = active || pending || !ready;
  const profileDialog = editing && (
    <Profile
      profile={profile}
      close={() => editProfile(false)}
      saved={(p) => {
        setProfile(p);
        editProfile(false);
      }}
    />
  );
  if (!ready)
    return (
      <div className="startup">
        <Wordmark />
        {error && (
          <>
            <p role="alert">{error}</p>
            <button onClick={load}>Try again</button>
          </>
        )}
      </div>
    );
  if (guide && !active)
    return (
      <>
        <Guide
          prefs={prefs}
          start={guide}
          profile={profile}
          config={config}
          connection={connection}
          setConfig={configure}
          updateProfile={setProfile}
          editProfile={edit}
          persist={persist}
          leave={leave}
          demo={runDemo}
        />
        {error && (
          <div role="alert" className="toast-error">
            {error}
            <button
              aria-label="Dismiss"
              className="icon"
              onClick={() => fail("")}
            >
              <X />
            </button>
          </div>
        )}
        {profileDialog}
      </>
    );
  return (
    <div className="shell">
      <header className="flex items-center">
        <div className="brand flex items-center">
          <Wordmark />
        </div>
        <nav>
          <button
            className={!history ? "selected" : ""}
            onClick={() => showHistory(false)}
          >
            <ConsoleIcon />
            Console
          </button>
          <button
            disabled={blocked}
            className={history ? "selected" : ""}
            onClick={() => showHistory(true)}
          >
            <HistoryIcon />
            History
          </button>
          <button disabled={blocked} onClick={edit}>
            <UserRound />
            Profile
          </button>
        </nav>
        <div className="modes ml-auto">
          {[false, true].map((live) => (
            <button
              disabled={blocked}
              key={String(live)}
              aria-pressed={live === draft.live}
              onClick={() => mode(live)}
            >
              {live === draft.live && (
                <motion.span layoutId="mode" transition={{ duration: 0.16 }} />
              )}
              <b>{live ? "Live" : "Simulator"}</b>
            </button>
          ))}
        </div>
        <button
          className="prefs"
          aria-label="Settings"
          disabled={blocked}
          onClick={() => {
            fail("");
            showSettings(true);
          }}
        >
          <Gear />
          <span>Settings</span>
        </button>
      </header>
      {error && !review && (
        <div className="error" role="alert">
          {error}
          <button
            className="icon"
            aria-label="Dismiss"
            onClick={() => fail("")}
          >
            <X />
          </button>
        </div>
      )}
      {history ? (
        <History version={version} open={open} />
      ) : (
        <div className="workspace">
          <Composer
            identity={profile.identity}
            draft={draft}
            change={change}
            config={config}
            call={call}
            pending={pending || !ready}
            review={() => void prepare()}
            allow={allow}
            setup={() => resume("openai")}
            reset={() => reset()}
          />
          <Monitor
            call={call}
            draft={draft}
            allowlist={config.allowlist.filter((n) => n !== config.caller)}
            send={send}
            summary={() => call && open(call)}
            save={() => call && open(call)}
          />
        </div>
      )}
      {review && (
        <ReviewDialog
          review={review}
          submit={authorize}
          pending={pending}
          error={error}
          close={() => {
            if (!pending) {
              showReview(null);
              fail("");
            }
          }}
        />
      )}
      {settings && (
        <Settings
          config={config}
          prefs={prefs}
          profile={profile}
          connection={connection}
          persist={persist}
          editProfile={edit}
          guide={() => resume()}
          close={() => showSettings(false)}
          saved={(c, p) => {
            configure(c);
            showSettings(false);
            if (!call) change(withNewDefaults(draft, prefs, p));
          }}
        />
      )}
      {profileDialog}
      {detail && (
        <Summary
          {...detail}
          close={() => showDetail(null)}
          changed={changed}
          setup={!detail.row.live ? () => resume() : undefined}
          save={call?.id === detail.row.id ? save : undefined}
        />
      )}
    </div>
  );
}
