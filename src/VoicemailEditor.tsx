import { PhoneOff, Voicemail } from "lucide-react";
import { useCallback } from "react";
import { Card } from "@/components/motion/card";
import { PromptEditor } from "@/components/agents/prompt-input";
import { Button, Choice, Disclosure } from "./Controls";
import {
  phone,
  type Config,
  type Draft,
  type Identity,
  type VoicemailPlan,
} from "./model";
import { messageLimit, suggestedBody, voicemailPreview } from "./voicemail";
import { international } from "./setup";

export function MessagePreview({ script }: { script: string | null }) {
  return (
    <Card
      size="compact"
      className="mail-preview"
      role="group"
      aria-label="Voicemail preview"
    >
      <h4>
        {script === null ? <PhoneOff /> : <Voicemail />}
        {script === null ? "No voicemail" : "Voicemail preview"}
      </h4>
      {script === null ? (
        <p>Hang up if a mailbox answers.</p>
      ) : (
        <>
          <p>{script || "Write a message to preview it here."}</p>
          <small>Only after a voicemail greeting and a tone.</small>
        </>
      )}
    </Card>
  );
}

export function VoicemailEditor({
  separated,
  undo,
  draft,
  identity,
  config,
  disabled,
  onChange,
}: {
  separated: boolean;
  undo: () => void;
  draft: Draft;
  identity: Identity;
  config: Config;
  disabled: boolean;
  onChange: (next: VoicemailPlan) => void;
}) {
  const plan = draft.voicemail;
  const count = Array.from(plan.message).length;
  // Keep typing at the end of the transferred text, even if the first
  // keystroke after the blank line mounted the editor.
  const focusMessage = useCallback(
    (field: HTMLTextAreaElement | null) => {
      if (!field || !separated || field.matches(":disabled")) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollIntoView({ block: "nearest" });
    },
    [separated],
  );
  const callbacks = (draft.live ? config.allowlist : ["+14155550188"]).filter(
    (n) =>
      n !== international(draft.destination) &&
      (!draft.live || n !== config.caller),
  );
  const update = (patch: Partial<VoicemailPlan>) =>
    onChange({ ...plan, ...patch });
  return (
    <Disclosure
      defaultOpen={separated}
      className="intro-editor voicemail-editor"
      title={
        <>
          <Voicemail size={20} />
          <span>Voicemail</span>
          <span className="mail-mode">
            {
              { suggested: "From objective", custom: "Custom", none: "Off" }[
                plan.mode
              ]
            }
          </span>
        </>
      }
      reveal
    >
      {separated && !disabled && (
        <div className="mail-split" role="status">
          <span>Paragraph 2 moved to voicemail.</span>
          <Button onClick={undo}>Undo</Button>
        </div>
      )}
      <Choice<VoicemailPlan["mode"]>
        label="Voicemail action"
        value={plan.mode}
        disabled={disabled}
        onChange={(mode) =>
          update({
            mode,
            message:
              mode === "custom"
                ? plan.message || suggestedBody(draft)
                : plan.message,
            callback: mode === "none" ? "" : plan.callback,
          })
        }
        options={[
          { value: "suggested", label: "From objective" },
          { value: "custom", label: "Write a message" },
          { value: "none", label: "Hang up without a message" },
        ]}
      />
      {plan.mode === "custom" && (
        <label>
          Message after greeting
          <PromptEditor
            className="draft-editor"
            value={plan.message}
            placeholder="What should your assistant say?"
            rows={5}
            ref={focusMessage}
            aria-invalid={count > messageLimit}
            aria-describedby="voicemail-length"
            onValueChange={(message) => update({ message })}
          />
        </label>
      )}
      {plan.mode === "custom" && (
        <small
          id="voicemail-length"
          className={count > messageLimit ? "danger" : "muted"}
        >
          {count > messageLimit ? "Shorten the message to review. " : ""}
          {count} / {messageLimit} characters
        </small>
      )}
      {plan.mode !== "none" && (
        <div className="field-name">
          Callback number
          <Choice
            label="Callback number"
            value={plan.callback}
            disabled={disabled || (!callbacks.length && !plan.callback)}
            onChange={(callback) => update({ callback })}
            options={[
              { value: "", label: "Don’t include a number" },
              ...callbacks.map((value) => {
                const name = draft.live
                  ? config.allowlistNames?.[value]
                  : "Example";
                return {
                  value,
                  label: (name ? name + " · " : "") + phone(value),
                };
              }),
            ]}
          />
          {!callbacks.length && !plan.callback && (
            <small>
              To include one, add a different phone in Allowed numbers.
            </small>
          )}
          {plan.callback && !callbacks.includes(plan.callback) && (
            <small className="warning">
              Remove the unavailable callback number before review.
            </small>
          )}
        </div>
      )}
      <MessagePreview script={voicemailPreview(draft, identity)} />
      {plan.mode === "suggested" && (
        <p className="muted">
          Uses your opening topic or a general phrase based on the objective.
        </p>
      )}
      {plan.mode === "custom" && (
        <p className="muted">
          Anyone with access to the mailbox could hear this message.
        </p>
      )}
    </Disclosure>
  );
}
