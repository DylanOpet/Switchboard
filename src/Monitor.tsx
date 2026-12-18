import { Button, Field, Choice } from "./Controls";
import { memo, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  Square,
  Check,
  ArrowRightLeft,
  PhoneOff,
  Phone,
  Grip,
  MessagesSquare,
  X,
  Save,
  FileText,
  LockKeyhole,
  PhoneForwarded,
  Voicemail,
  StickyNote,
  Zap,
} from "lucide-react";
import {
  busy,
  time,
  money,
  title,
  phone,
  fieldLabels,
  type Call,
  type Draft,
} from "./model";
import { Lines, TurnActivity } from "./Transcript";
import {
  isAutomated,
  isScreening,
  isMailbox,
  pickupLabels,
  voicemailReport,
} from "./voicemail";
import { PromptInput } from "@/components/agents/prompt-input";
import { ThinkingShimmer } from "@/components/agents/loading-states/thinking-shimmer";
import { Loader } from "@/components/motion/loader";
import {
  DynamicIsland,
  DynamicIslandView,
} from "@/components/motion/dynamic-island";
import { ExpandableActionBar } from "@/components/motion/expandable-action-bar";
import { DigitSwap } from "@/components/motion/digit-swap";
import { Switch } from "@/components/motion/switch";
import { Tooltip } from "@/components/motion/tooltip";
import { useDismiss } from "@/lib/hooks/use-dismiss";

