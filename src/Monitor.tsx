import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowUp,
  Square,
  ArrowRightLeft,
  PhoneOff,
  Grip,
  MessagesSquare,
  X,
  Save,
  FileText,
  LockKeyhole,
  PhoneForwarded,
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
import { Lines } from "./Common";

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
  const canTransfer =
    !call?.transfer && ["ready", "checking", "needsReview"].includes(stage);
  const canShare =
    call?.live &&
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
  useEffect(() => {
    function out(e: MouseEvent) {
      if (!container.current?.contains(e.target as Node)) set("");
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") set("");
    }
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  useEffect(() => {
    if (
      !on ||
      (open === "transfer" && !canTransfer) ||
      (open === "detail" && !canShare)
    )
      set("");
  }, [on, open, canTransfer, canShare]);
  return (
    <>
      <div className="tools flex items-center gap-3" ref={container}>
        <button
          disabled={!on}
          aria-expanded={open === "keys"}
          onClick={() => set(open === "keys" ? "" : "keys")}
        >
          <Grip />
          Keypad
        </button>
        <button
          disabled={!on || !canTransfer}
          aria-expanded={open === "transfer"}
          onClick={() => {
            set(open === "transfer" ? "" : "transfer");
            check(false);
            choose(call?.live ? "" : "+14155550188");
          }}
        >
          <ArrowRightLeft />
          Transfer
        </button>
        {canShare && (
          <button
            disabled={!on || sharing}
            aria-expanded={open === "detail"}
            onClick={() => {
              set(open === "detail" ? "" : "detail");
              choose("");
              check(false);
            }}
          >
            <LockKeyhole />
            Details
          </button>
        )}
        <button
          className="end ml-auto"
          disabled={!busy(call) || call?.phase === "ending"}
          onClick={() => send("hangup")}
        >
          <PhoneOff />
          {call?.phase === "ending" ? "Ending…" : "End call"}
        </button>
        {open && (
          <motion.div
            className="popup"
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            role="region"
            aria-label={open === "keys" ? "DTMF keypad" : heading}
          >
            <div className="flex items-center justify-between">
              <h3>{heading}</h3>
              <button
                className="icon"
                aria-label="Close"
                onClick={() => set("")}
              >
                <X />
              </button>
            </div>
            {open === "keys" ? (
              <div className="keys">
                {"123456789*0#".split("").map((k) => (
                  <button key={k} onClick={() => send("tone", k)}>
                    {k}
                  </button>
                ))}
              </div>
            ) : open === "detail" ? (
              <div className="transfer">
                <select
                  aria-label="Verification detail"
                  value={target}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Choose a saved detail</option>
                  {call?.detailOptions.map((f) => (
                    <option key={f} value={f}>
                      {fieldLabels[f]}
                    </option>
                  ))}
                </select>
                <p>
                  Only send this if the intended person asked for it. OpenAI
                  receives the value for the rest of this call. If spoken, it
                  can appear in the transcript.
                </p>
                <button
                  className="primary w-full"
                  disabled={!target || !on || !canShare || sharing}
                  onClick={async () => {
                    share(true);
                    if (await send("detail", target)) set("");
                    share(false);
                  }}
                >
                  Send selected detail
                </button>
              </div>
            ) : (
              <div className="transfer">
                {call?.live ? (
                  <select
                    aria-label="Transfer destination"
                    value={target}
                    onChange={(e) => {
                      choose(e.target.value);
                      check(false);
                    }}
                  >
                    <option value="">Choose allowed number</option>
                    {handoff?.suffix && (
                      <option value="me">
                        My phone · •••• {handoff.suffix}
                      </option>
                    )}
                    {settings
                      .filter((n) => n !== call.destination)
                      .map((n) => (
                        <option key={n} value={n}>
                          {phone(n)}
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    value={target}
                    aria-label="Transfer destination"
                    onChange={(e) => {
                      choose(e.target.value);
                      check(false);
                    }}
                  />
                )}
                <p>
                  {call?.live
                    ? "The carrier controls completion and billing. Local limits cannot stop a transferred call. Local recording stops when the transfer starts."
                    : "This transfer is simulated."}
                </p>
                <button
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
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>
      {on && call.live && handoff && (
        <div className="handoff-line" data-stage={stage}>
          <span role="status">
            {handoffStatus[stage] ||
              (handoff.automatic ? "Auto handoff on" : "Direct verification")}
          </span>
          {canTransfer && handoff.suffix && (
            <button
              onClick={() => {
                choose("me");
                check(true);
                set("transfer");
              }}
              aria-expanded={open === "transfer" && target === "me"}
            >
              <PhoneForwarded />
              Transfer to me · {handoff.suffix}
            </button>
          )}
          <button
            disabled={stage === "sending" || sharing}
            title="Ask them to call the personal number on file. This also turns off automatic handoff."
            onClick={async () => {
              share(true);
              await send("callback");
              share(false);
            }}
          >
            Offer callback
          </button>
        </div>
      )}
    </>
  );
}

export function Monitor({
  call,
  draft,
  allowlist,
  send,
  summary,
  save,
}: {
  call: Call | null;
  draft: Draft;
  allowlist: string[];
  send: Send;
  summary: () => void;
  save: () => void;
}) {
  const [auto, setAuto] = useState(true),
    [text, write] = useState("");
  const on = call?.phase === "connected",
    done = call && !busy(call);
  const status = call ? title(call.phase) : "Ready";
  const label = call?.destination || draft.destination;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    write("");
    setAuto(true);
  }, [call?.id]);
  return (
    <main>
      <div className="readout flex items-center">
        <motion.strong
          key={status}
          initial={{ opacity: 0.55 }}
          animate={{ opacity: 1 }}
          className={"phase " + (call?.phase ?? "")}
          role="status"
        >
          <i />
          {status}
        </motion.strong>
        <span className="dest">{phone(label) || "No destination"}</span>
        <time className="ml-auto">{time(call?.elapsed ?? 0)}</time>
        <span className={"estimate" + (draft.live ? "" : " demo-label")}>
          {draft.live
            ? money(call?.estimate ?? 0) + " est."
            : "Free simulation"}
        </span>
      </div>
      <Scope call={call} />
      {done ? (
        <div className="tools flex gap-3 items-center">
          <button onClick={summary}>
            <FileText />
            Call summary
          </button>
          <button
            className="ml-auto"
            onClick={save}
            disabled={call.saved || !call.lines.length}
          >
            <Save />
            {call.saved ? "Transcript saved" : "Save transcript"}
          </button>
        </div>
      ) : (
        <Tools call={call} send={send} settings={allowlist} />
      )}
      {(call?.notice || done || call?.capturing) && (
        <div
          className={
            "notice " +
            (call?.phase === "uncertain" || call?.phase === "failed"
              ? "danger"
              : "")
          }
        >
          {call?.capturing && busy(call) && (
            <button
              className="stop-recording danger"
              onClick={() => send("stopRecording")}
            >
              <Square fill="currentColor" /> Stop recording
            </button>
          )}
          {done
            ? call.reason +
              " " +
              (/recording|database/i.test(call.notice) ? call.notice : "")
            : call?.notice}
        </div>
      )}
      <div className="transcript-head flex justify-between items-center">
        <h2>Transcript</h2>
        <button
          className="switch"
          role="switch"
          aria-checked={auto}
          onClick={() => setAuto(!auto)}
        >
          Auto-scroll
          <span />
        </button>
      </div>
      {call?.lines.length ? (
        <Lines lines={call.lines} scroll={auto} />
      ) : (
        <div className="empty flex-1">
          <MessagesSquare size={30} />
          <h3>
            {done
              ? "No speech captured"
              : busy(call)
                ? "Waiting for speech"
                : "Waiting for a call"}
          </h3>
          <p>
            {done
              ? "Review the session details in the call summary."
              : draft.live
                ? "Live dialogue appears here after pickup."
                : "Your simulation will appear here. No calls are placed."}
          </p>
        </div>
      )}
      <form
        className="instruction flex items-center"
        onSubmit={async (e) => {
          e.preventDefault();
          if (text.trim() && (await send("instruct", text))) {
            write("");
            ref.current?.focus();
          }
        }}
      >
        <input
          ref={ref}
          disabled={!on}
          aria-label="Assistant instruction"
          placeholder="Send an instruction…"
          maxLength={500}
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <button
          type="submit"
          aria-label="Send instruction"
          disabled={!on || !text.trim()}
          className="primary"
        >
          <ArrowUp />
        </button>
      </form>
    </main>
  );
}
