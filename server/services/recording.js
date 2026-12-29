import { ALGORITHM_VERSION, BeatDetector } from "./ecgAnalysis.js";

// A real belt's clock and a whole-millisecond timestamp never agree exactly with
// the nominal sample rate. Differences up to this size are not gaps.
const CLOCK_TOLERANCE_MS = 10;
const MAX_CHUNK_MS = 10_000;
const MAX_TAIL_MS = 10_000;

// One recording. Times come from the belt's sample clock, so results do not
// depend on network delay.
export class Recording {
  constructor({ sessionId, deviceId, userId, source, startedAt = new Date() }) {
    Object.assign(this, { sessionId, deviceId, userId, source, startedAt });
    this.sampleRateHz = null;
    this.lastSeq = -1;
    this.endMs = 0; // end of the last accepted batch
    this.usableMs = 0;
    this.batchMs = 0;
    this.sampleCount = 0;
    this.gaps = [];
    this.trace = []; // [{ startMs, samples }], usable signal only
    this.beats = null;
  }

  /** Returns null for a stale, duplicate or inconsistent batch, which changes nothing. */
  addBatch({ seq, tsMs, sampleRateHz, samples, leadOff }) {
    if (seq <= this.lastSeq || tsMs < this.endMs - CLOCK_TOLERANCE_MS) return null;
    if (this.sampleRateHz !== null && sampleRateHz !== this.sampleRateHz) return null;
    this.sampleRateHz = sampleRateHz;
    this.beats ??= new BeatDetector(sampleRateHz);

    const continuous = seq === this.lastSeq + 1 && tsMs - this.endMs <= CLOCK_TOLERANCE_MS;
    const gapMs = continuous ? 0 : Math.max(0, tsMs - this.endMs);
    if (!continuous) this.#addGap("missing", this.endMs, Math.max(tsMs, this.endMs));

    const stepMs = 1000 / sampleRateHz;
    this.batchMs = samples.length * stepMs;
    const startMs = continuous ? this.endMs : Math.max(tsMs, this.endMs);
    const endMs = Math.max(startMs, tsMs + this.batchMs);
    if (leadOff) {
      this.#addGap("contact", startMs, endMs);
    } else {
      this.usableMs += endMs - startMs;
      samples.forEach((value, i) => this.beats.addSample(tsMs + i * stepMs, value));
      this.#addTrace(tsMs, samples, stepMs);
    }

    this.lastSeq = seq;
    this.endMs = endMs;
    this.sampleCount += samples.length;
    return { bpm: this.beats.liveBpm, gapMs };
  }

  /** Counts batches that the belt sent last but that never arrived. */
  closeAt(finalSeq) {
    const missingMs = Math.min((finalSeq - this.lastSeq) * this.batchMs, MAX_TAIL_MS);
    if (missingMs > 0) {
      this.#addGap("missing", this.endMs, this.endMs + missingMs);
      this.endMs += missingMs;
    }
  }

  #addTrace(startMs, samples, stepMs) {
    if (!this.chunk || (this.chunk.samples.length + samples.length) * stepMs > MAX_CHUNK_MS) {
      this.chunk = { startMs, samples: [] };
      this.trace.push(this.chunk);
    }
    this.chunk.samples.push(...samples);
  }

  #addGap(reason, startMs, endMs) {
    this.beats.breakSegment();
    this.chunk = null;
    if (endMs <= startMs) return;
    const last = this.gaps.at(-1);
    if (last?.reason === reason && last.endMs === startMs) last.endMs = endMs;
    else this.gaps.push({ reason, startMs, endMs });
  }

  summary({ partial, reason = null }) {
    return {
      sessionId: this.sessionId,
      deviceId: this.deviceId,
      source: this.source,
      startedAt: this.startedAt.toISOString(),
      durationMs: this.endMs,
      partial,
      reason,
      coveragePercent: this.endMs > 0 ? (100 * this.usableMs) / this.endMs : null,
      sampleRateHz: this.sampleRateHz,
      algorithmVersion: ALGORITHM_VERSION,
      gaps: this.gaps,
      ...this.beats.summary(),
    };
  }
}
