import { useEffect, useRef, useState } from "react";
import { useInView, useIsPresent, useReducedMotion } from "motion/react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { defaults, type Config } from "./model";
import { isTelnyxStep } from "./setup";
import { FilmFrame, films, type Topic, chapterMs } from "./FilmFrame";
import "./setup-film.css";

export function SetupFilm({
  name,
  config = defaults,
  suspended = false,
}: {
  name: Topic;
  config?: Config;
  suspended?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const onScreen = useInView(root, { amount: 0.4 });
  const present = useIsPresent();
  const [visible, setVisible] = useState(!document.hidden);
  const [paused, pause] = useState(!!reduced);
  const [elapsed, seek] = useState(0);
  const frames = films[name];
  const end = frames.length * chapterMs;
  const loop = isTelnyxStep(name);
  const finished = !loop && elapsed >= end;
  const chapter = Math.min(frames.length - 1, Math.floor(elapsed / chapterMs));
  const playing =
    present && visible && onScreen && !suspended && !paused && !finished;

  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  useEffect(() => {
    if (reduced) pause(true);
  }, [reduced]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let handle = 0;
    function tick(now: number) {
      const dt = now - last;
      if (dt >= 1000 / 32) {
        last = now;
        seek((t) => {
          const next = t + Math.min(dt, 150);
          return loop ? next % end : Math.min(end, next);
        });
      }
      handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [end, playing, loop]);

  return (
    <div
      ref={root}
      className={"setup-film film-" + name}
      role="group"
      aria-label="Animated example"
      data-playing={playing}
      data-chapter={chapter}
    >
      <FilmFrame
        name={name}
        config={config}
        elapsed={reduced ? (chapter + 0.78) * chapterMs : elapsed}
      />
      <div className="film-controls">
        <button
          type="button"
          className="film-toggle"
          aria-label={
            finished
              ? "Replay example"
              : paused
                ? "Play example"
                : "Pause example"
          }
          onClick={() => {
            if (finished) seek(0);
            pause(!finished && !paused);
          }}
        >
          {finished ? (
            <RotateCcw />
          ) : paused ? (
            <Play fill="currentColor" />
          ) : (
            <Pause fill="currentColor" />
          )}
        </button>
        <span className="film-caption">{frames[chapter]}</span>
        <div className="film-track">
          {frames.map((text, i) => (
            <button
              type="button"
              key={text}
              title={text}
              aria-label={text}
              aria-current={i === chapter ? "step" : undefined}
              onClick={() => {
                seek((i + (paused || finished ? 0.76 : 0)) * chapterMs);
                if (finished) pause(true);
              }}
            >
              <span
                style={{
                  transform:
                    "scaleX(" +
                    (reduced
                      ? Number(i <= chapter)
                      : Math.max(0, Math.min(1, elapsed / chapterMs - i))) +
                    ")",
                }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
