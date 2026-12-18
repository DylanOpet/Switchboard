import { api, type Row } from "./model";

export type RecordingInfo = {
  assistantFrames: number;
  remoteFrames: number;
  peaks: [number, number][];
  speech: { startMs: number; toneMs: number } | null;
};
export type Side = "Both" | "Assistant" | "Remote";
export const rate = 24000;
export const lengthOf = (info: RecordingInfo) =>
  Math.max(info.assistantFrames, info.remoteFrames);
export const durationOf = (info: RecordingInfo) => lengthOf(info) / 24;
export function recordingStatus(
  row: Row,
  info: RecordingInfo | null | undefined,
) {
  if (!row.recording || !row.live) return "Off";
  if (info === undefined) return "Checking…";
  if (!info) return "Unavailable";
  const connected = row.connected === null ? 0 : row.elapsed - row.connected;
  if (
    !info.assistantFrames ||
    !info.remoteFrames ||
    Math.min(info.assistantFrames, info.remoteFrames) / 24 < connected - 2500
  )
    return "Partial";
  return "Saved";
}

// Keep a bounded amount of PCM in memory. A shared audio clock and separate
// gain nodes let the listener switch sides without seeking or restarting.
export class LocalPlayback {
  private ctx: AudioContext;
  private split: ChannelSplitterNode;
  private gains: GainNode[];
  private sources = new Map<
    AudioBufferSourceNode,
    { start: number; offset: number }
  >();
  private generation = 0;
  private next = 0;
  private nextTime = 0;
  private cursor = 0;
  private loading = false;
  private total: number;
  private id: string;
  private finished: (error: boolean) => void;
  playing = false;

  constructor(
    id: string,
    info: RecordingInfo,
    side: Side,
    finished: (error: boolean) => void,
  ) {
    this.id = id;
    this.total = lengthOf(info);
    this.finished = finished;
    this.ctx = new AudioContext();
    this.split = this.ctx.createChannelSplitter(2);
    this.gains = [0, 1].map((channel) => {
      const gain = this.ctx.createGain();
      this.split.connect(gain, channel);
      gain.connect(this.ctx.destination);
      return gain;
    });
    this.select(side);
  }

  select(side: Side) {
    for (const [i, gain] of this.gains.entries()) {
      const level =
        side === "Both"
          ? 0.7
          : side === (i === 0 ? "Assistant" : "Remote")
            ? 1
            : 0;
      gain.gain.cancelScheduledValues(this.ctx.currentTime);
      if (this.playing)
        gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.008);
      else gain.gain.setValueAtTime(level, this.ctx.currentTime);
    }
  }

  get position() {
    const now = this.ctx.currentTime;
    for (const [source, { start, offset }] of this.sources) {
      if (now < start) break;
      this.cursor =
        offset +
        Math.min(source.buffer!.length, Math.floor((now - start) * rate));
    }
    return this.cursor / 24;
  }

  pause() {
    const position = this.position;
    ++this.generation;
    this.loading = this.playing = false;
    for (const source of this.sources.keys()) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    return position;
  }

  play(ms: number) {
    this.pause();
    const token = this.generation;
    this.playing = true;
    this.cursor = this.next =
      ms >= this.total / 24 ? 0 : Math.max(0, Math.floor(ms * 24));
    this.nextTime = 0;
    this.ctx.resume().then(
      () => this.fill(token),
      () => this.fail(token),
    );
  }

  private fail(token: number) {
    if (this.generation !== token) return;
    this.pause();
    this.finished(true);
  }

  private async fill(token: number) {
    if (token !== this.generation || this.loading || !this.playing) return;
    this.loading = true;
    try {
      while (this.sources.size < 2 && this.next < this.total) {
        const offset = this.next;
        const bytes = await api<ArrayBuffer>("recording_chunk", {
          id: this.id,
          offset,
        });
        if (this.generation !== token) return;
        const frames = bytes.byteLength / 4;
        if (
          !Number.isInteger(frames) ||
          frames <= 0 ||
          frames > Math.min(rate * 4, this.total - offset)
        )
          throw Error("Invalid audio block");
        const samples = new DataView(bytes);
        const buffer = this.ctx.createBuffer(2, frames, rate);
        for (let ch = 0; ch < 2; ch++) {
          const output = buffer.getChannelData(ch);
          for (let i = 0; i < frames; i++) {
            output[i] = samples.getInt16(i * 4 + ch * 2, true) / 32768;
          }
        }
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.split);
        const start = Math.max(this.ctx.currentTime, this.nextTime);
        this.sources.set(source, { start, offset });
        source.onended = () => {
          if (token !== this.generation) return;
          source.disconnect();
          this.sources.delete(source);
          this.cursor = Math.max(this.cursor, offset + frames);
          if (!this.sources.size && this.next >= this.total) {
            this.playing = false;
            this.finished(false);
          } else {
            void this.fill(token);
          }
        };
        this.nextTime = start + buffer.duration;
        this.next += frames;
        source.start(start);
      }
    } catch {
      this.fail(token);
    } finally {
      if (this.generation === token) this.loading = false;
    }
  }

  dispose() {
    this.pause();
    this.split.disconnect();
    for (const gain of this.gains) gain.disconnect();
    void this.ctx.close();
  }
}
