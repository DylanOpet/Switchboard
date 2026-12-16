import { SetupPages } from "./SetupPages";
import { Pause, Play } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  MessageBubble,
  MessageBubbleContent,
} from "@/components/agents/message";
import { StreamingResponse } from "@/components/agents/streaming-response";
import { RadioGroup, RadioGroupItem } from "@/components/motion/radio";
import { Button } from "./Controls";
import { AssistantName, IntroductionChoices, OwnerFields } from "./SetupFields";
import { VoicePrint } from "./VoicePrint";
import { SampleButton, useVoicePreview, type Preview } from "./VoicePreview";
import { voiceSamples } from "./voiceSamples";
import { introduction, type Identity } from "./model";
import { assistantSteps, type AssistantStep } from "./setup";
import "./assistant-setup.css";

const labels = {
  assistant: "Voice",
  owner: "Your name",
  greeting: "Introduction",
};

// Arrow keys on the radios select a voice. The same keys on Play move only
// the listening focus, so keyboard users can compare clips before deciding.
function moveSampleFocus(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target;
  if (
    !(target instanceof HTMLButtonElement) ||
    !target.matches(".sample-button")
  )
    return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      ".sample-button:enabled",
    ),
  );
  const index = buttons.indexOf(target);
  const last = buttons.length - 1;
  if (index < 0) return;
  let next: number;
  switch (event.key) {
    case "ArrowDown":
      next = index === last ? 0 : index + 1;
      break;
    case "ArrowUp":
      next = index === 0 ? last : index - 1;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = last;
      break;
    default:
      return;
  }
  event.preventDefault();
  buttons[next].focus();
}

function Greeting({ identity, voice }: { identity: Identity; voice: string }) {
  const text = introduction(identity);
  const words = text.split(" ");
  const interval = Math.min(85, 1200 / words.length);
  // Reserve the final line breaks and expose the whole sentence to screen
  // readers. Editing the name updates it in place without restarting the line.
  return (
    <MessageBubble variant="solid" align="start" className="greeting-bubble">
      <MessageBubbleContent className="bubble max-w-full">
        <StreamingResponse
          status="complete"
          announce={false}
          showActions={false}
          className="transcript-stream"
          contentClassName="transcript-stream-text"
        >
          <span className="sr-only">{text}</span>
          <span key={voice + identity.neutral} aria-hidden="true">
            {words.map((word, i) => (
              <span
                key={i}
                className="greeting-word"
                style={{ animationDelay: interval * i + "ms" }}
              >
                {i > 0 ? " " : ""}
                {word}
              </span>
            ))}
          </span>
        </StreamingResponse>
      </MessageBubbleContent>
    </MessageBubble>
  );
}

function VoiceList({
  value,
  change,
  preview,
  blocked,
}: {
  value: string;
  change: (value: string) => void;
  preview: Preview;
  blocked: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = list.current;
    const row = root?.querySelector<HTMLElement>("[data-selected]");
    if (!root || !row) return;
    // Only move the voice list. Scrolling the page would hide the name field.
    const bottom = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < root.scrollTop) root.scrollTop = row.offsetTop;
    else if (bottom > root.scrollTop + root.clientHeight)
      root.scrollTop = bottom - root.clientHeight;
  }, [value]);

  return (
    <div className="voice-browser">
      <div className="voice-list-heading">
        <span className="field-name">Voice</span>
        <span>{voiceSamples.length} samples</span>
      </div>
      <div className="voice-list" ref={list} onKeyDown={moveSampleFocus}>
        <RadioGroup
          className="voice-choices"
          aria-label="Voice"
          value={value}
          onValueChange={(next) => {
            if (preview.playback?.sample.value !== next) preview.stop();
            change(next);
          }}
        >
          {voiceSamples.map((sample) => (
            <div
              key={sample.value}
              className="voice-row"
              data-selected={sample.value === value || undefined}
            >
              <SampleButton
                preview={preview}
                sample={sample}
                disabled={blocked}
                tabIndex={sample.value === value ? 0 : -1}
              />
              <RadioGroupItem
                className="voice-option pick"
                value={sample.value}
                label={sample.label}
                description={sample.description}
                disabled={blocked}
              />
            </div>
          ))}
        </RadioGroup>
      </div>
      <p role="status" className={preview.error ? "warning" : "muted"}>
        {preview.error ||
          (preview.playback
            ? (preview.playback.loading ? "Loading " : "Playing ") +
              preview.playback.sample.label +
              " · OpenAI voice sample"
            : "Play a preset sample from OpenAI. No API key needed.")}
      </p>
    </div>
  );
}

export function AssistantSetup({
  stage,
  identity,
  change,
  voice,
  selectVoice,
  move,
  blocked,
}: {
  stage: AssistantStep;
  identity: Identity;
  change: (identity: Identity) => void;
  voice: string;
  selectVoice: (voice: string) => void;
  move: (step: AssistantStep) => void;
  blocked: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const preview = useVoicePreview(stage === "assistant" && !blocked, !paused);
  const assistant = identity.assistant.trim() || "your assistant";
  const copy = {
    assistant: [
      "Meet your assistant",
      "Try a few samples, then select a voice.",
    ],
    owner: [
      `Who is ${assistant} calling for?`,
      "Use the name people know you by. Add a pronunciation hint if it helps.",
    ],
    greeting: [
      `How should ${assistant} say hello?`,
      "People, call screeners and voicemail may hear this introduction and your reason for calling.",
    ],
  }[stage];

  return (
    <>
      <div className="stage-intro">
        <SetupPages
          title="Assistant setup"
          pages={assistantSteps}
          labels={labels}
          current={stage}
          blocked={blocked}
          move={move}
        />
        <h1>{copy[0]}</h1>
        <p>{copy[1]}</p>
        {stage === "assistant" && (
          <div className="voice-sample">
            <VoicePrint solo analyser={preview.analyser} paused={paused} />
            {!reduced && (
              <Button
                type="button"
                className="wave-motion"
                aria-label={paused ? "Resume waveform" : "Pause waveform"}
                onClick={() => setPaused(!paused)}
              >
                {paused ? <Play /> : <Pause />}
              </Button>
            )}
          </div>
        )}
        <Greeting identity={identity} voice={voice} />
      </div>
      <div className="guide-form">
        {stage === "assistant" ? (
          <>
            <AssistantName identity={identity} change={change} />
            <VoiceList
              value={voice}
              change={selectVoice}
              preview={preview}
              blocked={blocked}
            />
          </>
        ) : stage === "owner" ? (
          <>
            <OwnerFields identity={identity} change={change} />
            <p className="muted">
              Leave both fields blank to introduce only your assistant.
            </p>
          </>
        ) : (
          <IntroductionChoices identity={identity} change={change} />
        )}
      </div>
    </>
  );
}
