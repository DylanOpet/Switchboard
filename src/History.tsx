import { useEffect, useState } from "react";
import {
  ChevronRight,
  History as HistoryIcon,
  Trash2,
  Save,
} from "lucide-react";
import {
  api,
  recap,
  time,
  money,
  phone,
  title,
  type Row,
  type Line,
} from "./model";
import { Dialog, Pairs, Lines } from "./Common";

export function Summary({
  row,
  lines,
  close,
  save,
  changed,
  setup,
}: {
  row: Row;
  lines: Line[];
  close: () => void;
  save?: () => Promise<void>;
  changed: () => void;
  setup?: () => void;
}) {
  const [confirm, set] = useState(""),
    [error, fail] = useState(""),
    [pending, wait] = useState(false);
  async function action(kind: string) {
    if (confirm !== kind) {
      set(kind);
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
  const excerpts = recap(lines);
  return (
    <Dialog heading="Call summary" close={close} wide>
      <div className="dialog-body summary">
        <h3 className="number">{phone(row.destination)}</h3>
        <div className="muted">
          {new Date(row.started).toLocaleString()} ·{" "}
          {row.live ? "Live via Telnyx" : "Simulation · No charges"}
        </div>
        <p
          className={
            row.phase === "failed" || row.phase === "uncertain"
              ? "danger"
              : "safe"
          }
        >
          {row.reason || title(row.phase)}
        </p>
        {setup && (
          <button className="next-setup" onClick={setup} disabled={pending}>
            Set up live calls
            <ChevronRight />
          </button>
        )}
        <Pairs
          items={[
            ["Session", title(row.voice) + " · GPT-Live 1.1"],
            [
              "Connected",
              row.connected === null
                ? "No pickup observed"
                : time(Math.max(0, row.elapsed - row.connected)),
            ],
            ["Total elapsed", time(row.elapsed)],
            [
              "Voice usage",
              row.live
                ? row.finalized && row.usage !== null
                  ? row.usage + " seconds · Final"
                  : (row.usage ?? "—") + " seconds · Unconfirmed"
                : "Simulated",
            ],
            [
              "Estimated cost",
              row.live
                ? money(row.estimate) + " · Verify on both invoices"
                : "Free simulation",
            ],
            [
              "Dialogue",
              row.assistantTurns +
                " assistant and " +
                row.remoteTurns +
                " remote segments",
            ],
            [
              "Audio",
              row.recording
                ? "Recording requested · Check local tracks"
                : "Recording off",
            ],
            [
              "Transcript",
              row.saved
                ? "Saved locally"
                : lines.length
                  ? "In memory only"
                  : "Not stored",
            ],
            ...(row.transfer || row.transferResult
              ? [
                  [
                    "Transfer",
                    !row.live
                      ? "Simulated"
                      : row.transferResult === "rejected"
                        ? "Request declined"
                        : row.transferResult === "unknown"
                          ? "Outcome unknown · Check carrier"
                          : "Requested · Answer unconfirmed",
                  ] as [string, string],
                ]
              : []),
            ...(row.session
              ? [["Session ID", row.session] as [string, string]]
              : []),
          ]}
        />
        {excerpts.length > 0 && (
          <div className="grid gap-3">
            <h3>Conversation highlights</h3>
            {excerpts.map(([heading, text]) => (
              <div key={heading}>
                <h4>{heading}</h4>
                <p className="mt-2">“{text}”</p>
              </div>
            ))}
          </div>
        )}
        {lines.length > 0 && (
          <details>
            <summary>Review transcript</summary>
            <Lines lines={lines} />
          </details>
        )}
        {row.phase === "uncertain" && (
          <div className="warning">
            Check your carrier immediately. New live calls are blocked until
            this session is resolved.
            <div className="flex flex-wrap gap-2 mt-2">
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
        {confirm === "delete" && (
          <p className="danger">
            Delete this record, approved transcript and any local recordings
            permanently?
          </p>
        )}
        {confirm === "save" && (
          <p className="warning">
            I have consent to keep this transcript, including operator
            instructions, in local SQLite storage.
          </p>
        )}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="actions">
        {row.phase !== "uncertain" && (
          <button
            disabled={pending}
            className="danger mr-auto"
            onClick={() => action("delete")}
          >
            <Trash2 />
            {confirm === "delete" ? "Confirm deletion" : "Delete"}
          </button>
        )}
        {save && lines.length > 0 && !row.saved && (
          <button disabled={pending} onClick={() => action("save")}>
            <Save />
            {confirm === "save" ? "Approve and save" : "Save transcript"}
          </button>
        )}
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
export function History({
  version,
  open,
}: {
  version: number;
  open: (r: Row) => void;
}) {
  const [rows, set] = useState<Row[]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    api<Row[]>("history")
      .then(set)
      .catch((e) => fail(String(e)));
  }, [version]);
  return (
    <div className="history">
      <h2>Call history</h2>
      <p className="muted">
        Stored on this device. Transcripts are saved only with approval.
      </p>
      {error && <p className="danger">{error}</p>}
      {!rows.length ? (
        <div className="empty">
          <HistoryIcon size={32} />
          <h3>No calls yet</h3>
          <p>Completed simulations and live calls will appear here.</p>
        </div>
      ) : (
        <div className="table">
          {rows.map((r) => (
            <button key={r.id} onClick={() => open(r)}>
              <span>{new Date(r.started).toLocaleString()}</span>
              <b>{phone(r.destination)}</b>
              <span className={r.live ? "warning" : ""}>
                {r.live ? "Live" : "Simulator"}
              </span>
              <span
                className={
                  ["failed", "uncertain"].includes(r.phase) ? "danger" : ""
                }
              >
                {title(r.phase)}
              </span>
              <time>{time(r.elapsed)}</time>
              <span>{r.live ? money(r.estimate) + " est." : "Free"}</span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
