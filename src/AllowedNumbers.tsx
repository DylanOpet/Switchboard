import { useLayoutEffect, useRef, useState } from "react";
import { ListPlus, Pencil, Phone, Plus, Trash2, UserRound } from "lucide-react";
import { Table, type TableColumn } from "@/components/motion/table";
import { Button, Field, Problem } from "./Controls";
import { Dialog, EmptyState } from "./Common";
import { phone, type Config } from "./model";
import { international } from "./setup";
import "./allowed-numbers.css";

type Entry = { number: string; name: string };

export function AllowedNumbers({
  config,
  change,
}: {
  config: Config;
  change: (patch: Partial<Config>) => void;
}) {
  const [editing, setEditing] = useState<Entry | null>(null);
  const [original, setOriginal] = useState<string | null>(null);
  const [error, setError] = useState("");
  const tableSpace = useRef<HTMLDivElement>(null);
  const [tableHeight, setTableHeight] = useState(240);
  useLayoutEffect(() => {
    const element = tableSpace.current;
    if (!element) return;
    const measure = () => setTableHeight(element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const rows = config.allowlist.map((number) => ({
    number,
    name: config.allowlistNames?.[number] ?? "",
  }));
  function edit(entry?: Entry) {
    setOriginal(entry?.number ?? null);
    setEditing(entry ?? { name: "", number: "+1" });
    setError("");
  }
  function save() {
    if (!editing) return;
    const number = international(editing.number);
    if (!number) return setError("Enter a phone number with its country code.");
    if (number !== original && config.allowlist.includes(number))
      return setError("This number is already allowed.");
    if (!original && rows.length >= 100)
      return setError("You can add up to 100 allowed numbers.");
    const name = editing.name.trim();
    if (!name) return setError("Enter a display name.");
    const names = { ...config.allowlistNames };
    if (original) delete names[original];
    names[number] = name;
    change({
      allowlist: original
        ? config.allowlist.map((item) => (item === original ? number : item))
        : [...config.allowlist, number],
      allowlistNames: names,
    });
    setEditing(null);
  }
  const columns: TableColumn<Entry>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (row) => row.name || <span className="muted">Unnamed</span>,
    },
    {
      key: "number",
      header: "Phone number",
      sortable: true,
      width: "44%",
      cell: (row) => phone(row.number),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      width: "96px",
      align: "right",
      cell: (row) => (
        <span className="number-actions">
          <Button
            className="icon"
            aria-label={"Edit " + (row.name || phone(row.number))}
            onClick={() => edit(row)}
          >
            <Pencil />
          </Button>
          <Button
            className="icon"
            aria-label={"Remove " + (row.name || phone(row.number))}
            onClick={() => {
              const names = { ...config.allowlistNames };
              delete names[row.number];
              change({
                allowlist: config.allowlist.filter((n) => n !== row.number),
                allowlistNames: names,
              });
            }}
          >
            <Trash2 />
          </Button>
        </span>
      ),
    },
  ];
  return (
    <section className="allowed-numbers">
      <div className="form-title">
        <div className="allowed-heading">
          <h3>Allowed numbers</h3>
          <p className="muted">
            Only these numbers can receive live calls or transfers.
          </p>
        </div>
        <Button onClick={() => edit()}>
          <Plus /> Add number
        </Button>
      </div>
      <div className="allowed-table-space empty-state-surface" ref={tableSpace}>
        {rows.length ? (
          <Table
            aria-label="Allowed numbers"
            className="allowed-table"
            tableClassName="allowed-table-content"
            data={rows}
            columns={columns}
            getRowId={(row) => row.number}
            height={tableHeight}
            rowHeight={52}
            minColumnWidth={0}
          />
        ) : (
          <EmptyState icon={<ListPlus />} title="No allowed numbers yet.">
            Choose Add number to enter a display name and phone number.
          </EmptyState>
        )}
      </div>
      {editing && (
        <Dialog
          styleName="number-editor"
          heading={original ? "Edit allowed number" : "Add allowed number"}
          close={() => setEditing(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div className="dialog-body form-stack">
              <label>
                Display name
                <Field
                  autoFocus
                  leftIcon={<UserRound />}
                  maxLength={100}
                  value={editing.name}
                  onChange={(name) => setEditing({ ...editing, name })}
                  placeholder="e.g. My phone"
                />
              </label>
              <label>
                Phone number
                <Field
                  type="tel"
                  leftIcon={<Phone />}
                  autoComplete="off"
                  maxLength={32}
                  value={editing.number}
                  onChange={(number) => setEditing({ ...editing, number })}
                />
              </label>
              <p className="muted">
                Include the country code. The number becomes allowed when you
                save settings.
              </p>
              {error && <Problem>{error}</Problem>}
            </div>
            <div className="actions">
              <Button type="button" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" className="primary">
                {original ? "Save number" : "Add number"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
