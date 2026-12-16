import { Play, Square } from "lucide-react";
import { useIsPresent, useReducedMotion } from "motion/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/motion/button/base";
import { voiceSamples } from "./voiceSamples";

type Sample = (typeof voiceSamples)[number];
type Playback = { sample: Sample; loading: boolean };

// The audio element has no source until Play. Dropping the source also
// cancels a pending network request if the user changes pages mid-load.
export function useVoicePreview(enabled: boolean, visualize = false) {
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [error, setError] = useState("");
  const release = useRef<(() => void) | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const stop = useCallback(() => {
    release.current?.();
    setPlayback(null);
    setError("");
  }, []);

  useLayoutEffect(() => {
    // A new screen or a refreshed view has no player to resume.
    stop();
    return () => release.current?.();
  }, [enabled, present, stop]);

  useEffect(() => {
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
    };
  }, [stop]);

  function toggle(sample: Sample) {
    stop();
    if (!enabled || !present || playback?.sample === sample) return;
    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    audio.preload = "none";
    setPlayback({ sample, loading: true });

    // Playback works without Web Audio. Only tap the sample for the setup
    // waveform on devices where a running context is available.
    let context: AudioContext | undefined;
    if (visualize && !reduced && window.AudioContext) {
      try {
        context = new AudioContext();
        if (context.state === "running") {
          const node = context.createAnalyser();
          node.fftSize = 512;
          node.connect(context.destination);
          context.createMediaElementSource(audio).connect(node);
          analyser.current = node;
        }
      } catch {
        // Embedded webviews can disallow analysis but still support media.
      }
    }

    function dispose() {
      release.current = null;
      window.clearTimeout(timeout);
      audio.onplaying = audio.onended = audio.onerror = audio.onwaiting = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      analyser.current = null;
      void context?.close().catch(() => {});
    }
    function failed() {
      if (release.current !== dispose) return;
      stop();
      setError(
        `Couldn’t play ${sample.label}. Check your connection and try again.`,
      );
    }
    // Limit a stalled request, not the combined load and playback time.
    let timeout = window.setTimeout(failed, 20000);
    release.current = dispose;
    audio.onplaying = () => {
      window.clearTimeout(timeout);
      setPlayback({ sample, loading: false });
    };
    audio.onended = stop;
    audio.onerror = failed;
    audio.onwaiting = () => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(failed, 20000);
      setPlayback({ sample, loading: true });
    };
    audio.src = sample.url;
    void audio.play().catch(failed);
  }
  return { playback, analyser, error, toggle, stop };
}

export type Preview = ReturnType<typeof useVoicePreview>;

export function SampleButton({
  preview,
  sample,
  disabled,
  compact = false,
  tabIndex,
}: {
  preview: Preview;
  sample: Sample;
  disabled?: boolean;
  compact?: boolean;
  tabIndex?: number;
}) {
  const active = preview.playback?.sample === sample;
  const loading = active && preview.playback?.loading;
  const action = loading ? "Cancel" : active ? "Stop" : "Play";
  const label = `${action} ${sample.label} sample`;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={compact ? "sample-button compact-sample" : "sample-button"}
      aria-label={label}
      aria-keyshortcuts={compact ? undefined : "ArrowUp ArrowDown Home End"}
      title={label + " · OpenAI voice preview"}
      disabled={disabled}
      tabIndex={tabIndex}
      data-playing={active || undefined}
      onClick={() => preview.toggle(sample)}
      onBlur={compact ? preview.stop : undefined}
    >
      {active ? (
        <Square aria-hidden fill="currentColor" />
      ) : (
        <Play aria-hidden fill="currentColor" />
      )}
    </Button>
  );
}
