import { useEffect, useRef, type RefObject } from "react";
import { useIsPresent, useReducedMotion } from "motion/react";

// Setup illustration. Only a playing voice sample contributes audio levels.
// The live call monitor is independent of this canvas.
function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  solo: boolean,
  level: number,
  palette: string[][],
) {
  const smooth = (a: number) =>
    1 - Math.pow(1 - Math.min(1, Math.max(0, a)), 4);
  const reveal = smooth(t / 1.12);
  const drift = t < 5 ? 1 - Math.pow(1 - t / 5, 2.5) : 1;
  // Keep phase continuous. Restarting the reveal on a timer would flash a
  // blank canvas at the join and every time the selected voice changed.
  const f = solo ? t * 0.84 + 0.48 * Math.sin(t * 0.91) : drift * 3.6;
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  const scale = Math.min(w * 0.21, h * 0.5) * (solo ? 0.78 + 0.22 * level : 1);
  const res = Math.min(720, Math.ceil(w * 0.9));
  const layers = solo ? 27 : 43;
  const sample = new Float32Array(res + 1);
  const support = new Float32Array(res + 1);
  for (const voice of solo ? [0] : [1, 0]) {
    const sign = voice === 0 ? 1 : -1;
    const ink = ctx.createLinearGradient(0, 0, w, 0);
    const colors = palette[voice];
    if (solo) {
      ink.addColorStop(0, colors[3]);
      ink.addColorStop(0.28, colors[0]);
      ink.addColorStop(0.6, colors[2]);
      ink.addColorStop(1, colors[3]);
    } else if (voice === 0) {
      ink.addColorStop(0, colors[3]);
      ink.addColorStop(0.18, colors[0]);
      ink.addColorStop(0.39, colors[1]);
      ink.addColorStop(0.5, colors[2]);
      ink.addColorStop(0.66, colors[3]);
      ink.addColorStop(1, colors[3]);
    } else {
      ink.addColorStop(0, colors[3]);
      ink.addColorStop(0.35, colors[3]);
      ink.addColorStop(0.53, colors[0]);
      ink.addColorStop(0.69, colors[1]);
      ink.addColorStop(0.82, colors[2]);
      ink.addColorStop(1, colors[3]);
    }
    ctx.strokeStyle = ink;
    const center = solo ? 0.5 : voice === 0 ? 0.349 : 0.66;
    for (let i = 0; i <= res; i++) {
      const x = i / res,
        b = (x - center) * (solo ? 6 : 9);
      const e = Math.exp(-b * b * 0.7);
      const env =
        e +
        0.22 * Math.exp(-Math.pow(b + sign * 1.54, 2) * 2.6) +
        0.18 * Math.exp(-Math.pow(b - sign * 1.55, 2) * 3.8);
      sample[i] =
        env * scale * (0.97 + 0.055 * Math.sin(b * 5 - f * 1.3)) * reveal;
      support[i] =
        Math.exp(-Math.pow((x - 0.5) * 6, 2)) * 0.135 * scale * reveal;
    }
    for (let j = 0; j < layers; j++) {
      const r = j / (layers - 1),
        p = (r - 0.5) * 2;
      ctx.lineWidth = solo ? 0.95 : 0.84 + Math.abs(p) * 0.28;
      ctx.globalAlpha = (0.29 + 0.45 * Math.pow(Math.abs(p), 3)) * reveal;
      ctx.beginPath();
      for (let i = 0; i <= res; i++) {
        const x = i / res,
          s = (x - center) * (solo ? 6 : 9);
        const a = s * 3.66 - f * 0.58 + 2.23 + sign * 0.37;
        const b =
          (p * 0.93 + 0.19 * Math.sin(s * 2.2 + f)) *
          (1.78 + 0.24 * Math.cos(s * 1.8 - f));
        const y =
          sign *
            sample[i] *
            (0.7 * Math.sin(a + b) +
              0.23 * Math.sin(a * 1.64 - b * 0.87 + f * 0.25) +
              0.12 * Math.cos(s * 1.7 + b * 1.5 - f)) +
          sign * support[i] * Math.sin(x * 31 + f - p * 2);
        const px = (0.5 + (x - 0.5) * (0.14 + 0.86 * reveal)) * w;
        if (i === 0) ctx.moveTo(px, mid + y);
        else ctx.lineTo(px, mid + y);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
export function VoicePrint({
  solo = false,
  analyser,
  paused = false,
}: {
  solo?: boolean;
  analyser?: RefObject<AnalyserNode | null>;
  paused?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const present = useIsPresent();
  const elapsed = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const style = getComputedStyle(el);
    const readColors = () =>
      ["--wave-assistant", "--wave-remote"].map((name) =>
        style.getPropertyValue(name).trim().split(/\s+/),
      );
    let palette = readColors();
    function recolor() {
      palette = readColors();
      render();
    }
    if (paused) elapsed.current = Math.max(elapsed.current, 1.12);
    let frame = 0;
    let prev = performance.now();
    let level = 0;
    const pcm = new Float32Array(512);
    function render() {
      if (!el || !ctx || !el.clientWidth || !el.clientHeight) return;
      const meter = analyser?.current;
      let power = 0;
      if (meter && !reduce && !paused) {
        meter.getFloatTimeDomainData(pcm);
        for (const x of pcm) power += x * x;
      }
      const target = Math.min(1, Math.sqrt(power / pcm.length) * 6);
      level += (target - level) * (target > level ? 0.55 : 0.16);
      draw(
        ctx,
        el.clientWidth,
        el.clientHeight,
        reduce ? 5 : elapsed.current,
        solo,
        level,
        palette,
      );
    }
    function size() {
      if (!el || !ctx) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * d);
      el.height = Math.round(el.clientHeight * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      render();
    }
    const resize = new ResizeObserver(size);
    resize.observe(el);
    function tick(now: number) {
      if (now - prev >= 30) {
        elapsed.current += (now - prev) / 1000;
        render();
        prev = now;
      }
      if (solo || elapsed.current < 5) frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (document.hidden || reduce || paused || !present) return;
      prev = performance.now();
      frame = requestAnimationFrame(tick);
    }
    size();
    sync();
    window.addEventListener("switchboard-palette", recolor);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("switchboard-palette", recolor);
      resize.disconnect();
      document.removeEventListener("visibilitychange", sync);
      cancelAnimationFrame(frame);
    };
  }, [reduce, solo, analyser, present, paused]);
  return (
    <canvas
      className={"voiceprint" + (solo ? " single" : "")}
      ref={ref}
      aria-hidden="true"
    />
  );
}
