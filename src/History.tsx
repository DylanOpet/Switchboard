import { useEffect, useState } from "react";
import { ChevronRight, History as HistoryIcon, FileCheck2 } from "lucide-react";
import { api, money, native, phone, title, time, type Row } from "./model";
export { Summary } from "./CallSummary";
const day = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});
const clock = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

export function History({
  version,
  currentId,
  open,
}: {
  version: number;
  currentId?: string;
  open: (r: Row) => void;
}) {
  const [rows, set] = useState<Row[] | null>(null),
    [error, fail] = useState("");
  useEffect(() => {
    let current = true;
    fail("");
    api<Row[]>("history")
      .then((rows) => {
        if (current) set(rows);
      })
      .catch((e) => {
        if (current) fail(String(e));
      });
    return () => {
      current = false;
    };
  }, [version]);
  return (
    <div className="history">
      <h2>Call history</h2>
      <p className="muted">
        {native
          ? "Stored on this device. Transcripts are saved only with approval."
          : "Browser preview. Reloading clears these simulations and their transcripts."}
      </p>
      {error ? (
        <p className="danger" role="alert">
          {error}
        </p>
      ) : !rows ? (
        <p className="muted" role="status">
          Loading calls…
        </p>
      ) : !rows.length ? (
        <div className="empty">
          <HistoryIcon size={32} />
          <h3>No calls yet</h3>
          <p>Completed simulations and live calls will appear here.</p>
        </div>
      ) : (
        <table
          className="table call-history"
          aria-label={
            native ? "Calls stored on this device" : "Simulated calls"
          }
        >
          <thead>
            <tr>
              <th scope="col">Started</th>
              <th scope="col">Destination</th>
              <th scope="col">Mode</th>
              <th scope="col">Status</th>
              <th scope="col" className="numeric">
                Duration
              </th>
              <th scope="col" className="numeric">
                Est. cost
              </th>
              <th scope="col">Transcript</th>
              <th scope="col" aria-label="Open summary" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const started = new Date(r.started);
              const number = phone(r.destination);
              const failed = ["failed", "uncertain"].includes(r.phase);
              return (
                <tr key={r.id}>
                  <td className="started">
                    <time
                      dateTime={started.toISOString()}
                      title={started.toLocaleString()}
                    >
                      {day.format(started)} <span>{clock.format(started)}</span>
                    </time>
                  </td>
                  <td className="destination">
                    <button
                      onClick={() => open(r)}
                      aria-label={`Open summary for ${number} on ${started.toLocaleString()}`}
                    >
                      {number}
                    </button>
                  </td>
                  <td className={r.live ? "call-mode warning" : "call-mode"}>
                    {r.live ? "Live" : "Simulator"}
                  </td>
                  <td className={failed ? "call-status danger" : "call-status"}>
                    {title(r.phase)}
                  </td>
                  <td className="duration numeric">{time(r.elapsed)}</td>
                  <td className="cost numeric">
                    {r.live ? money(r.estimate) : "Free"}
                  </td>
                  <td className="retained">
                    {r.saved ? (
                      <span>
                        <FileCheck2 aria-hidden="true" />
                        {native ? "Saved" : "Preview only"}
                      </span>
                    ) : r.id === currentId ? (
                      "In memory"
                    ) : (
                      "Not saved"
                    )}
                  </td>
                  <td className="open-summary">
                    <ChevronRight aria-hidden="true" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
