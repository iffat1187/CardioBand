// Finds R peaks one sample at a time, after Pan and Tompkins (1985): band-pass
// 5-15 Hz, differentiate, square, integrate over 120 ms, adaptive threshold.
// docs/05-Beat-Detection.md gives the parameters and the measured results.
export const ALGORITHM_VERSION = "qrs-1";

const LEARN_MS = 2000; // a continuous stretch needs this long before it gives beats
const INTEGRATE_MS = 120;
const LOOKBACK_MS = 200;
const REFRACTORY_MS = 240; // 250 BPM
const T_WAVE_MS = 480;
const T_WAVE_SLOPE = 0.6; // relative to the beat before it
const THRESHOLD = 0.25; // between the noise and signal levels
const SEARCH_BACK = 1.6; // times the usual interval
const MAX_INTERVAL_MS = 2000; // 30 BPM
const MIN_PEAK = 25; // ADC counts after the band-pass. Below this is noise.
const LIVE_WINDOW = 5;

function biquad(type, frequency, sampleRateHz) {
  const w = (2 * Math.PI * frequency) / sampleRateHz;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const a0 = 1 + alpha;
  const edge = type === "low" ? (1 - cos) / 2 : (1 + cos) / 2;
  const b0 = edge / a0;
  const b1 = (type === "low" ? 1 - cos : -(1 + cos)) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** Reports each R peak of one continuous stretch of signal to onPeak(tMs). */
class PeakFinder {
  constructor(sampleRateHz, onPeak) {
    this.stepMs = 1000 / sampleRateHz;
    this.onPeak = onPeak;
    this.highPass = biquad("high", 5, sampleRateHz);
    this.lowPass = biquad("low", 15, sampleRateHz);
    this.offset = null;
    this.window = new Array(Math.round(INTEGRATE_MS / this.stepMs)).fill(0);
    this.windowSum = 0;
    this.index = 0;
    this.history = []; // recent { tMs, band, slope }
    this.lastPeak = null; // { tMs, slope }
    this.best = null;
    this.intervals = [];
    this.#learn();
  }

  #learn() {
    this.learning = [];
    this.best = null;
    this.rejected = null; // the strongest peak refused since the last beat
  }

  add(tMs, value) {
    this.offset ??= value;
    const band = this.lowPass(this.highPass(value - this.offset));
    const slope = Math.abs(band - (this.history.at(-2)?.band ?? 0));
    this.history.push({ tMs, band: Math.abs(band), slope });
    if (this.history.length > (LOOKBACK_MS * 2) / this.stepMs) this.history.shift();

    const slot = this.index++ % this.window.length;
    this.windowSum += slope * slope - this.window[slot];
    this.window[slot] = slope * slope;
    const energy = Math.max(0, this.windowSum / this.window.length);
    // The R peak lies just before the energy peak.
    const point = { tMs, energy, r: null };

    if (this.learning) {
      point.history = this.history.slice(-Math.round(LOOKBACK_MS / this.stepMs));
      this.learning.push(point);
      if (tMs - this.learning[0].tMs >= LEARN_MS) {
        const points = this.learning;
        const energies = points.map((p) => p.energy);
        this.signalLevel = 0.5 * Math.max(...energies);
        this.noiseLevel = (0.5 * energies.reduce((a, b) => a + b, 0)) / energies.length;
        this.learning = null;
        for (const p of points) this.#track(p, p.history);
      }
      return;
    }
    this.#track(point, this.history);
    if (this.lastPeak && tMs - this.lastPeak.tMs > MAX_INTERVAL_MS) {
      this.lastPeak = null; // the signal changed, so set new thresholds
      this.#learn();
    }
  }

  // Follows the energy up to a maximum, then judges it once it has halved.
  #track({ tMs, energy }, history) {
    if (!this.best || energy > this.best.energy) {
      let r = null;
      for (const h of history) {
        if (h.tMs >= tMs - LOOKBACK_MS && (!r || h.band > r.band)) r = h;
      }
      const slope = history.reduce((max, h) => (h.tMs >= tMs - LOOKBACK_MS ? Math.max(max, h.slope) : max), 0);
      this.best = { energy, r, slope };
    } else if (energy < this.best.energy / 2) {
      this.#judge(this.best);
      this.best = { energy, r: null, slope: 0 };
    }
    // A beat is overdue. Accept the strongest refused peak if it is not too weak.
    if (this.rejected && this.lastPeak && this.intervals.length >= 4) {
      const usual = this.intervals.reduce((a, b) => a + b, 0) / this.intervals.length;
      if (tMs - this.lastPeak.tMs > SEARCH_BACK * usual) {
        const late = this.rejected;
        this.rejected = null;
        if (late.energy > this.#threshold() / 2) this.#accept(late, 0.25);
      }
    }
  }

  #judge({ energy, r, slope }) {
    if (!r) return;
    const since = this.lastPeak ? r.tMs - this.lastPeak.tMs : Infinity;
    if (since < REFRACTORY_MS) return;
    const isTWave = since < T_WAVE_MS && slope < T_WAVE_SLOPE * this.lastPeak.slope;
    if (r.band < MIN_PEAK || isTWave || energy < this.#threshold()) {
      this.noiseLevel += 0.125 * (Math.min(energy, this.signalLevel) - this.noiseLevel);
      if (r.band >= MIN_PEAK && !isTWave && !(this.rejected?.energy > energy)) this.rejected = { energy, r, slope };
      return;
    }
    this.#accept({ energy, r, slope }, 0.125);
  }

  #threshold() {
    return this.noiseLevel + THRESHOLD * (this.signalLevel - this.noiseLevel);
  }

  #accept({ energy, r, slope }, weight) {
    // Limit the effect of a single spike.
    this.signalLevel += weight * (Math.min(energy, 4 * this.signalLevel) - this.signalLevel);
    if (this.lastPeak) this.intervals = [...this.intervals, r.tMs - this.lastPeak.tMs].slice(-8);
    this.lastPeak = { tMs: r.tMs, slope };
    this.rejected = null;
    this.onPeak(r.tMs);
  }
}

export class BeatDetector {
  constructor(sampleRateHz) {
    this.sampleRateHz = sampleRateHz;
    this.peaks = [];
    this.allRates = [];
    this.breakSegment();
  }

  // Call at every gap or contact loss, so that no interval crosses it.
  breakSegment() {
    this.finder = null;
    this.lastPeakMs = null;
    this.liveRates = [];
  }

  addSample(tMs, value) {
    this.finder ??= new PeakFinder(this.sampleRateHz, (peakMs) => this.#onPeak(peakMs));
    this.finder.add(tMs, value);
    // After a long silence the last rate is no longer current.
    if (this.lastPeakMs !== null && tMs - this.lastPeakMs > MAX_INTERVAL_MS) {
      this.lastPeakMs = null;
      this.liveRates = [];
    }
  }

  #onPeak(tMs) {
    this.peaks.push(tMs);
    if (this.lastPeakMs !== null && tMs - this.lastPeakMs <= MAX_INTERVAL_MS) {
      const rate = 60000 / (tMs - this.lastPeakMs);
      this.allRates.push(rate);
      this.liveRates = [...this.liveRates, rate].slice(-LIVE_WINDOW);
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
