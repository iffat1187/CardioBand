// A repeating synthetic ECG shape: one R peak per second, in ESP32 ADC counts.
// It is a test signal, not a model of a real heart.
export const SAMPLE_RATE_HZ = 250;
export const SAMPLES_PER_BATCH = 5;
export const BATCH_MS = (SAMPLES_PER_BATCH * 1000) / SAMPLE_RATE_HZ;

const BEAT_MS = 1000;
const R_AT_MS = 400;
const BASELINE = 2048;
// [centre relative to the R peak in ms, width in ms, height in ADC counts]
const WAVES = [
  [-160, 25, 90], // P
  [-28, 8, -90], // Q
  [0, 10, 1000], // R
  [30, 9, -200], // S
  [260, 45, 220], // T
];

export function sampleAt(index) {
  const t = ((index * 1000) / SAMPLE_RATE_HZ) % BEAT_MS;
  let value = BASELINE;
  for (const [centre, width, height] of WAVES) {
    value += height * Math.exp(-(((t - R_AT_MS - centre) / width) ** 2) / 2);
  }
  return Math.round(value);
}

/** Batch number `seq`. A loose belt gives rail-to-rail noise, as a real one can. */
export function batchAt(seq, leadOff = false) {
  const first = seq * SAMPLES_PER_BATCH;
  const samples = Array.from({ length: SAMPLES_PER_BATCH }, (_, i) =>
    leadOff ? ((first + i) % 7 < 3 ? 4095 : 0) : sampleAt(first + i),
  );
  return { seq, tsMs: seq * BATCH_MS, sampleRateHz: SAMPLE_RATE_HZ, samples, leadOff };
}
