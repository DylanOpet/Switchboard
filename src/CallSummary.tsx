import { Button, Field, Choice, Disclosure, Problem } from "./Controls";
import {
  Alert,
  AlertAction,
  AlertContent,
  AlertIcon,
} from "@/components/motion/alert";
import { TodoList } from "@/components/agents/todo-list";
import { ApprovalCard } from "@/components/agents/approval-card";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Card } from "@/components/motion/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { CopyButton } from "@/components/motion/copy-button";
import { MessageGroup } from "@/components/agents/message";
import { AgentProgress } from "@/components/agents/loading-states/agent-progress";
import { follows, Utterance } from "./Transcript";
import { MessageScroller } from "@/components/agents/message-scroller";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleCheck,
  CircleAlert,
  ClipboardList,
  CornerDownRight,
  Hash,
  Info,
  MapPin,
  Monitor,
  PawPrint,
  Phone,
  PhoneIncoming,
  Play,
  ReceiptText,
  Save,
  Search,
  Signpost,
  Tag,
  Ticket,
  Trash2,
  Voicemail,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  api,
  money,
  native,
  phone,
  time,
  title,
  type Row,
  type Line,
} from "./model";
import { Dialog, Pairs } from "./Common";
import {
  isAutomated,
  isMailbox,
  messageLine,
  voicemailReport,
} from "./voicemail";
import {
  RecordingPlayer,
  useRecording,
  type PlayerHandle,
} from "./RecordingPlayer";
import { durationOf, recordingStatus } from "./recording";
import {
  scenarios,
  scenarioFor,
  example,
  localRecap,
  appointmentDay,
  findMatches,
  type Highlight,
  type RecapState,
  type Scenario,
} from "./recap";

