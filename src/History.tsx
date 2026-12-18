import { Button, Problem } from "./Controls";
import { MorphingSearch } from "@/components/motion/morphing-search";
import { Table, type TableColumn } from "@/components/motion/table";
import { Loader } from "@/components/motion/loader";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  ChevronRight,
  History as HistoryIcon,
  FileCheck2,
  Phone,
  Monitor,
} from "lucide-react";
import { api, money, native, phone, title, time, type Row } from "./model";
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
      <div className="history-head">
        <div>
          <h2>Call history</h2>
          <p className="muted">
            {native
              ? "Stored on this device. Transcripts are saved only with approval."
              : "Browser preview. Reloading clears these simulations and their transcripts."}
          </p>
        </div>
        {!!rows?.length && <FindCall rows={rows} open={open} />}
      </div>
      {error ? (
        <Problem className="danger">{error}</Problem>
      ) : !rows ? (
        <div className="history-loading">
          <Loader variant="bars" size={22} label="Loading calls…" />
        </div>
      ) : !rows.length ? (
        <div className="empty">
          <HistoryIcon size={32} />
          <h3>No calls yet</h3>
          <p>Completed simulations and live calls will appear here.</p>
        </div>
      ) : (
        <HistoryTable rows={rows} currentId={currentId} open={open} />
      )}
    </div>
  );
}

// Search metadata already on screen. Fetch a saved transcript only when
// the operator explicitly opens that call, just like the table does.
function FindCall({ rows, open }: { rows: Row[]; open: (row: Row) => void }) {
  const results = useMemo(
    () =>
      rows.map((row) => {
        const start = new Date(row.started);
        return {
          id: row.id,
          title: phone(row.destination),
          description: [
            day.format(start),
            clock.format(start),
            row.live ? "Live" : "Simulation",
          ].join(" · "),
          icon: row.live ? Phone : Monitor,
          keywords: [
            row.destination,
            title(row.phase),
            row.saved ? "saved" : "",
            time(row.elapsed),
          ],
        };
      }),
    [rows],
  );
  return (
    <MorphingSearch
      className="history-search"
      placeholder="Find a call"
      emptyMessage="No matching calls"
      items={results}
      labels={{ dialog: "Find a call", results: "Matching calls" }}
      withModifier
      pageSize={40}
      onSelect={({ id }) => {
        const row = rows.find((r) => r.id === id);
        if (row) open(row);
      }}
    />
  );
}

function HistoryTable({
  rows,
  currentId,
  open,
}: {
  rows: Row[];
  currentId?: string;
  open: (row: Row) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ height: 480, row: 56 });
  useLayoutEffect(() => {
    const node = viewport.current!;
    const measure = () => {
      const height = node.clientHeight;
      const row = window.matchMedia("(max-width:480px)").matches
        ? 133
        : window.matchMedia("(max-width:880px)").matches
          ? 106
          : 62;
      resize((prev) =>
        prev.height === height && prev.row === row ? prev : { height, row },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const columns = useMemo<TableColumn<Row>[]>(
    () => [
      {
        key: "started",
        header: "Started",
        cellClassName: "started",
        width: "20%",
        sortable: true,
        cell: (r) => {
          const start = new Date(r.started);
          return (
            <time dateTime={start.toISOString()} title={start.toLocaleString()}>
              {day.format(start)} <span>{clock.format(start)}</span>
            </time>
          );
        },
      },
      {
        key: "destination",
        header: "Destination",
        cellClassName: "destination",
        width: "19.5%",
        sortable: true,
        cell: (r) => (
          <Button
            whileTap={undefined}
            onClick={() => open(r)}
            aria-label={`Open summary for ${phone(r.destination)} on ${new Date(r.started).toLocaleString()}${r.recording && r.live ? ", check local recording" : ""}`}
          >
            {phone(r.destination)}
          </Button>
        ),
      },
      {
        key: "live",
        header: "Mode",
        cellClassName: "call-mode",
        width: "12%",
        cell: (r) => (
          <AnimatedBadge
            className={"mode " + (r.live ? "live" : "sim")}
            size="sm"
            showIcon={false}
            status={r.live ? "warning" : "neutral"}
          >
            {r.live ? "Live" : "Simulator"}
          </AnimatedBadge>
        ),
      },
      {
        key: "phase",
        header: "Status",
        cellClassName: "call-status",
        width: "10%",
        cell: (r) => (
          <span
            className={
              ["failed", "uncertain"].includes(r.phase) ? "danger" : undefined
            }
          >
            {title(r.phase)}
          </span>
        ),
      },
      {
        key: "elapsed",
        header: "Duration",
        cellClassName: "duration numeric",
        width: "12%",
        sortable: true,
        align: "right",
        cell: (r) => time(r.elapsed),
      },
      {
        key: "estimate",
        header: "Est. cost",
        cellClassName: "cost numeric",
        width: "10%",
        align: "right",
        cell: (r) => (r.live ? money(r.estimate) : "Free"),
      },
      {
        key: "saved",
        header: "Transcript",
        cellClassName: "retained",
        width: "13%",
        cell: (r) =>
          r.saved ? (
            <span>
              <FileCheck2 aria-hidden="true" />
              {native ? "Saved" : "Preview only"}
            </span>
          ) : r.id === currentId ? (
            "In memory"
          ) : (
            "Not saved"
          ),
      },
      {
        key: "open",
        header: <span className="sr-only">Open summary</span>,
        cellClassName: "open-summary",
        width: "3.5%",
        cell: (r) =>
          r.recording && r.live ? (
            <span
              className="history-audio"
              title="Open summary to listen to the local recording"
            >
              <AudioLines aria-hidden="true" />
            </span>
          ) : (
            <ChevronRight aria-hidden="true" />
          ),
      },
    ],
    [open, currentId],
  );

  return (
    <div className="history-viewport" ref={viewport}>
      <Table
        aria-label={native ? "Calls stored on this device" : "Simulated calls"}
        tableClassName="table call-history"
        className="history-grid"
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        defaultSort={{ key: "started", direction: "desc" }}
        height={size.height}
        rowHeight={size.row}
        minColumnWidth={0}
      />
    </div>
  );
}
