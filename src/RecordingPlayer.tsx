import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { AudioLines, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "./Controls";
import { api, time, type Row } from "./model";
import {
  durationOf,
  LocalPlayback,
  recordingStatus,
  type RecordingInfo,
  type Side,
} from "./recording";

export function useRecording(row: Row) {
  const [info, set] = useState<RecordingInfo | null>();
  const eligible =
    row.live &&
    row.recording &&
    (row.phase === "ended" || row.phase === "failed");
  const id = row.id;
  useEffect(() => {
    if (!eligible) return;
    let current = true;
    api<RecordingInfo>("recording_info", { id }).then(
      (value) => {
        if (current) set(value && durationOf(value) > 0 ? value : null);
      },
      () => {
        if (current) set(null);
      },
    );
    return () => {
      current = false;
    };
  }, [eligible, id]);
  return { eligible, info: eligible ? info : null };
}

export type PlayerHandle = { playAt: (ms: number) => void };

export function RecordingPlayer({
  row,
  info,
  ref,
}: {
  row: Row;
  info: RecordingInfo | null | undefined;
  ref: Ref<PlayerHandle>;
}) {
  if (!info)
    return (
      <div className="recording-empty" role="status">
        <AudioLines aria-hidden="true" />
        {info === undefined
          ? "Checking local recording…"
          : "Recording unavailable. No playable audio was found on this device."}
      </div>
    );
  return <Player key={row.id} row={row} info={info} ref={ref} />;
}

function Player({
  row,
  info,
  ref,
}: {
  row: Row;
  info: RecordingInfo;
  ref: Ref<PlayerHandle>;
}) {
  const audio = useRef<LocalPlayback | null>(null);
  const [side, choose] = useState<Side>(
    info.assistantFrames && info.remoteFrames
      ? "Both"
      : info.assistantFrames
        ? "Assistant"
        : "Remote",
  );
  const [position, move] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, fail] = useState(false);
  const total = durationOf(info);
  const partial = recordingStatus(row, info) === "Partial";
  const end = position >= total;
  const dragging = useRef(false);
  const resume = useRef(false);

  function pause() {
    if (audio.current?.playing) move(audio.current.pause());
    setPlaying(false);
  }
  function playAt(ms: number) {
    try {
      fail(false);
      const player = (audio.current ??= new LocalPlayback(
        row.id,
        info,
        side,
        (problem) => {
          setPlaying(false);
          fail(problem);
          move(problem ? (audio.current?.position ?? 0) : total);
        },
      ));
      player.play(ms);
      move(ms >= total ? 0 : ms);
      setPlaying(true);
    } catch {
      fail(true);
      setPlaying(false);
    }
  }
  useImperativeHandle(ref, () => ({ playAt }));
  useLayoutEffect(() => {
    function hidden() {
      if (document.hidden) pause();
    }
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      audio.current?.dispose();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (audio.current?.playing) move(audio.current.position);
    }, 70);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <section className="recording-player" aria-label="Local recording">
      <Button
        className="play-recording"
        aria-label={
          playing
            ? "Pause recording"
            : end
              ? "Replay recording"
              : "Play recording"
        }
        onClick={() => (playing ? pause() : playAt(position))}
      >
        {playing ? (
          <Pause fill="currentColor" />
        ) : end ? (
          <RotateCcw />
        ) : (
          <Play fill="currentColor" />
        )}
      </Button>
      <div className="recording-caption">
        <strong>{partial ? "Partial recording" : "Local recording"}</strong>
        <span>
          {time(position)} <span>/</span> {time(total)}
        </span>
      </div>
      <div className="replay-wave">
        <svg viewBox="0 0 384 40" preserveAspectRatio="none" aria-hidden="true">
          {info.peaks.map(([a, b], i) => {
            const played = i / info.peaks.length < position / total;
            return (
              <g key={i} opacity={played ? 1 : 0.57}>
                {side !== "Remote" && (
                  <rect
                    x={i * 4}
                    width="2.3"
                    rx="1.15"
                    y={19 - a * 0.18}
                    height={1 + a * 0.18}
                    fill="var(--accent)"
                  />
                )}
                {side !== "Assistant" && (
                  <rect
                    x={i * 4}
                    width="2.3"
                    rx="1.15"
                    y="21"
                    height={1 + b * 0.18}
                    fill="var(--mint)"
                  />
                )}
              </g>
            );
          })}
        </svg>
        <input
          aria-label="Seek recording"
          type="range"
          min={0}
          max={total}
          step={1}
          aria-valuetext={time(position) + " of " + time(total)}
          value={position}
          onPointerDown={(e) => {
            dragging.current = true;
            resume.current = playing;
            e.currentTarget.setPointerCapture(e.pointerId);
            pause();
          }}
          onChange={(event) => {
            const ms = event.currentTarget.valueAsNumber;
            if (playing && !dragging.current && ms < total) playAt(ms);
            else {
              if (ms >= total) pause();
              move(ms);
            }
          }}
          onKeyDown={(e) => {
            const step =
              e.key === "ArrowLeft" || e.key === "ArrowDown"
                ? -1
                : e.key === "ArrowRight" || e.key === "ArrowUp"
                  ? 1
                  : 0;
            if (!step) return;
            e.preventDefault();
            const ms = Math.max(0, Math.min(total, position + step * 5000));
            if (playing && ms < total) playAt(ms);
            else {
              pause();
              move(ms);
            }
          }}
          onLostPointerCapture={(e) => {
            if (!dragging.current) return;
            dragging.current = false;
            const ms = e.currentTarget.valueAsNumber;
            if (resume.current && ms < total) playAt(ms);
          }}
        />
      </div>
      {info.assistantFrames && info.remoteFrames ? (
        <div className="recording-sides" role="group" aria-label="Listen to">
          {(["Both", "Assistant", "Remote"] as const).map((choice) => (
            <Button
              key={choice}
              aria-pressed={side === choice}
              onClick={() => {
                choose(choice);
                audio.current?.select(choice);
              }}
            >
              {choice}
            </Button>
          ))}
        </div>
      ) : (
        <span className="recording-only">{side} only</span>
      )}
      {error && (
        <span role="alert">
          Playback stopped. Check the local audio files and audio output.
        </span>
      )}
    </section>
  );
}