function useRecap(row: Row, lines: Line[]) {
  const [result, set] = useState<RecapState>({ state: "local" });
  useEffect(() => {
    if (!row.live || !lines.length) return;
    let stopped = false,
      timer: number;
    async function check() {
      try {
        const value = await api<RecapState>("call_recap", { id: row.id });
        if (stopped) return;
        set(value);
        if (value.state === "pending") timer = window.setTimeout(check, 350);
      } catch {
        if (!stopped)
          set({
            state: "unavailable",
            message: "Recap unavailable. Showing local highlights.",
          });
      }
    }
    void check();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [row.id, row.live, lines.length]);
  return result;
}

const icons: Record<string, LucideIcon> = {
  appointment: CalendarDays,
  credit: ReceiptText,
  ticket: Ticket,
  price: Tag,
  reference: Hash,
  policy: ClipboardList,
  location: MapPin,
  callback: PhoneIncoming,
  task: CornerDownRight,
  cancellation: CircleAlert,
  voicemail: Voicemail,
  answer: Info,
};
function glyph(item: Highlight) {
  if (item.kind === "policy" && /dog|pet|animal/i.test(item.label))
    return PawPrint;
  if (item.kind === "location" && /entrance/i.test(item.label)) return Signpost;
  return icons[item.kind] ?? Info;
}
function CopyValue({ text, label }: { text: string; label: string }) {
  const [status, set] = useState("");
  useEffect(() => {
    if (status) {
      const t = window.setTimeout(() => set(""), 2000);
      return () => window.clearTimeout(t);
    }
  }, [status]);
  return (
    <span className="fact-clipboard">
      <CopyButton
        value={text}
        showLabel={false}
        className="icon copy-fact"
        labels={{ copy: "Copy " + label }}
        title={status || "Copy " + label}
        onCopy={() => set("Copied")}
        onCopyError={() => set("Select text to copy")}
      />
      {status && <span role="status">{status}</span>}
    </span>
  );
}
function copyable(h: Highlight) {
  return (
    ["ticket", "reference"].includes(h.kind) ||
    (["location", "callback"].includes(h.kind) && /\d/.test(h.value))
  );
}
type Jump = (item: Highlight) => void;
function Stamp({
  h,
  lines,
  jump,
  current,
}: {
  h: Highlight;
  lines: Line[];
  jump: Jump;
  current: boolean;
}) {
  const at = time(lines[h.line].ms);
  return (
    <Button
      className="stamp"
      aria-current={current ? "true" : undefined}
      aria-controls={"utterance-" + h.line}
      onClick={() => jump(h)}
      aria-label={"Show " + h.label + " at " + at}
    >
      <time>{at}</time>
      <ArrowUpRight aria-hidden="true" />
    </Button>
  );
}

function Facts({
  items,
  lines,
  row,
  jump,
  selected,
}: {
  items: Highlight[];
  selected?: Highlight;
  lines: Line[];
  row: Row;
  jump: Jump;
}) {
  const [first, ...others] = items;
  if (!first) return null;
  const Icon = glyph(first);
  const day =
    first.kind === "appointment"
      ? appointmentDay(row.started, first.quote)
      : null;
  const tasks = items.filter((h) => h.kind === "task");
  const rest = others.filter((h) => h.kind !== "task");
  const good = /^applied|^confirmed|^completed|^booked\b/i.test(first.status);
  return (
    <div className="facts">
      {first.kind !== "task" && (
        <Card className={"key-fact " + first.kind}>
          <div className="fact-symbol" aria-hidden="true">
            {day ? (
              <time>
                <span>
                  {day.toLocaleDateString("en-US", { weekday: "short" })}
                </span>
                <strong>{day.getDate()}</strong>
              </time>
            ) : (
              <Icon strokeWidth={1.55} />
            )}
          </div>
          <div className="fact-copy">
            <div className="fact-label">
              <span>{first.label}</span>
              <Stamp
                h={first}
                lines={lines}
                jump={jump}
                current={first === selected}
              />
            </div>
            <div
              className={
                "fact-main" +
                (first.value.length > 19
                  ? " long"
                  : first.value.length > 10
                    ? " medium"
                    : "")
              }
            >
              <strong>
                {first.kind === "appointment" && !row.live && !day
                  ? "Friday, "
                  : ""}
                {first.value}
              </strong>
              {copyable(first) && (
                <CopyValue text={first.value} label={first.label} />
              )}
            </div>
            {first.status && (
              <div className="fact-status">
                {good ? (
                  <CircleCheck className="safe" />
                ) : ["appointment", "ticket", "cancellation"].includes(
                    first.kind,
                  ) ? (
                  <Circle />
                ) : null}
                {first.status}
              </div>
            )}
          </div>
        </Card>
      )}
      {rest.map((item, i) => {
        const DetailIcon = glyph(item);
        return (
          <div className="minor-fact" key={i}>
            <DetailIcon />
            <div>
              <h4>{item.label}</h4>
              <div className={item.kind === "reference" ? "code-value" : ""}>
                {item.value}
                {copyable(item) && (
                  <CopyValue text={item.value} label={item.label} />
                )}
              </div>
              {item.status && <small className="muted">{item.status}</small>}
            </div>
            <Stamp
              h={item}
              lines={lines}
              jump={jump}
              current={item === selected}
            />
          </div>
        );
      })}
      {tasks.length > 0 && (
        <TodoList
          className="summary-tasks"
          title={tasks.length === 1 ? tasks[0].label : "Next steps"}
          items={tasks.map((item, index) => ({
            id: String(index),
            title: (
              <>
                {item.value}
                {item.status && (
                  <small className="muted block">{item.status}</small>
                )}
              </>
            ),
            detail: (
              <Stamp
                h={item}
                lines={lines}
                jump={jump}
                current={item === selected}
              />
            ),
          }))}
        />
      )}
    </div>
  );
}

function marked(text: string, phrase: string): ReactNode {
  if (!phrase) return text;
  const offset = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (offset < 0) return text;
  return (
    <>
      {text.slice(0, offset)}
      <mark>{text.slice(offset, offset + phrase.length)}</mark>
      {text.slice(offset + phrase.length)}
    </>
  );
}
function Thread({
  lines,
  name,
  selected,
  search,
  setSearch,
  version,
  tab,
  openTab,
  playAt,
  playableMs,
}: {
  lines: Line[];
  name: string;
  selected?: Highlight;
  search: string;
  setSearch: (search: string) => void;
  version: number;
  tab: string;
  openTab: (tab: "thread") => void;
  playAt: (ms: number) => void;
  playableMs: number;
}) {
  const [hit, setHit] = useState(0);
  const matches = useMemo(() => findMatches(lines, search), [lines, search]);
  const reduced = useReducedMotion();
  const messages = useRef<HTMLElement>(null);
  const active = search.trim() ? matches[hit] : selected?.line;
  const input = useRef<HTMLInputElement>(null);
  const step = (inc: number) => {
    if (matches.length) setHit((hit + inc + matches.length) % matches.length);
  };
  useEffect(() => {
    const dialog = messages.current?.closest("dialog");
    const find = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        openTab("thread");
        requestAnimationFrame(() => {
          input.current?.focus();
          input.current?.select();
        });
      }
    };
    dialog?.addEventListener("keydown", find);
    return () => dialog?.removeEventListener("keydown", find);
  }, [openTab]);
  useLayoutEffect(() => {
    // The compact view hides the button that initiated the jump. Move focus
    // into the visible pane before the browser drops it on the document.
    const list = messages.current;
    const highlights = list
      ?.closest(".summary-layout")
      ?.querySelector(".recap-pane");
    if (version && highlights && !highlights.getClientRects().length)
      list?.focus({ preventScroll: true });
  }, [version]);
  useEffect(() => {
    if (active === undefined) return;
    const parent = messages.current;
    const match = parent?.querySelector<HTMLElement>("#utterance-" + active);
    if (!parent || !match) return;
    // Wait until the containing dialog is top-layer and has real dimensions.
    const frame = requestAnimationFrame(() => {
      const box = parent.getBoundingClientRect();
      const turn = match.getBoundingClientRect();
      if (!box.height) return;
      // Center the actual excerpt when a long reply fills the viewport.
      const r =
        turn.height > box.height
          ? (match.querySelector("mark")?.getBoundingClientRect() ?? turn)
          : turn;
      if (r.top < box.top || r.bottom > box.bottom) {
        parent.scrollTo({
          top:
            parent.scrollTop +
            r.top -
            box.top -
            Math.max(0, (box.height - r.height) / 2),
          behavior:
            reduced || (!version && !search.trim()) ? "instant" : "smooth",
        });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active, version, reduced, tab, search, name, selected?.quote]);
  return (
    <section className="thread" aria-label="Transcript">
      <div className="thread-tools">
        <h3>Transcript</h3>
        <div className={"thread-find" + (search ? " searching" : "")}>
          <Search />
          <Field
            ref={input}
            type="text"
            aria-label="Find in call"
            aria-keyshortcuts="Control+f Meta+f"
            placeholder="Find in call"
            autoComplete="off"
            spellCheck="false"
            value={search}
            onChange={(value) => {
              setHit(0);
              setSearch(value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                step(e.shiftKey ? -1 : 1);
              }
              if (e.key === "Escape" && search) {
                e.preventDefault();
                e.stopPropagation();
                setSearch("");
                setHit(0);
              }
            }}
          />
          {!search && (
            <kbd aria-hidden="true">
              {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ F" : "Ctrl F"}
            </kbd>
          )}
          {search && (
            <>
              <span role="status">
                {matches.length
                  ? hit + 1 + " / " + matches.length
                  : "No matches"}
              </span>
              <Button
                className="icon"
                disabled={!matches.length}
                aria-label="Previous match"
                onClick={() => step(-1)}
              >
                <ChevronUp />
              </Button>
              <Button
                className="icon"
                disabled={!matches.length}
                aria-label="Next match"
                onClick={() => step(1)}
              >
                <ChevronDown />
              </Button>
              <Button
                className="icon"
                aria-label="Clear search"
                onClick={() => {
                  setSearch("");
                  setHit(0);
                  input.current?.focus();
                }}
              >
                <X />
              </Button>
            </>
          )}
        </div>
      </div>
      <MessageScroller
        className="summary-scroller"
        viewportClassName="thread-list"
        viewportRef={messages}
        viewportProps={{ tabIndex: 0 }}
        label="Conversation messages"
        followOutput={false}
        navigation="rail"
        navigationLabel="Navigate conversation"
        labels={{
          goToUser: "Go to message {index} of {total}",
          goToAssistant: "Go to message {index} of {total}",
        }}
      >
        <MessageGroup className="summary-turns" spacing="default">
          {lines.map((l, i) => (
            <Utterance
              key={i}
              id={"utterance-" + i}
              role={l.role}
              name={name}
              ms={l.ms}
              playAt={
                l.ms < playableMs &&
                (l.role === "Assistant" || l.role === "Remote")
                  ? playAt
                  : undefined
              }
              continuation={follows(lines[i - 1], l)}
              tail={!follows(l, lines[i + 1])}
              located={active === i}
            >
              {marked(
                l.text,
                search.trim() || (active === i ? selected?.quote || "" : ""),
              )}
            </Utterance>
          ))}
        </MessageGroup>
      </MessageScroller>
    </section>
  );
}

type Props = {
  row: Row;
  lines: Line[];
  close: () => void;
  save?: () => Promise<void>;
  requestSave?: boolean;
  changed: () => void;
  setup?: () => void;
  previewExample?: (key: Scenario) => Promise<void>;
};
export function Summary({
  row,
  lines,
  close,
  save,
  requestSave,
  changed,
  setup,
  previewExample,
}: Props) {
  const [confirm, set] = useState(
      requestSave && save && !row.saved ? "save" : "",
    ),
    [error, fail] = useState(""),
    [pending, wait] = useState(false);
  const [search, setSearch] = useState("");
  const [choice, select] = useState<{ h: Highlight; version: number }>();
  const [tab, openTab] = useState<"recap" | "thread">("recap");
  const state = useRecap(row, lines);
  const scenario = scenarioFor(row, lines);
  const local = useMemo(() => localRecap(row, lines), [row, lines]);
  const data = state.state === "ready" ? state.data : local;
  const { eligible, info } = useRecording(row);
  const player = useRef<PlayerHandle>(null);
  const recording = recordingStatus(row, info);
  const playableMs = info && !confirm ? durationOf(info) : 0;
  const playAt = (ms: number) => player.current?.playAt(Math.max(0, ms - 250));
  const evidence = voicemailReport(row, lines, info?.speech);
  const report =
    eligible &&
    info === undefined &&
    evidence?.warning &&
    row.voicemailStatus !== "incomplete"
      ? {
          title: "Checking voicemail",
          detail: "Checking the local audio for speech after the beep.",
          warning: false,
        }
      : evidence;
  const line = messageLine(row, lines);
  const spokenAt =
    info?.speech?.startMs ?? (line !== undefined ? lines[line]?.ms : undefined);
  const replayAt =
    spokenAt === undefined ? undefined : Math.max(0, spokenAt - 1000);
  const spokenMessage: Highlight | undefined =
    line !== undefined &&
    (isMailbox(row.pickup) || !!report) &&
    lines[line]?.role === "Assistant"
      ? {
          kind: "voicemail",
          label: "voicemail",
          value: lines[line].text,
          line,
          quote: "",
          status: "",
        }
      : undefined;
  const items = spokenMessage
    ? [spokenMessage]
    : data.highlights.filter((h) => lines[h.line]?.text.includes(h.quote));
  // The local result can be replaced by a recap while the sheet is open.
  // Reconcile by quote as several highlights can cite the same message.
  const selected = search.trim()
    ? undefined
    : ((choice &&
        items.find(
          (h) =>
            h.line === choice.h.line &&
            h.quote === choice.h.quote &&
            h.label === choice.h.label,
        )) ??
      items[0]);
  const connected =
    row.connected === null
      ? "No pickup"
      : time(Math.max(0, row.elapsed - row.connected));
  const status = row.reason || title(row.phase);
  const mailbox = isMailbox(row.pickup) || !!report;
  const automated = mailbox || isAutomated(row.pickup);
  const mailboxHint =
    row.pickup !== "leavingMessage" && row.pickup !== "sendingMessage"
      ? "Switchboard didn’t request voicemail playback."
      : /unconfirmed|rejected/i.test(status)
        ? null
        : "The mailbox doesn’t confirm delivery.";
  const showStatus =
    !scenario &&
    state.state !== "ready" &&
    (row.live || status !== "Simulation complete" || !items.length);
  const transfer =
    row.transfer || row.transferResult
      ? !row.live
        ? "Simulated"
        : row.transferResult === "rejected"
          ? "Request declined"
          : row.transferResult === "unknown"
            ? "Outcome unknown · Check carrier"
            : "Requested · Answer unconfirmed"
      : "";
  const uncertain = row.phase === "uncertain";
  const cost = state.state === "ready" ? state.cost : null;
  const noTranscript = row.saved
    ? "Transcript unavailable"
    : row.connected === null
      ? "No pickup observed"
      : "No transcript stored";
  const jump: Jump = (h) => {
    setSearch("");
    select({ h, version: (choice?.version ?? 0) + 1 });
    openTab("thread");
  };
  const approval = confirm === "delete" || confirm === "save" ? confirm : null;
  const footer = useRef<HTMLDivElement>(null);
  const lastApproval = useRef(approval);
  useLayoutEffect(() => {
    // An extra Enter press must never approve a save or delete a call.
    const target = approval ? "reject" : lastApproval.current;
    if (target && !pending) {
      const root = footer.current;
      const control =
        root?.querySelector<HTMLButtonElement>(`[data-action="${target}"]`) ??
        root?.querySelector<HTMLButtonElement>('[data-action="done"]');
      control?.focus({ preventScroll: true });
    }
    lastApproval.current = approval;
  }, [approval, pending]);
  function cancelApproval() {
    set("");
    fail("");
  }
  async function action(kind: string) {
    if (pending) return;
    if (confirm !== kind) {
      set(kind);
      fail("");
      return;
    }
    wait(true);
    fail("");
    try {
      if (kind === "save") await save?.();
      else {
        await api(kind === "delete" ? "remove" : "resolve", {
          id: row.id,
          manual: kind === "manual",
        });
        changed();
        close();
      }
      set("");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  const badge = row.live ? (
    <>
      <Phone />
      Live via Telnyx
    </>
  ) : (
    <>
      <Monitor />
      Simulation
    </>
  );
  const setupButton = setup && (
    <Button className="summary-setup" onClick={setup} disabled={pending}>
      Set up live calls <ArrowUpRight />
    </Button>
  );
  const swap = previewExample && scenario && !row.live;
  return (
    <Dialog
      heading="Call summary"
      close={() => {
        if (!pending) close();
      }}
      styleName={row.live ? "call-summary live-report" : "call-summary"}
      extra={
        <div className="summary-badge">
          {swap ? (
            <Choice<Scenario>
              className="summary-chooser"
              label="Switch simulation example"
              value={scenario}
              compact={badge}
              disabled={pending || !!confirm}
              onChange={async (next) => {
                wait(true);
                fail("");
                try {
                  await previewExample(next);
                } catch (e) {
                  fail(String(e));
                } finally {
                  wait(false);
                }
              }}
              options={scenarios.map((k) => ({
                value: k,
                label: example(k)?.label ?? title(k),
              }))}
            />
          ) : (
            badge
          )}
        </div>
      }
    >
      {lines.length > 0 && (
        <Tabs<"recap" | "thread">
          className="summary-tabs"
          value={tab}
          onValueChange={openTab}
          variant="segment"
        >
          <TabsList aria-label="Call summary views" className="summary-rail">
            <TabsTrigger value="recap">Highlights</TabsTrigger>
            <TabsTrigger value="thread">Transcript</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {uncertain && (
        <Alert
          className="resolve-box"
          variant="warning"
          role="alert"
          contentClassName="resolve-row"
        >
          <AlertIcon />
          <AlertContent>
            Check your carrier immediately. New live calls are blocked until
            this session is resolved.
          </AlertContent>
          <AlertAction>
            {row.session && (
              <Button disabled={pending} onClick={() => action("stop")}>
                {confirm === "stop" ? "Confirm hang-up" : "Request hang-up"}
              </Button>
            )}
            <Button disabled={pending} onClick={() => action("manual")}>
              {confirm === "manual"
                ? "Confirm resolution"
                : "I verified the call ended"}
            </Button>
          </AlertAction>
        </Alert>
      )}
      <div
        className={
          "summary-layout view-" + tab + (lines.length ? "" : " no-lines")
        }
      >
        <section
          className="recap-pane"
          tabIndex={0}
          aria-label="Call highlights"
        >
          <div className="identity">
            <h3>{data.name || phone(row.destination)}</h3>
            {data.name && (
              <div>
                <Phone />
                {phone(row.destination)}
              </div>
            )}
            <p>
              {new Date(row.started).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                ...(new Date(row.started).getFullYear() !==
                new Date().getFullYear()
                  ? { year: "numeric" }
                  : {}),
              })}{" "}
              ·{" "}
              {new Date(row.started).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          </div>
          {automated ? (
            <Card
              className="mail-preview"
              size="compact"
              data-mail-warning={report?.warning || undefined}
            >
              <div className="flex justify-between items-center">
                <h4>
                  {report?.warning ? (
                    <CircleAlert />
                  ) : mailbox ? (
                    <Voicemail />
                  ) : (
                    <Phone />
                  )}
                  {report?.title ??
                    (mailbox
                      ? "Voicemail"
                      : row.pickup === "phoneMenu"
                        ? "Automated greeting"
                        : "Call screening")}
                </h4>
                {spokenMessage && (
                  <Stamp
                    h={spokenMessage}
                    current={!!selected}
                    jump={jump}
                    lines={lines}
                  />
                )}
              </div>
              {report && <p role="status">{report.detail}</p>}
              {replayAt !== undefined &&
                spokenAt !== undefined &&
                spokenAt < playableMs &&
                !!info?.assistantFrames && (
                  <Button
                    className="replay-message"
                    onClick={() => player.current?.playAt(replayAt)}
                  >
                    <Play fill="currentColor" aria-hidden="true" /> Play from{" "}
                    {time(replayAt)}
                  </Button>
                )}
              {spokenMessage &&
                (spokenMessage.value.length > 150 && row.live ? (
                  <Disclosure
                    className="mail-words"
                    title="What the assistant said"
                  >
                    <p className="mail-quote">“{spokenMessage.value}”</p>
                  </Disclosure>
                ) : (
                  <p className="mail-quote">“{spokenMessage.value}”</p>
                ))}
              {(!report || row.phase === "failed" || uncertain) && (
                <p
                  className={
                    uncertain || row.phase === "failed" ? "danger" : undefined
                  }
                >
                  {status}
                </p>
              )}
              {row.live && mailbox && !report && mailboxHint && (
                <small>{mailboxHint}</small>
              )}
              {row.live && !mailbox && (
                <small>
                  {row.pickup === "phoneMenu"
                    ? "No person or mailbox was detected."
                    : "No person was detected after screening."}
                </small>
              )}
            </Card>
          ) : (
            showStatus && (
              <div
                className={
                  uncertain || row.phase === "failed" ? "danger" : "muted"
                }
              >
                {status}
              </div>
            )
          )}
          {transfer && <p className="warning">Transfer · {transfer}</p>}
          {state.state === "pending" && (
            <AgentProgress
              className="recap-progress"
              label="Preparing AI recap…"
            />
          )}
          {state.state === "unavailable" && (
            <p className="muted" role="status">
              {state.message}
            </p>
          )}
          {!automated && state.state === "ready" && (
            <div className="ai-recap">
              <h4>AI recap</h4>
              <p>{state.data.summary}</p>
            </div>
          )}
          {automated ? null : items.length > 0 ? (
            <motion.div
              initial={{ y: 3 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.14 }}
              key={state.state === "ready" ? "ai" : "local"}
            >
              <Facts
                items={items}
                row={row}
                lines={lines}
                jump={jump}
                selected={selected}
              />
            </motion.div>
          ) : (
            <p className="muted">
              {lines.length
                ? "No clear outcome in this conversation."
                : noTranscript}
            </p>
          )}
          <div className="summary-bottom">
            <dl className="call-stats">
              <div>
                <dt>Connected</dt>
                <dd>{connected}</dd>
              </div>
              <div>
                <dt>{row.live ? "Est. cost" : "Cost"}</dt>
                <dd>{row.live ? money(row.estimate + (cost ?? 0)) : "Free"}</dd>
              </div>
              <div>
                <dt>Recording</dt>
                <dd>{recording}</dd>
              </div>
            </dl>
            <Disclosure title="Session details" className="session-info" reveal>
              <Pairs
                items={[
                  ["Session", title(row.voice) + " · GPT-Live 1.1"],
                  ["Total elapsed", time(row.elapsed)],
                  ...(!showStatus || report
                    ? [["Outcome", status] as [string, string]]
                    : []),
                  [
                    "Voice usage",
                    row.live
                      ? row.usage === null
                        ? "Unavailable"
                        : row.usage +
                          " seconds · " +
                          (row.finalized ? "Final" : "Unconfirmed")
                      : "Simulated",
                  ],
                  [
                    "Voice + carrier",
                    row.live
                      ? money(row.estimate) + " est. · Verify both invoices"
                      : "Free simulation",
                  ],
                  ...(state.state === "ready"
                    ? [
                        [
                          "GPT-6 Luna",
                          cost === null
                            ? "Cost unconfirmed"
                            : "$" + cost.toFixed(6) + " est.",
                        ] as [string, string],
                      ]
                    : []),
                  [
                    "Segments",
                    row.assistantTurns +
                      " assistant · " +
                      row.remoteTurns +
                      " remote",
                  ],
                  [
                    "Audio",
                    row.recording && row.live
                      ? info
                        ? info.assistantFrames && info.remoteFrames
                          ? "Assistant and remote"
                          : info.assistantFrames
                            ? "Assistant only"
                            : "Remote only"
                        : recording
                      : "Recording off",
                  ],
                  ...(row.session
                    ? [["Session ID", row.session] as [string, string]]
                    : []),
                ]}
              />
              {scenario && setupButton}
            </Disclosure>
            {!scenario && setupButton}
          </div>
        </section>
        {lines.length > 0 && (
          <Thread
            playAt={playAt}
            playableMs={playableMs}
            lines={lines}
            name={data.name}
            selected={selected}
            search={search}
            setSearch={setSearch}
            version={choice?.version ?? 0}
            tab={tab}
            openTab={openTab}
          />
        )}
      </div>
      {eligible && !approval && (
        <RecordingPlayer ref={player} row={row} info={info} />
      )}
      {!approval && error && (
        <Problem className="dialog-error" dismiss={cancelApproval}>
          {error}
        </Problem>
      )}
      {approval ? (
        <div
          className="summary-approval"
          role="group"
          aria-label={
            approval === "save" ? "Transcript consent" : "Delete call"
          }
          ref={footer}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !pending) {
              event.preventDefault();
              cancelApproval();
            }
          }}
        >
          <ApprovalCard
            className={approval}
            title={
              approval === "save" ? "Save transcript?" : "Delete this call?"
            }
            status={pending ? "submitting" : "pending"}
            description={
              approval === "save"
                ? native
                  ? "I have consent to save this transcript, including my context, instructions and any recap, on this device."
                  : "Keep the transcript in this browser preview? Reloading clears it."
                : native
                  ? "Permanently delete this call, saved transcript, recap and local recordings?"
                  : "Delete this simulation and transcript from the preview?"
            }
            approveLabel={
              approval === "save" ? "Approve and save" : "Confirm deletion"
            }
            labels={{
              reject: "Cancel",
              inputRequired:
                approval === "save"
                  ? native
                    ? "Local only"
                    : "Preview"
                  : "Permanent",
            }}
            onApprove={() => action(approval)}
            onReject={cancelApproval}
          >
            {error && <Problem>{error}</Problem>}
          </ApprovalCard>
        </div>
      ) : (
        <div className="actions" ref={footer}>
          {!uncertain && (
            <Button
              disabled={pending}
              className="danger delete-call"
              data-action="delete"
              onClick={() => action("delete")}
            >
              <Trash2 />
              Delete
            </Button>
          )}
          <span className="storage-label muted" role="status">
            {row.saved && !lines.length ? (
              "Saved transcript unavailable"
            ) : row.saved ? (
              native ? (
                <>
                  <Check aria-hidden="true" /> Transcript saved locally
                </>
              ) : (
                "Saved until reload"
              )
            ) : lines.length ? (
              "In memory only"
            ) : (
              "Transcript not saved"
            )}
          </span>
          {save && !!lines.length && !row.saved && (
            <Button
              data-action="save"
              disabled={pending}
              onClick={() => action("save")}
            >
              <Save /> Save transcript
            </Button>
          )}
          <Button
            className="primary"
            data-action="done"
            disabled={pending}
            onClick={close}
          >
            Done
          </Button>
        </div>
      )}
    </Dialog>
  );
}
