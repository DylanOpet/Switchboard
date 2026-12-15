import { useId, useRef, type ReactNode, type Ref } from "react";
import {
  Button as Press,
  type ButtonProps,
} from "@/components/motion/button/base";
import { StatefulButton } from "@/components/motion/button/stateful";
import { Input, type InputProps } from "@/components/motion/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/motion/select";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleIndicator,
  CollapsibleContent,
} from "@/components/motion/collapsible";
import {
  Alert,
  AlertClose,
  AlertContent,
  AlertIcon,
} from "@/components/motion/alert";
import { voices } from "./model";
import { cn } from "@/lib/utils";

// Keep beUI's native button semantics, press spring and reduced motion.
// Call controls intentionally never play UI sounds over the conversation.
export function Button({
  className,
  pending,
  pendingText,
  children,
  ...props
}: ButtonProps & {
  ref?: Ref<HTMLButtonElement>;
  pending?: boolean;
  pendingText?: string;
}) {
  const shared = {
    variant: "secondary" as const,
    className: cn("sb-button disabled:opacity-100", className),
    ...props,
  };
  return pending === undefined ? (
    <Press {...shared}>{children}</Press>
  ) : (
    <StatefulButton
      {...shared}
      state={pending ? "loading" : "idle"}
      loadingText={pendingText}
    >
      {children}
    </StatefulButton>
  );
}

export function Field({
  className,
  ...props
}: InputProps & { ref?: Ref<HTMLInputElement> }) {
  return (
    <Input
      {...props}
      className={cn("sb-field", className)}
      classNames={{
        field: "sb-field-box",
        input: "sb-input",
        leftIcon: "sb-field-icon",
      }}
    />
  );
}

type Option<T extends string> = { value: T; label: string };
export function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
  disabled,
  icon,
  compact,
}: {
  label: string;
  value: T;
  onChange: (next: T) => void;
  options: Option<T>[];
  className?: string;
  disabled?: boolean;
  icon?: ReactNode;
  compact?: ReactNode;
}) {
  const description = useId();
  const selection = options.find((opt) => opt.value === value)?.label;
  return (
    <Select
      className={cn("sb-choice", className)}
      value={value}
      disabled={disabled}
      onValueChange={(key) => {
        const next = options.find((opt) => opt.value === key);
        if (next && next.value !== value) onChange(next.value);
      }}
    >
      <SelectTrigger
        className="sb-choice-trigger"
        aria-label={compact || !selection ? label : label + ", " + selection}
        aria-describedby={compact ? description : undefined}
      >
        {icon}
        {compact ?? <SelectValue placeholder={selection} />}
      </SelectTrigger>
      {compact && (
        <span className="sr-only" id={description}>
          {selection}
        </span>
      )}
      <SelectContent className="sb-options">
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className="sb-option"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const voiceOptions = voices.map((voice) => ({
  value: voice.toLowerCase(),
  label: voice,
}));
export function VoiceChoice({
  label,
  value,
  onChange,
  icon,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (voice: string) => void;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="field-name">
      {label}
      <Choice
        label={label}
        value={value}
        onChange={onChange}
        disabled={disabled}
        options={voiceOptions}
        icon={icon}
      />
    </div>
  );
}

export function Disclosure({
  title,
  children,
  className,
  reveal,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  reveal?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <Collapsible
      ref={root}
      className={cn("sb-disclosure", className)}
      onOpenChange={(open) => {
        if (reveal && open)
          requestAnimationFrame(() =>
            root.current?.scrollIntoView({ block: "nearest" }),
          );
      }}
    >
      <CollapsibleTrigger className="disclosure">
        {title}
        <CollapsibleIndicator />
      </CollapsibleTrigger>
      <CollapsibleContent contentClassName="disclosure-detail">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function Problem({
  children,
  className,
  dismiss,
}: {
  children: ReactNode;
  className?: string;
  dismiss?: () => void;
}) {
  return (
    <Alert
      role="alert"
      variant="destructive"
      className={cn("sb-alert", className)}
      contentClassName="sb-alert-row"
      labels={{ dismiss: "Dismiss" }}
      onOpenChange={(open) => {
        if (!open) dismiss?.();
      }}
    >
      <AlertIcon />
      <AlertContent>{children}</AlertContent>
      {dismiss && <AlertClose />}
    </Alert>
  );
}
