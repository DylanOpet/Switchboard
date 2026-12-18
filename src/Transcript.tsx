import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  Message,
  MessageContent,
  MessageHeader,
  MessageGroup,
  MessageScroller,
  MessageTyping,
} from "@/components/agents/message";
import { MessageStatus } from "@/components/motion/message-status";
import {
  MessageBubble,
  MessageBubbleContent,
} from "@/components/agents/message-bubble";
import { ThinkingShimmer } from "@/components/agents/loading-states/thinking-shimmer";
import { StreamingResponse } from "@/components/agents/streaming-response";
import { Bot, Phone, Play, StickyNote } from "lucide-react";
import { time, type Line } from "./model";
import "./transcript.css";

// Keep every received character immediately available. Only its appearance
// fades in, so a large incoming delta never holds up the live transcript.
function StreamingWords({ text }: { text: string }) {
  const previous = useRef("");
  const prefix = text.startsWith(previous.current)
    ? previous.current.length
    : 0;
  useLayoutEffect(() => {
    previous.current = text;
  }, [text]);
  return (
    <>
      {text.slice(0, prefix)}
      <span key={text} className="transcript-new-text">
        {text.slice(prefix)}
      </span>
    </>
  );
}

export function follows(previous: Line | undefined, next: Line | undefined) {
  return (
    !!previous &&
    !!next &&
    previous.role === next.role &&
    next.role !== "Operator" &&
    next.role !== "Context" &&
    next.ms - previous.ms <= 10000
  );
}

// A live snapshot replaces the whole lines array several times a second.
// Give each row scalar props so only new or revised utterances animate.
export const Utterance = memo(function Utterance({
  role,
  ms,
  name,
  id,
  located,
  continuation,
  animate,
  live,
  playAt,
  children,
}: {
  role: Line["role"];
  ms: number;
  name?: string;
  id?: string;
  located?: boolean;
  continuation: boolean;
  tail: boolean;
  animate?: boolean;
  live?: boolean;
  playAt?: (ms: number) => void;
  children: ReactNode;
}) {
  const outgoing = role !== "Remote";
  const speaker =
    role === "Remote"
      ? name || "Remote"
      : role === "Context"
        ? "Your context"
        : role === "Operator"
          ? "Your instruction"
          : "Assistant";
  return (
    <Message
      from={outgoing ? "user" : "assistant"}
      aria-label={speaker}
      animateIn={animate}
      id={id}
      data-continuation={continuation || undefined}
      className={
        "message from-" +
        role +
        (role === "Context" ? " from-Operator" : "") +
        (located ? " located" : "")
      }
      aria-current={located ? "true" : undefined}
    >
      <MessageContent className="gap-0">
        <MessageHeader className="speaker">
          {role === "Assistant" && <Bot aria-hidden="true" />}
          {role === "Remote" && <Phone aria-hidden="true" />}
          {role === "Context" && <StickyNote aria-hidden="true" />}
          <strong>{speaker}</strong>
          {playAt ? (
            <button
              type="button"
              className="replay-stamp"
              aria-label={"Play recording from " + time(ms)}
              title={"Play from " + time(ms)}
              onClick={() => playAt(ms)}
            >
              <Play fill="currentColor" aria-hidden="true" />
              <time>{time(ms)}</time>
            </button>
          ) : (
            <time>{time(ms)}</time>
          )}
          {(role === "Operator" || role === "Context") && (
            <MessageStatus
              className="instruction-receipt"
              status="delivered"
              labels={{
                delivered:
                  role === "Context"
                    ? "Context received"
                    : "Instruction received",
              }}
            />
          )}
        </MessageHeader>
        <MessageBubble
          variant={role === "Assistant" ? "solid" : "soft"}
          animateIn={animate}
        >
          <MessageBubbleContent className="bubble max-w-full">
            {live && role === "Remote" ? (
              <StreamingResponse
                status="complete"
                announce={false}
                showActions={false}
                className="transcript-stream"
                contentClassName="transcript-stream-text"
              >
                {typeof children === "string" ? (
                  <StreamingWords text={children} />
                ) : (
                  children
                )}
              </StreamingResponse>
            ) : (
              children
            )}
          </MessageBubbleContent>
        </MessageBubble>
      </MessageContent>
    </Message>
  );
});

// Keep the activity cue outside the log. It should never move a transcript
// under the reader or get announced as something a participant said.
export const TurnActivity = memo(function TurnActivity({
  text,
}: {
  text?: string;
}) {
  return (
    <div className="turn-activity" role="status">
      {text && (
        <>
          <MessageTyping aria-hidden="true" />
          <ThinkingShimmer>{text}</ThinkingShimmer>
        </>
      )}
    </div>
  );
});

export function Lines({ lines, scroll }: { lines: Line[]; scroll: boolean }) {
  return (
    <MessageScroller
      className="live-thread"
      viewportClassName="lines"
      viewportProps={{ tabIndex: 0 }}
      followOutput={scroll}
      label="Call transcript"
      labels={{
        jumpToLatest: "Jump to latest speech",
        goToUser: "Go to message {index} of {total}",
        goToAssistant: "Go to message {index} of {total}",
      }}
      navigation="rail"
      navigationLabel="Navigate conversation"
    >
      <MessageGroup className="live-turns" spacing="default">
        {lines.map((l, i) => (
          <Utterance
            key={i}
            role={l.role}
            ms={l.ms}
            continuation={follows(lines[i - 1], l)}
            tail={!follows(l, lines[i + 1])}
            animate={i === lines.length - 1}
            live
          >
            {l.text}
          </Utterance>
        ))}
      </MessageGroup>
    </MessageScroller>
  );
}
