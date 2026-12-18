import {
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react";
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
import { voiceSamples } from "./voiceSamples";
import { SampleButton, useVoicePreview } from "./VoicePreview";
import { cn } from "@/lib/utils";

// Keep beUI's native button semantics, press spring and reduced motion.
// Call controls intentionally never play UI sounds over the conversation.
export function Button({
  className,
  pending,
  pendingText,
  saved,
  savedText = "Saved",
  statefulIcon,
  statefulIconPosition,
  children,
  ...props
}: ButtonProps & {
  ref?: Ref<HTMLButtonElement>;
  pending?: boolean;
  pendingText?: string;
  saved?: boolean;
  savedText?: string;
  statefulIcon?: ReactNode;
  statefulIconPosition?: "start" | "end";
}) {
  const shared = {
    variant: "secondary" as const,
    className: cn("sb-button disabled:opacity-100", className),
    ...props,
  };
  return pending === undefined && saved === undefined ? (
    <Press {...shared}>{children}</Press>
  ) : (
    <StatefulButton
      {...shared}
      state={saved ? "success" : pending ? "loading" : "idle"}
      loadingText={pendingText}
      successText={savedText}
      icon={statefulIcon}
      iconPosition={statefulIconPosition}
    >
      {children}
    </StatefulButton>
  );
}

// Let the success state appear before the dialog closes.
export const showSaveSuccess = () =>
  new Promise<void>((resolve) => window.setTimeout(resolve, 700));

export function Field({
  className,
  type,
  value,
  onChange,
  ...props
}: InputProps & { ref?: Ref<HTMLInputElement> }) {
  if (type === "tel" && typeof value === "string" && onChange) {
    return (
      <PhoneField
        {...props}
        className={className}
        value={value}
        onChange={onChange}
      />
    );
  }
  return (
    <Input
      {...props}
      type={type}
      value={value}
      onChange={onChange}
      className={cn("sb-field", className)}
      classNames={{
        field: "sb-field-box",
        input: "sb-input",
        leftIcon: "sb-field-icon",
      }}
    />
  );
}

// Only format North American numbers. Other country codes stay editable.
export function formatPhoneInput(value: string) {
  if (!/^\+1(?:[\d\s().-]*)$/.test(value)) return value;
  const digits = value.slice(2).replace(/\D/g, "");
  if (!digits) return "+1";
  const area = digits.slice(0, 3);
  const prefix = digits.slice(3, 6);
  const rest = digits.slice(6);
  return (
    "+1 (" +
    area +
    (digits.length >= 3 ? ")" : "") +
    (prefix ? " " + prefix : "") +
    (rest ? "-" + rest : "")
  );
}

function PhoneField({
  value,
  onChange,
  ...props
}: InputProps & { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const caretTarget = useRef<number | null>(null);
  const display = formatPhoneInput(value);
  useLayoutEffect(() => {
    const target = caretTarget.current;
    caretTarget.current = null;
    if (target !== null && input.current === document.activeElement) {
      input.current?.setSelectionRange(target, target);
    }
  });
  function afterDigits(formatted: string, count: number) {
    let index = 0;
    for (let seen = 0; index < formatted.length && seen < count; index++) {
      if (/\d/.test(formatted[index])) seen++;
    }
    return index;
  }
  return (
    <Input
      {...props}
      type="tel"
      value={display}
      ref={input}
      onClick={(event) => {
        props.onClick?.(event);
        if (display === "+1") event.currentTarget.setSelectionRange(2, 2);
      }}
      classNames={{
        field: "sb-field-box",
        input: "sb-input",
        leftIcon: "sb-field-icon",
      }}
      className={cn("sb-field", props.className)}
      onKeyDown={(event) => {
        props.onKeyDown?.(event);
        if (
          event.defaultPrevented ||
          event.key !== "Backspace" ||
          event.currentTarget.selectionStart !==
            event.currentTarget.selectionEnd
        )
          return;
        const caret = event.currentTarget.selectionStart ?? 0;
        if (caret <= 2 || /\d/.test(display[caret - 1] ?? "")) return;
        let at = caret - 1;
        while (at > 1 && !/\d/.test(display[at])) at--;
        if (at <= 1) return;
        event.preventDefault();
        const formatted = formatPhoneInput(
          display.slice(0, at) + display.slice(at + 1),
        );
        const digitCount = (display.slice(0, at).match(/\d/g) ?? []).length;
        caretTarget.current = afterDigits(formatted, digitCount);
        onChange(formatted);
      }}
      onChange={(next) => {
        const element = input.current;
        const caret = element?.selectionStart ?? next.length;
        // A number entered without a country code starts with the US prefix.
        // Entering + first keeps international numbers under the user's control.
        const addUS =
          /^\d+$/.test(next) &&
          (!display ||
            (display.startsWith("+") &&
              display.length > 2 &&
              next.length === 1));
        const prefix = addUS
          ? next.length === 11 && next.startsWith("1")
            ? "+"
            : "+1"
          : "";
        const count =
          (next.slice(0, caret).match(/\d/g) ?? []).length +
          (prefix === "+1" ? 1 : 0);
        const formatted = formatPhoneInput(prefix + next);
        if (formatted !== next && formatted !== display) {
          caretTarget.current =
            caret === next.length
              ? formatted.length
              : afterDigits(formatted, count);
        }
        onChange(formatted);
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
  const preview = useVoicePreview(!disabled);
  const sample = voiceSamples.find((v) => v.value === value);
  return (
    <div className="field-name">
      {label}
      <div className="voice-controls">
        <Choice
          label={label}
          value={value}
          onChange={(voice) => {
            preview.stop();
            onChange(voice);
          }}
          disabled={disabled}
          options={voiceSamples}
          icon={icon}
        />
        {sample && (
          <SampleButton
            preview={preview}
            sample={sample}
            disabled={disabled}
            compact
          />
        )}
      </div>
      {preview.error && (
        <p className="warning" role="status">
          {preview.error}
        </p>
      )}
    </div>
  );
}

export function Disclosure({
  title,
  children,
  className,
  reveal,
  defaultOpen,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  reveal?: boolean;
  defaultOpen?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <Collapsible
      ref={root}
      className={cn("sb-disclosure", className)}
      defaultOpen={defaultOpen}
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
