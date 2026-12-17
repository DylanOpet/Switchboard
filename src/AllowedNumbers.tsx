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
  const [editor, open] = useState<Entry | null | undefined>();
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
            onClick={() => open(row)}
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
        <Button onClick={() => open(null)}>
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
      {editor !== undefined && (
        <NumberEditor
          config={config}
          initial={editor ?? { name: "", number: "+1" }}
          original={editor?.number}
          onSave={change}
          close={() => open(undefined)}
        />
      )}
    </section>
  );
}

export function NumberEditor({
  config,
  initial,
  original,
  immediate = false,
  onSave,
  close,
}: {
  config: Config;
  initial: Entry;
  original?: string;
  immediate?: boolean;
  onSave: (
    patch: Pick<Config, "allowlist" | "allowlistNames">,
    number: string,
  ) => void | Promise<void>;
  close: () => void;
}) {
  const [editing, setEditing] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    nameInput.current?.focus({ preventScroll: true });
  }, []);
  async function save() {
    if (saving) return;
    const number = international(editing.number);
    if (
      !number ||
      (immediate && number.startsWith("+1") && number.length !== 12)
    )
      return setError("Enter a phone number with its country code.");
    if (immediate && number === international(config.caller))
      return setError("Choose a different number from your caller ID.");
    if (number !== original && config.allowlist.includes(number))
      return setError("This number is already allowed.");
    if (!original && config.allowlist.length >= 100)
      return setError("You can add up to 100 allowed numbers.");
    const name = editing.name.trim();
    if (!name) return setError("Enter a display name.");
    const names = { ...config.allowlistNames };
    if (original) delete names[original];
    names[number] = name;
    setSaving(true);
    try {
      await onSave(
        {
          allowlist: original
            ? config.allowlist.map((item) =>
                item === original ? number : item,
              )
            : [...config.allowlist, number],
          allowlistNames: names,
        },
        number,
      );
      close();
    } catch (reason) {
      setError(String(reason));
      setSaving(false);
    }
  }
  return (
    <Dialog
      styleName="number-editor"
      heading={original ? "Edit allowed number" : "Add allowed number"}
      close={() => {
        if (!saving) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="dialog-body form-stack">
          <label>
            Display name
            <Field
              ref={nameInput}
              disabled={saving}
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
              disabled={saving}
              leftIcon={<Phone />}
              autoComplete="off"
              maxLength={32}
              value={editing.number}
              onChange={(number) => setEditing({ ...editing, number })}
            />
          </label>
          <p className="muted">
            {immediate
              ? "Adding this number allows live calls and transfers. No call will be placed."
              : "Include the country code. The number becomes allowed when you save settings."}
          </p>
          {error && <Problem>{error}</Problem>}
        </div>
        <div className="actions">
          <Button type="button" disabled={saving} onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="primary"
            disabled={saving}
            pending={saving}
            pendingText="Adding…"
          >
            {original ? "Save number" : "Add number"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
