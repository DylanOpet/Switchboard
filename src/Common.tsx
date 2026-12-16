import { Button } from "./Controls";
import type { ReactNode } from "react";
import { MorphingModal } from "@/components/motion/morphing-modal";
import { Checkbox } from "@/components/motion/checkbox";
import { X } from "lucide-react";

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty-state-content">
      <span className="empty-state-icon" aria-hidden="true">
        {icon}
      </span>
      <strong>{title}</strong>
      <p className="muted">{children}</p>
    </div>
  );
}

export function Wordmark() {
  return (
    <div className="wordmark">
      <img src="/switchboard.svg" alt="" width="32" height="32" />
      Switchboard
    </div>
  );
}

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
  return (
    <MorphingModal
      onClose={close}
      className={styleName ?? (wide ? "wide" : "")}
      ariaLabel={heading}
    >
      <div className="dialog-head flex items-center justify-between">
        <h2
          data-initial-focus={styleName ? "" : undefined}
          tabIndex={styleName ? -1 : undefined}
        >
          {heading}
        </h2>
        {extra}
        <Button className="icon" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </MorphingModal>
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
    <Checkbox
      className="check"
      checked={value}
      onCheckedChange={set}
      label={children}
    />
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
