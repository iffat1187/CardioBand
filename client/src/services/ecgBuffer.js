export const WINDOW_MS = 10_000;

/** Holds at most the last ten seconds of batches for the chart to draw. */
export class EcgBuffer {
  constructor() {
    this.version = 0;
    this.clear();
  }

  clear() {
    this.batches = [];
    this.endMs = 0;
    this.version++;
  }

  push({ tsMs, sampleRateHz, samples, leadOff, gapMs = 0 }) {
    const stepMs = 1000 / sampleRateHz;
    // The server decides what is a gap, because a belt's clock is never exact.
    const gapStartMs = tsMs - gapMs;
    this.endMs = tsMs + samples.length * stepMs;
    this.batches.push({ gapStartMs, startMs: tsMs, endMs: this.endMs, stepMs, samples, leadOff });
    while (this.batches[0].startMs < this.endMs - WINDOW_MS) this.batches.shift();
    this.version++;
  }

  /** Stretches without usable signal, joined where they touch. */
  unusableSpans() {
    const spans = [];
    for (const { gapStartMs, startMs, endMs, leadOff } of this.batches) {
      const from = gapStartMs < startMs ? gapStartMs : startMs;
      const to = leadOff ? endMs : startMs;
      if (from === to) continue;
      const last = spans.at(-1);
      if (last?.endMs === from) last.endMs = to;
      else spans.push({ startMs: from, endMs: to });
    }
    return spans;
  }

  get sampleCount() {
    return this.batches.reduce((total, batch) => total + batch.samples.length, 0);
  }
}
