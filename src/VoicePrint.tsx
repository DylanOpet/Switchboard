import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

// Stylized envelopes for the example exchange only. The call monitor reads
// session audio levels independently and never uses this illustration.
function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  solo: boolean,
) {
  const smooth = (a: number) =>
    1 - Math.pow(1 - Math.min(1, Math.max(0, a)), 4);
  const reveal = smooth(t / 1.12);
  const drift = t < 5 ? 1 - Math.pow(1 - t / 5, 2.5) : 1;
  const f = drift * 3.6;
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  const scale = Math.min(w * 0.21, h * 0.5);
  const res = Math.min(720, Math.ceil(w * 0.9));
  const layers = solo ? 27 : 43;
  const sample = new Float32Array(res + 1);
  const support = new Float32Array(res + 1);
  for (const voice of solo ? [0] : [1, 0]) {
    const sign = voice === 0 ? 1 : -1;
    const ink = ctx.createLinearGradient(0, 0, w, 0);
    const colors =
      voice === 0
        ? ["#ff701c", "#ff8b38", "#ffc180"]
        : ["#9ce7d4", "#5ed7b1", "#39c994"];
    if (solo) {
      ink.addColorStop(0, "#ff812600");
      ink.addColorStop(0.28, colors[0]);
      ink.addColorStop(0.6, colors[2]);
      ink.addColorStop(1, "#ff812600");
    } else if (voice === 0) {
      ink.addColorStop(0, "#ff8b3200");
      ink.addColorStop(0.18, colors[0]);
      ink.addColorStop(0.39, colors[1]);
      ink.addColorStop(0.5, colors[2]);
      ink.addColorStop(0.66, "#ff995400");
      ink.addColorStop(1, "#ff995400");
    } else {
      ink.addColorStop(0, "#55d3ae00");
      ink.addColorStop(0.35, "#55d3ae00");
      ink.addColorStop(0.53, colors[0]);
      ink.addColorStop(0.69, colors[1]);
      ink.addColorStop(0.82, colors[2]);
      ink.addColorStop(1, "#55d3ae00");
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
  voice = "",
}: {
  solo?: boolean;
  voice?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let start = performance.now(),
      prev = -100;
    function size() {
      if (!el || !ctx) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * d);
      el.height = Math.round(el.clientHeight * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      draw(
        ctx,
        el.clientWidth,
        el.clientHeight,
        reduce ? 5 : Math.min(5, (performance.now() - start) / 1000),
        solo,
      );
    }
    const resize = new ResizeObserver(size);
    resize.observe(el);
    function tick(now: number) {
      if (!el || !ctx) return;
      const t = (now - start) * 0.001;
      if (now - prev > 27 || t >= 5) {
        draw(ctx, el.clientWidth, el.clientHeight, t, solo);
        prev = now;
      }
      if (t < 5) frame = requestAnimationFrame(tick);
    }
    function replay() {
      if (reduce) return;
      cancelAnimationFrame(frame);
      start = performance.now();
      frame = requestAnimationFrame(tick);
    }
    size();
    replay();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [reduce, solo, voice]);
  return (
    <canvas
      className={"voiceprint" + (solo ? " single" : "")}
      ref={ref}
      aria-hidden="true"
    />
  );
}