// The desktop and simulator both emit up to 158 samples, 160 ms apart.
const sampleMs = 160;
const spanMs = 157 * sampleMs;
const tickMs = 5000;
function Scope({ call }: { call: Call | null }) {
  const values = call?.levels ?? [];
  const elapsed = call?.elapsed ?? 0;
  const latest = Math.floor(elapsed / sampleMs) * sampleMs;
  const start = Math.max(0, latest - spanMs);
  const ticks: number[] = [];
  for (
    let ms = Math.ceil(start / tickMs) * tickMs;
    ms <= start + spanMs;
    ms += tickMs
  )
    ticks.push(ms);
  const position = (ms: number) => ((ms - start) / spanMs) * 100 + "%";
  return (
    <div
      className="scope"
      role="img"
      aria-label="Assistant and remote audio levels over the last 25 seconds"
    >
      {["Assistant", "Remote"].map((role, index) => (
        <div className={"lane " + role} key={role}>
          <span>{role}</span>
          <svg
            preserveAspectRatio="none"
            viewBox="0 0 942 100"
            aria-hidden="true"
          >
            <path
              d="M0 50H942"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeDasharray="1 5"
              opacity=".42"
            />
            <path
              d={values
                .map((v, i) =>
                  v[index] > 1
                    ? "M" +
                      i * 6 +
                      " " +
                      (50 - v[index] * 0.43) +
                      "v" +
                      v[index] * 0.86
                    : "",
                )
                .join(" ")}
              stroke="currentColor"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ))}
      <div className="scale">
        {ticks.map((ms) => (
          <span
            key={ms}
            style={{ left: position(ms) }}
            data-minor={ms % 10000 !== 0 || undefined}
          >
            {time(ms)}
          </span>
        ))}
        {call && busy(call) && <i style={{ left: position(latest) }} />}
      </div>
    </div>
  );
}
type Send = (kind: string, value?: string) => Promise<boolean>;
const handoffStatus = {
  ready: "",
  checking: "Checking their reply…",
  needsReview: "Check their reply",
  sending: "Requesting transfer…",
  submitted: "Sent to carrier · Answer unknown",
  rejected: "Transfer declined",
  unknown: "Transfer unconfirmed",
};
function Tools({
  call,
  send,
  settings,
}: {
  call: Call | null;
  send: Send;
  settings: string[];
}) {
  const [open, set] = useState(""),
    [target, choose] = useState(""),
    [sharing, share] = useState(false),
    [verify, check] = useState(false);
  const on = call?.phase === "connected";
  const handoff = call?.handoff;
  const stage = handoff?.stage ?? "ready";
  const automated = isAutomated(call?.pickup);
  const canTransfer =
    !automated &&
    !call?.transfer &&
    ["ready", "checking", "needsReview"].includes(stage);
  const canShare =
    call?.live &&
    !automated &&
    !call.transfer &&
    (canTransfer || stage === "rejected") &&
    call.detailOptions.length > 0;
  const heading =
    open === "keys"
      ? "Keypad"
      : open === "detail"
        ? "Share a detail"
        : "Transfer call";
  const container = useRef<HTMLDivElement>(null);
  function closePanel() {
    container.current
      ?.querySelector<HTMLButtonElement>('.tool-bar [aria-expanded="true"]')
      ?.focus({ preventScroll: true });
    set("");
  }
  // Keep End call available on the first click, including while a menu is up.
  useDismiss(
    !!open,
    (reason) => {
      if (reason === "escape") closePanel();
      else set("");
    },
    container,
  );
  useEffect(() => {
    if (open)
      container.current
        ?.querySelector<HTMLButtonElement>(".popup button.icon")
        ?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (
      !on ||
      (open === "keys" && isMailbox(call?.pickup)) ||
      (open === "transfer" && !canTransfer) ||
      (open === "detail" && !canShare)
    )
      set("");
  }, [on, open, canTransfer, canShare, call?.pickup]);
  return (
    <>
      <div className="tools flex items-center gap-3" ref={container}>
        <ExpandableActionBar
          className="tool-bar"
          classNames={{
            track: "tool-controls",
            item: "tool-action",
            label: "tool-label",
            icon: "tool-symbol",
          }}
          size="sm"
          expanded
          activeId={open}
          items={[
            {
              id: "keys",
              label: "Keypad",
              icon: <Grip />,
              disabled: !on || isMailbox(call?.pickup),
            },
            {
              id: "transfer",
              label: "Transfer",
              icon: <ArrowRightLeft />,
              disabled: !on || !canTransfer,
            },
            ...(canShare
              ? [
                  {
                    id: "detail",
                    label: "Details",
                    icon: <LockKeyhole />,
                    disabled: !on || sharing,
                  },
                ]
              : []),
          ].map((item) => ({
            ...item,
            expanded: open === item.id,
            controls: open === item.id ? "call-tool-panel" : undefined,
          }))}
          onAction={({ id }) => {
            set(open === id ? "" : id);
            check(false);
            choose(id === "transfer" && !call?.live ? "+14155550188" : "");
          }}
        />
        <Button
          className="end ml-auto"
          disabled={!busy(call) || call?.phase === "ending"}
          onClick={() => send("hangup")}
        >
          <PhoneOff />
          {call?.phase === "ending" ? "Ending…" : "End call"}
        </Button>
        {open && (
          <motion.div
            id="call-tool-panel"
            key={open}
            className="popup"
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            role="region"
            aria-label={open === "keys" ? "DTMF keypad" : heading}
          >
            <div className="flex items-center justify-between">
              <h3>{heading}</h3>
              <Button className="icon" aria-label="Close" onClick={closePanel}>
                <X />
              </Button>
            </div>
            {open === "keys" ? (
              <div className="keys">
                {"123456789*0#".split("").map((k) => (
                  <Button key={k} onClick={() => send("tone", k)}>
                    {k}
                  </Button>
                ))}
              </div>
            ) : open === "detail" ? (
              <div className="transfer">
                <Choice
                  label="Verification detail"
                  value={target}
                  onChange={choose}
                  options={[
                    { value: "", label: "Choose a saved detail" },
                    ...(call?.detailOptions ?? []).map((f) => ({
                      value: f,
                      label: fieldLabels[f],
                    })),
                  ]}
                />
                <p>
                  Only send this if the intended person asked for it. OpenAI
                  receives the value for the rest of this call. If spoken, it
                  can appear in the transcript.
                </p>
                <Button
                  className="primary w-full"
                  disabled={!target || !on || !canShare || sharing}
                  onClick={async () => {
                    share(true);
                    if (await send("detail", target)) set("");
                    share(false);
                  }}
                >
                  Send selected detail
                </Button>
              </div>
            ) : (
              <div className="transfer">
                {call?.live ? (
                  <Choice
                    label="Transfer destination"
                    value={target}
                    onChange={(next) => {
                      choose(next);
                      check(false);
                    }}
                    options={[
                      { value: "", label: "Choose allowed number" },
                      ...(handoff?.suffix
                        ? [
                            {
                              value: "me",
                              label: "My phone · •••• " + handoff.suffix,
                            },
                          ]
                        : []),
                      ...settings
                        .filter((n) => n !== call.destination)
                        .map((n) => ({ value: n, label: phone(n) })),
                    ]}
                  />
                ) : (
                  <Field
                    type="tel"
                    value={target}
                    aria-label="Transfer destination"
                    onChange={(next) => {
                      choose(next);
                      check(false);
                    }}
                  />
                )}
                <p>
                  {call?.live
                    ? "The carrier controls completion and billing. Local limits cannot stop a transferred call. Local recording stops when the transfer starts."
                    : "This transfer is simulated."}
                </p>
                <Button
                  className="primary w-full"
                  disabled={!target || !canTransfer || !on || sharing}
                  onClick={async () => {
                    if (!verify) {
                      check(true);
                      return;
                    }
                    share(true);
                    if (
                      await (target === "me"
                        ? send("handoff")
                        : send("transfer", target))
                    )
                      set("");
                    share(false);
                  }}
                >
                  {verify ? "Confirm transfer" : "Review transfer"}
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </div>
      {on && call.live && handoff && !automated && (
        <div className="handoff-line" data-stage={stage}>
          <span role="status">
            {handoffStatus[stage] ||
              (handoff.automatic ? "Auto handoff on" : "Direct verification")}
          </span>
          {canTransfer && handoff.suffix && (
            <Button
              onClick={() => {
                choose("me");
                check(true);
                set("transfer");
              }}
              aria-expanded={open === "transfer" && target === "me"}
            >
              <PhoneForwarded />
              Transfer to me · {handoff.suffix}
            </Button>
          )}
          <Tooltip
            content="Ask them to call the personal number on file. This also turns off automatic handoff."
            side="bottom"
          >
            <Button
              disabled={stage === "sending" || sharing}
              onClick={async () => {
                share(true);
                await send("callback");
                share(false);
              }}
            >
              Offer callback
            </Button>
          </Tooltip>
        </div>
      )}
    </>
  );
}

const Waiting = memo(function Waiting({
  call,
  live,
}: {
  call: Call | null;
  live: boolean;
}) {
  const active = busy(call);
  const message =
    call?.phase === "dialing"
      ? "Dialing…"
      : call?.phase === "ringing"
        ? "Waiting for an answer…"
        : call?.phase === "ending"
          ? "Ending call…"
          : "Waiting for speech…";
  return (
    <div className="empty empty-transcript flex-1">
      <div aria-hidden="true" className="call-waiting-symbol">
        {active ? (
          <Loader variant="dot-matrix" size={44} className="text-inherit" />
        ) : call ? (
          <MessagesSquare size={30} />
        ) : (
          <Phone size={30} />
        )}
      </div>
      <h3>
        {active ? (
          <ThinkingShimmer>{message}</ThinkingShimmer>
        ) : call ? (
          "No speech captured"
        ) : (
          "Waiting for a call"
        )}
      </h3>
      <p>
        {call && !active
          ? "Review the session details in the call summary."
          : live
            ? "Live dialogue appears here after pickup."
            : "Your simulation will appear here. No calls are placed."}
      </p>
    </div>
  );
});

// Speech bins are observations, not model state. Avoid suggesting that the
// assistant is thinking or that a transfer succeeded without an event.
function waitingFor(call: Call) {
  if (call.phase !== "connected" || call.transfer || !call.lines.length) return;
  if (isAutomated(call.pickup) || call.pickup === "hold") return;
  if (call.handoff?.stage === "checking") return "Checking their reply…";
  if (call.handoff?.stage === "sending") return "Requesting transfer…";
  if (call.handoff?.stage === "submitted" || call.handoff?.stage === "unknown")
    return;
  const recent = call.levels.slice(-4);
  if (
    recent.length !== 4 ||
    recent.some(([assistant, remote]) => assistant > 1 || remote > 1)
  )
    return;
  let index = call.lines.length - 1;
  while (index >= 0 && call.lines[index].role === "Context") index--;
  const last = call.lines[index]?.role;
  return last === "Operator"
    ? "Waiting for speech…"
    : last === "Remote"
      ? "Waiting for the assistant…"
      : "Waiting for a reply…";
}

const phases = [
  "ready",
  "dialing",
  "ringing",
  "connected",
  "ending",
  "ended",
  "failed",
  "uncertain",
];

export function Monitor({
  call,
  draft,
  screeningSeconds,
  allowlist,
  send,
  summary,
  save,
}: {
  call: Call | null;
  draft: Draft;
  screeningSeconds: number;
  allowlist: string[];
  send: Send;
  summary: () => void;
  save: () => void;
}) {
  const [auto, setAuto] = useState(true);
  const on = call?.phase === "connected",
    done = call && !busy(call);
  const phase = call?.phase ?? "ready";
  const report = done ? voicemailReport(call, call.lines) : undefined;
  const label =
    call?.destination ||
    (draft.live && /\p{L}/u.test(draft.destination) ? "" : draft.destination);
  useEffect(() => {
    setAuto(true);
  }, [call?.id]);
  return (
    <main>
      <div className="readout flex items-center">
        <DynamicIsland view={phase} className={"phase " + phase}>
          {phases.map((state) => (
            <DynamicIslandView className="phase-label" key={state} id={state}>
              <i aria-hidden="true" />
              <span>
                {state === "connected"
                  ? pickupLabels[call?.pickup ?? "unknown"]
                  : title(state)}
              </span>
            </DynamicIslandView>
          ))}
        </DynamicIsland>
        <span className="dest">{phone(label) || "No destination"}</span>
        <time className="ml-auto">
          <DigitSwap
            value={time(call?.elapsed ?? 0)}
            duration={0.24}
            stagger={0}
          />
        </time>
        {draft.live && (
          <span className="estimate">{money(call?.estimate ?? 0)} est.</span>
        )}
      </div>
      <Scope call={call} />
      {done ? (
        <div className="tools flex gap-3 items-center">
          <Button onClick={summary}>
            <FileText />
            Call summary
          </Button>
          {call.saved ? (
            <span className="transcript-saved ml-auto muted" role="status">
              <Check aria-hidden="true" />
              Transcript saved
            </span>
          ) : (
            <Button
              className="ml-auto"
              onClick={save}
              disabled={!call.lines.length}
            >
              <Save /> Save transcript
            </Button>
          )}
        </div>
      ) : (
        <Tools call={call} send={send} settings={allowlist} />
      )}
      {on && isAutomated(call.pickup) && (
        <PickupStatus
          key={`pickup-${call.id}`}
          call={call}
          timeout={screeningSeconds}
          send={send}
        />
      )}
      {(done && !call.live && call.reason === "Simulation complete"
        ? /recording|database/i.test(call.notice)
        : call?.notice || done || call?.capturing) && (
        <div
          className={
            "notice " +
            (call?.phase === "uncertain" || call?.phase === "failed"
              ? "danger"
              : "")
          }
        >
          {call?.capturing && busy(call) && (
            <Button
              className="stop-recording danger"
              onClick={() => send("stopRecording")}
            >
              <Square fill="currentColor" /> Stop recording
            </Button>
          )}
          {done ? (
            <>
              {report?.warning && (
                <strong className="warning">{report.title} · </strong>
              )}
              {report &&
              !report.warning &&
              call.phase === "ended" &&
              call.reason === "Voicemail review menu reached"
                ? report.title + " · Delivery unconfirmed"
                : call.reason}{" "}
              {/recording|database/i.test(call.notice) ? call.notice : ""}
            </>
          ) : (
            call?.notice
          )}
        </div>
      )}
      <div className="transcript-head flex justify-between items-center">
        <h2>Transcript</h2>
        <TurnActivity text={call ? waitingFor(call) : undefined} />
        <Switch
          className="auto-scroll"
          label="Auto-scroll"
          checked={auto}
          onCheckedChange={setAuto}
        />
      </div>
      {call?.lines.length ? (
        <Lines lines={call.lines} scroll={auto} />
      ) : (
        <Waiting call={call} live={draft.live} />
      )}
      <Guidance
        key={call?.id ?? "idle"}
        on={on && !isMailbox(call?.pickup)}
        mailbox={on && isMailbox(call?.pickup)}
        send={send}
      />
    </main>
  );
}

function PickupStatus({
  call,
  timeout,
  send,
}: {
  call: Call;
  timeout: number;
  send: Send;
}) {
  const left = call.screeningRemaining;
  const [requested, setRequested] = useState(false);
  const requesting = useRef(false);
  const screening = isScreening(call.pickup);
  const pending =
    call.pickup === "sendingMessage" ||
    call.pickup === "leavingMessage" ||
    call.pickup === "mailboxMenu";
  const warning = left != null && left <= Math.min(30, Math.floor(timeout / 3));
  const quiet = left != null && timeout - left >= 30;
  const status =
    call.pickup === "phoneMenu"
      ? "Listening for a person or a mailbox"
      : call.pickup === "mailboxMenu"
        ? "Recording window closed"
        : call.pickup === "sendingMessage"
          ? "Requesting the approved message"
          : call.pickup === "leavingMessage"
            ? "Assistant speech detected"
            : call.pickup === "voicemail"
              ? "Checking the mailbox greeting"
              : !screening
                ? call.canSendVoicemail
                  ? "Send only if you heard the beep"
                  : "Listening for a voicemail tone"
                : warning
                  ? "No answer · Ending in"
                  : quiet
                    ? "Still waiting · Ending in"
                    : left == null
                      ? "Screening timer off · Regular limits apply"
                      : "Connected · Listening for a person";
  return (
    <div className="pickup-status" data-warning={warning || undefined}>
      <span>
        <span role="status">{status}</span>
        {left != null && (warning || quiet) && (
          <time> {time(left * 1000)}</time>
        )}
      </span>
      {screening && left != null && (
        <Button onClick={() => send("keepWaiting")}>Keep waiting</Button>
      )}
      {call.pickup === "waitingTone" && (
        <Button
          className="send-voicemail"
          disabled={requested || !call.canSendVoicemail}
          onClick={async () => {
            if (requesting.current || !call.canSendVoicemail) return;
            requesting.current = true;
            setRequested(true);
            if (!(await send("sendVoicemail"))) {
              requesting.current = false;
              setRequested(false);
            }
          }}
        >
          <Voicemail aria-hidden="true" /> Send prepared voicemail now
        </Button>
      )}
      {!pending && (
        <Button onClick={() => send("personAnswered")}>Person answered</Button>
      )}
    </div>
  );
}

function Guidance({
  on,
  mailbox,
  send,
}: {
  on: boolean;
  mailbox: boolean;
  send: Send;
}) {
  const [text, write] = useState("");
  const [interrupt, setInterrupt] = useState(false);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const immediate = on && interrupt;
  return (
    <div className="guidance" data-interrupt={immediate || undefined}>
      {on && (
        <div
          className="guidance-mode"
          role="group"
          aria-label="How to guide the assistant"
        >
          <Button
            aria-pressed={!immediate}
            disabled={pending}
            onClick={() => setInterrupt(false)}
          >
            <StickyNote />
            Quiet context
          </Button>
          <Button
            aria-pressed={immediate}
            disabled={pending}
            onClick={() => setInterrupt(true)}
          >
            <Zap />
            Interrupt &amp; instruct
          </Button>
          <span className="muted" id="guidance-hint">
            {immediate
              ? "May interrupt speech. Resets after sending."
              : "Can inform later replies without interrupting."}
          </span>
        </div>
      )}
      <PromptInput
        className="instruction"
        disabled={!on}
        aria-label={immediate ? "Assistant instruction" : "Assistant context"}
        aria-describedby={on ? "guidance-hint" : undefined}
        placeholder={
          mailbox
            ? "Guidance paused during voicemail"
            : immediate
              ? "Give an instruction now…"
              : "Add context without interrupting…"
        }
        labels={
          immediate
            ? { send: "Send instruction", stop: "Sending instruction…" }
            : { send: "Send context", stop: "Sending context…" }
        }
        minRows={1}
        maxRows={3}
        maxLength={500}
        value={text}
        onValueChange={write}
        loading={pending}
        onSubmit={async (value) => {
          if (sending.current || !on) return;
          sending.current = true;
          setPending(true);
          try {
            if (await send(immediate ? "instruct" : "context", value)) {
              write((current) => (current === text ? "" : current));
              setInterrupt(false);
            }
          } finally {
            sending.current = false;
            setPending(false);
          }
        }}
      />
    </div>
  );
}
