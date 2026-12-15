import {
  Fragment,
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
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
  Copy,
  CornerDownRight,
  Hash,
  Info,
  MapPin,
  Monitor,
  PawPrint,
  Phone,
  PhoneIncoming,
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
    <button
      className="icon copy-fact"
      aria-label={"Copy " + label}
      title={status || "Copy " + label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("Copied");
        } catch {
          set("Select text to copy");
        }
      }}
    >
      {status === "Copied" ? <Check /> : <Copy />}
      {status && <span role="status">{status}</span>}
    </button>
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
    <button
      className="stamp"
      aria-current={current ? "true" : undefined}
      aria-controls={"utterance-" + h.line}
      onClick={() => jump(h)}
      aria-label={"Show " + h.label + " at " + at}
    >
      <time>{at}</time>
      <ArrowUpRight aria-hidden="true" />
    </button>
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
  const tasks = others.filter((h) => h.kind === "task");
  const rest = [...others.filter((h) => h.kind !== "task"), ...tasks];
  const good = /^applied|^confirmed|^completed|^booked\b/i.test(first.status);
  return (
    <div className="facts">
      <div className={"key-fact " + first.kind}>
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
      </div>
      {rest.map((item, i) => {
        const DetailIcon = glyph(item);
        const numbered = item.kind === "task" && tasks.length > 1;
        return (
          <Fragment key={i}>
            {numbered && item === tasks[0] && (
              <div className="fact-heading">
                <CornerDownRight />
                Next steps
              </div>
            )}
            <div className={"minor-fact" + (numbered ? " numbered" : "")}>
              {numbered ? (
                <span className="task-index">{tasks.indexOf(item) + 1}</span>
              ) : (
                <DetailIcon />
              )}
              <div>
                {!numbered && <h4>{item.label}</h4>}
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
          </Fragment>
        );
      })}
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
function follows(previous: Line | undefined, next: Line | undefined) {
  return (
    previous &&
    next &&
    previous.role === next.role &&
    next.role !== "Operator" &&
    next.ms - previous.ms <= 10000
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
}: {
  lines: Line[];
  name: string;
  selected?: Highlight;
  search: string;
  setSearch: (search: string) => void;
  version: number;
  tab: string;
  openTab: (tab: "thread") => void;
}) {
  const [hit, setHit] = useState(0);
  const matches = useMemo(() => findMatches(lines, search), [lines, search]);
  const reduced = useReducedMotion();
  const messages = useRef<HTMLDivElement>(null);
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
    const match = parent?.children[active] as HTMLElement | undefined;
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
          <input
            ref={input}
            type="text"
            aria-label="Find in call"
            aria-keyshortcuts="Control+f Meta+f"
            placeholder="Find in call"
            autoComplete="off"
            spellCheck="false"
            value={search}
            onChange={(e) => {
              setHit(0);
              setSearch(e.target.value);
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
              <button
                className="icon"
                disabled={!matches.length}
                aria-label="Previous match"
                onClick={() => step(-1)}
              >
                <ChevronUp />
              </button>
              <button
                className="icon"
                disabled={!matches.length}
                aria-label="Next match"
                onClick={() => step(1)}
              >
                <ChevronDown />
              </button>
              <button
                className="icon"
                aria-label="Clear search"
                onClick={() => {
                  setSearch("");
                  setHit(0);
                  input.current?.focus();
                }}
              >
                <X />
              </button>
            </>
          )}
        </div>
      </div>
      <div
        className="thread-list"
        ref={messages}
        role="region"
        tabIndex={0}
        aria-label="Conversation messages"
      >
        {lines.map((l, i) => (
          <div
            key={i}
            id={"utterance-" + i}
            data-continuation={follows(lines[i - 1], l) || undefined}
            className={
              "message from-" + l.role + (active === i ? " located" : "")
            }
            aria-current={active === i ? "true" : undefined}
          >
            <div className="speaker">
              <strong>
                {l.role === "Remote"
                  ? name || "Remote"
                  : l.role === "Operator"
                    ? "Your instruction"
                    : "Assistant"}
              </strong>
              <time>{time(l.ms)}</time>
            </div>
            <div className="bubble">
              {l.role !== "Operator" && !follows(l, lines[i + 1]) && (
                <svg
                  className="bubble-tail"
                  aria-hidden="true"
                  viewBox="0 0 18 18"
                >
                  <path d="M7 0C7 9 6 14 0 17.5Q9 18 14.5 13L18 5V0Z" />
                </svg>
              )}
              {marked(
                l.text,
                search.trim() || (active === i ? selected?.quote || "" : ""),
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

type Props = {
  row: Row;
  lines: Line[];
  close: () => void;
  save?: () => Promise<void>;
  changed: () => void;
  setup?: () => void;
  previewExample?: (key: Scenario) => Promise<void>;
};
export function Summary({
  row,
  lines,
  close,
  save,
  changed,
  setup,
  previewExample,
}: Props) {
  const [confirm, set] = useState(""),
    [error, fail] = useState(""),
    [pending, wait] = useState(false);
  const [search, setSearch] = useState("");
  const [choice, select] = useState<{ h: Highlight; version: number }>();
  const [tab, openTab] = useState<"recap" | "thread">("recap");
  const state = useRecap(row, lines);
  const scenario = scenarioFor(row, lines);
  const local = useMemo(() => localRecap(row, lines), [row, lines]);
  const data = state.state === "ready" ? state.data : local;
  const items = data.highlights.filter((h) =>
    lines[h.line]?.text.includes(h.quote),
  );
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
  async function action(kind: string) {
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
    <button className="summary-setup" onClick={setup} disabled={pending}>
      Set up live calls <ArrowUpRight />
    </button>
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
          {badge}
          {swap && (
            <>
              <ChevronDown />
              <select
                aria-label="Switch simulation example"
                value={scenario}
                disabled={pending || !!confirm}
                onChange={async (e) => {
                  const next = e.target.value as Scenario;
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
              >
                {scenarios.map((k) => (
                  <option key={k} value={k}>
                    {example(k)?.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      }
    >
      {lines.length > 0 && (
        <div className="summary-tabs">
          <button
            aria-pressed={tab === "recap"}
            onClick={() => openTab("recap")}
          >
            Highlights
          </button>
          <button
            aria-pressed={tab === "thread"}
            onClick={() => openTab("thread")}
          >
            Transcript
          </button>
        </div>
      )}
      {uncertain && (
        <div className="resolve-box" role="alert">
          <p>
            Check your carrier immediately. New live calls are blocked until
            this session is resolved.
          </p>
          <div>
            {row.session && (
              <button disabled={pending} onClick={() => action("stop")}>
                {confirm === "stop" ? "Confirm hang-up" : "Request hang-up"}
              </button>
            )}
            <button disabled={pending} onClick={() => action("manual")}>
              {confirm === "manual"
                ? "Confirm resolution"
                : "I verified the call ended"}
            </button>
          </div>
        </div>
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
          {showStatus && (
            <div
              className={
                uncertain || row.phase === "failed" ? "danger" : "muted"
              }
            >
              {status}
            </div>
          )}
          {transfer && <p className="warning">Transfer · {transfer}</p>}
          {state.state === "pending" && (
            <p className="muted" role="status">
              Preparing AI recap…
            </p>
          )}
          {state.state === "unavailable" && (
            <p className="muted" role="status">
              {state.message}
            </p>
          )}
          {state.state === "ready" && (
            <div className="ai-recap">
              <h4>AI recap</h4>
              <p>{state.data.summary}</p>
            </div>
          )}
          {items.length > 0 ? (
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
                <dd>{row.recording ? "Requested" : "Off"}</dd>
              </div>
            </dl>
            <details
              className="session-info"
              onToggle={(e) => {
                if (e.currentTarget.open)
                  e.currentTarget.scrollIntoView({ block: "nearest" });
              }}
            >
              <summary>
                Session details
                <ChevronDown />
              </summary>
              <Pairs
                items={[
                  ["Session", title(row.voice) + " · GPT-Live 1.1"],
                  ["Total elapsed", time(row.elapsed)],
                  ...(!showStatus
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
                    row.recording
                      ? "Requested · Check local tracks"
                      : "Recording off",
                  ],
                  ...(row.session
                    ? [["Session ID", row.session] as [string, string]]
                    : []),
                ]}
              />
              {scenario && setupButton}
            </details>
            {!scenario && setupButton}
          </div>
        </section>
        {lines.length > 0 && (
          <Thread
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
      {(confirm === "delete" || confirm === "save" || error) && (
        <div className="summary-confirm" role="alert">
          {error ||
            (confirm === "save"
              ? native
                ? "I have consent to save this transcript, including my instructions and any recap, on this device."
                : "Keep the transcript in this browser preview? Reloading clears it."
              : native
                ? "Permanently delete this call, saved transcript, recap and local recordings?"
                : "Delete this simulation and transcript from the preview?")}
          <button
            disabled={pending}
            onClick={() => {
              set("");
              fail("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
      <div className="actions">
        {!uncertain && (
          <button
            disabled={pending}
            className="danger delete-call"
            onClick={() => action("delete")}
          >
            <Trash2 />
            {confirm === "delete" ? "Confirm deletion" : "Delete"}
          </button>
        )}
        <span className="storage-label muted" role="status">
          {row.saved
            ? native
              ? "Saved locally"
              : "Saved until reload"
            : lines.length
              ? "In memory only"
              : "Not stored"}
        </span>
        {save && !!lines.length && !row.saved && (
          <button disabled={pending} onClick={() => action("save")}>
            <Save />
            {confirm === "save" ? "Approve and save" : "Save transcript"}
          </button>
        )}
        <button className="primary" disabled={pending} onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
