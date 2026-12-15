import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { type Line, time } from "./model";

export function Dialog({
  heading,
  children,
  close,
  wide = false,
  extra,
  styleName,
}: {
  heading: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  extra?: ReactNode;
  styleName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  // Close while the dialog is still attached so the browser restores focus
  // to its launcher, including a keyboard-selected history entry.
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    node
      .querySelector<HTMLElement>(".dialog-head h2[tabindex]")
      ?.focus({ preventScroll: true });
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styleName ?? (wide ? "wide" : "")}
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <motion.section
        initial={reduced ? false : { y: 6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.14 }}
      >
        <div className="dialog-head flex items-center justify-between">
          <h2 tabIndex={styleName ? -1 : undefined}>{heading}</h2>
          {extra}
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </motion.section>
    </dialog>
  );
}
export function Check({
  value,
  set,
  children,
}: {
  value: boolean;
  set: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => set(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}
export function Lines({
  lines,
  scroll = false,
}: {
  lines: Line[];
  scroll?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll && el.current) el.current.scrollTop = el.current.scrollHeight;
  }, [lines.length, lines.at(-1)?.text, scroll]);
  return (
    <div className="lines" ref={el} role="log">
      {lines.map((l, i) => (
        <div className="line" key={i}>
          <time>{time(l.ms)}</time>
          <strong className={l.role}>{l.role}</strong>
          <p>{l.text}</p>
        </div>
      ))}
    </div>
  );
}
export function Pairs({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl>
      {items.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
