import { SharedLayoutBg } from "@/components/motion/shared-layout-bg";
import { Loader } from "@/components/motion/loader";
import { Button, Problem } from "./Controls";
import { lazy, Suspense, useState, useEffect, useRef } from "react";
import {
  Monitor as ConsoleIcon,
  History as HistoryIcon,
  Settings as Gear,
  UserRound,
} from "lucide-react";
import {
  api,
  busy,
  defaults,
  defaultProfile,
  initial,
  native,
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
import { Wordmark } from "./Common";
import {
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
import { scenarioDraft, scenarioFor, type Scenario } from "./recap";
import { Guide } from "./Guide";

// Keep the active call console and its safety controls in the entry bundle.
const History = lazy(() =>
  import("./History").then(({ History }) => ({ default: History })),
);
const Summary = lazy(() =>
  import("./CallSummary").then(({ Summary }) => ({ default: Summary })),
);

export default function App() {
  const [prefs, setPrefs] = useState<Prefs>(firstRun);
  const [guide, showGuide] = useState<Step | null>(null);
  const guideDefaults = useRef<Prefs>(firstRun);
  const pausedDraft = useRef<{ draft: Draft; prefs: Prefs } | null>(null);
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
    [detail, showDetail] = useState<{
      row: Row;
      lines: Line[];
      requestSave?: boolean;
    } | null>(null);
  const [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [ready, setReady] = useState(false);
  const inFlight = useRef(false);
  const active = busy(call);
  useEffect(() => {
    // The monitor moves above the composer in a one-column window.
    if (active && window.matchMedia("(max-width: 880px)").matches) {
      window.scrollTo(0, 0);
    }
  }, [active]);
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
        objective:
          scenarioDraft(scenarioFor(c, c.lines) ?? "conversation").objective ??
          "",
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
      if (current) {
        restore(current);
        if (!busy(current) && scenarioFor(current, current.lines))
          showDetail({ row: current, lines: current.lines });
      } else change(newDraft(native, p));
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
  async function allow(patch: Pick<Config, "allowlist" | "allowlistNames">) {
    if (call || pending || !draft.live)
      throw new Error("Finish the current action first.");
    fail("");
    const saved = await api<Config>("configure", {
      config: { ...config, ...patch },
    });
    configure(saved);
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
    if (active || pending || inFlight.current) return false;
    wait(true);
    const done = await attempt(async () => {
      await api("discard");
      update(null);
      change(next ?? { ...newDraft(draft.live, prefs), voice: draft.voice });
      showDetail(null);
    });
    wait(false);
    return done;
  }
  async function simulate(p = prefs) {
    if (pending || active || inFlight.current) return;
    if (draft.live || call) {
      const paused = draft.live && !call ? { draft, prefs } : null;
      if (!(await reset(newDraft(false, p)))) {
        showSettings(false);
        return;
      }
      if (draft.live) pausedDraft.current = paused;
    }
    showSettings(false);
    showHistory(false);
  }
  async function exitSimulation() {
    const paused = pausedDraft.current;
    const next = paused
      ? withNewDefaults(paused.draft, paused.prefs, prefs)
      : newDraft(true, prefs);
    if (await reset(next)) pausedDraft.current = null;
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
      change({ ...review.draft, ...(!c.live ? scenarioDraft(scenario) : {}) });
    });
    wait(false);
    inFlight.current = false;
  }
  function open(row: Row, requestSave = false) {
    attempt(async () =>
      showDetail({
        row,
        requestSave,
        lines:
          row.id === call?.id
            ? call.lines
            : row.saved
              ? // A damaged text entry must not prevent replay of separate audio.
                await api<Line[]>("transcript", { id: row.id }).catch(() => [])
              : [],
      }),
    );
  }
  async function previewExample(scenario: Scenario) {
    const c = await api<Call>("example_summary", { scenario });
    update(c);
    change({ ...initial(false), ...scenarioDraft(scenario) });
    showDetail({ row: c, lines: c.lines });
    refresh((n) => n + 1);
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
        {!error && (
          <Loader variant="bars" size={20} label="Opening Switchboard" />
        )}
        {error && (
          <>
            <Problem>{error}</Problem>
            <Button onClick={load}>Try again</Button>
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
          <Problem className="toast-error" dismiss={() => fail("")}>
            {error}
          </Problem>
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
        <nav aria-label="Workspace">
          <SharedLayoutBg
            inset={0}
            className="workspace-tabs flex-row"
            pillClassName="nav-hover"
          >
            <Button
              className={!history ? "selected" : ""}
              aria-current={!history ? "page" : undefined}
              onClick={() => showHistory(false)}
            >
              <ConsoleIcon />
              Console
            </Button>
            <Button
              disabled={blocked}
              className={history ? "selected" : ""}
              aria-current={history ? "page" : undefined}
              onClick={() => showHistory(true)}
            >
              <HistoryIcon />
              History
            </Button>
            <Button disabled={blocked} onClick={edit}>
              <UserRound />
              Profile
            </Button>
          </SharedLayoutBg>
        </nav>
        <Button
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
        </Button>
      </header>
      {error && !review && (
        <Problem className="error" dismiss={() => fail("")}>
          {error}
        </Problem>
      )}
      {history ? (
        <Suspense
          fallback={
            <div className="history-loading">
              <Loader variant="bars" label="Opening history" size={22} />
            </div>
          }
        >
          <History
            version={version}
            open={open}
            currentId={call?.lines.length ? call.id : undefined}
          />
        </Suspense>
      ) : (
        <div className="workspace" data-active={active || undefined}>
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
            exitSimulation={native && !draft.live ? exitSimulation : undefined}
          />
          <Monitor
            call={call}
            draft={draft}
            screeningSeconds={config.screeningSeconds ?? 90}
            allowlist={config.allowlist.filter((n) => n !== config.caller)}
            send={send}
            summary={() => call && open(call)}
            save={() => call && open(call, true)}
          />
        </div>
      )}
      {review && (
        <ReviewDialog
          review={review}
          autoRecap={prefs.autoRecap}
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
          simulate={simulate}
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
        <Suspense fallback={null}>
          <Summary
            key={detail.row.id}
            {...detail}
            previewExample={
              call?.id === detail.row.id && !call.live
                ? previewExample
                : undefined
            }
            close={() => showDetail(null)}
            changed={changed}
            setup={!detail.row.live ? () => resume() : undefined}
            save={call?.id === detail.row.id ? save : undefined}
          />
        </Suspense>
      )}
    </div>
  );
}
