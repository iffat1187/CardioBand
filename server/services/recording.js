import { BeatDetector } from "./ecgAnalysis.js";

// One recording. Times come from the device's sample clock, so results do not
// depend on network delay.
export class Recording {
  constructor({ sessionId, deviceId, source, startedAt = new Date() }) {
    Object.assign(this, { sessionId, deviceId, source, startedAt });
    this.lastSeq = -1;
    this.endMs = 0; // end of the last accepted batch
    this.usableMs = 0;
    this.batchMs = 0;
    this.sampleCount = 0;
    this.gaps = [];
    this.beats = new BeatDetector();
  }

  /** Returns null for a stale, duplicate or inconsistent batch, which changes nothing. */
  addBatch({ seq, tsMs, sampleRateHz, samples, leadOff }) {
    if (seq <= this.lastSeq || tsMs < this.endMs) return null;

    const missing = seq - this.lastSeq - 1;
    if (missing > 0) this.#addGap("missing", this.endMs, tsMs);

    const stepMs = 1000 / sampleRateHz;
    this.batchMs = samples.length * stepMs;
    const batchEnd = tsMs + this.batchMs;
    if (leadOff) {
      this.#addGap("contact", tsMs, batchEnd);
    } else {
      this.usableMs += this.batchMs;
      samples.forEach((value, i) => this.beats.addSample(tsMs + i * stepMs, value));
    }

    this.lastSeq = seq;
    this.endMs = batchEnd;
    this.sampleCount += samples.length;
    return { bpm: this.beats.liveBpm };
  }

  /** Counts batches that the device sent last but that never arrived. */
  closeAt(finalSeq) {
    const missing = finalSeq - this.lastSeq;
    if (missing > 0 && this.batchMs > 0) {
      const end = this.endMs + missing * this.batchMs;
      this.#addGap("missing", this.endMs, end);
      this.endMs = end;
    }
  }

  #addGap(reason, startMs, endMs) {
    this.beats.breakSegment();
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
      sampleCount: this.sampleCount,
      gaps: this.gaps,
      ...this.beats.summary(),
    };
  }
}
