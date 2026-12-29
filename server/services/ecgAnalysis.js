// Beat detection for the SIMULATED waveform only. It uses a fixed threshold that
// suits the virtual belt's clean signal. Phase 5 replaces it with a filtered,
// evaluated R-peak detector before any real recording is analyzed.
const R_THRESHOLD = 2600;
const MIN_INTERVAL_MS = 240;
const MAX_INTERVAL_MS = 2000;
const LIVE_WINDOW = 5;

export class BeatDetector {
  constructor() {
    this.allRates = [];
    this.breakSegment();
  }

  // Call at every gap or contact loss, so that no interval crosses it.
  breakSegment() {
    this.candidate = null;
    this.lastPeakMs = null;
    this.liveRates = [];
  }

  addSample(tMs, value) {
    if (value >= R_THRESHOLD) {
      if (!this.candidate || value > this.candidate.value) this.candidate = { tMs, value };
      return;
    }
    if (this.candidate) {
      this.#acceptPeak(this.candidate.tMs);
      this.candidate = null;
    }
    // A long silence means that the last displayed rate is no longer current.
    if (this.lastPeakMs !== null && tMs - this.lastPeakMs > MAX_INTERVAL_MS) {
      this.breakSegment();
    }
  }

  #acceptPeak(tMs) {
    if (this.lastPeakMs !== null) {
      const interval = tMs - this.lastPeakMs;
      if (interval < MIN_INTERVAL_MS) return;
      if (interval <= MAX_INTERVAL_MS) {
        const rate = 60000 / interval;
        this.allRates.push(rate);
        this.liveRates = [...this.liveRates, rate].slice(-LIVE_WINDOW);
      }
    }
    this.lastPeakMs = tMs;
  }

  get liveBpm() {
    return mean(this.liveRates);
  }

  summary() {
    const rates = this.allRates;
    if (rates.length === 0) return { avgBpm: null, minBpm: null, maxBpm: null };
    return {
      avgBpm: mean(rates),
      minBpm: rates.reduce((a, b) => Math.min(a, b)),
      maxBpm: rates.reduce((a, b) => Math.max(a, b)),
    };
  }
}

function mean(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
