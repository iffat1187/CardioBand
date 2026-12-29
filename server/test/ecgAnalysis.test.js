import assert from "node:assert/strict";
import { test } from "node:test";
import { BeatDetector } from "../services/ecgAnalysis.js";

// The same result on every run.
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296 - 0.5;
  };
}

const WAVES = [[-160, 25, 0.09], [-28, 8, -0.09], [0, 10, 1], [30, 9, -0.2], [260, 45, 0.25]];

/** An ECG-like signal with R peaks at the given times. */
function ecg(peaksMs, { rate = 250, durationMs, height = 1000, noise = 0, wander = 0, extra = () => 0 }) {
  const next = random(7);
  return Array.from({ length: (durationMs * rate) / 1000 }, (_, i) => {
    const t = (i * 1000) / rate;
    let v = 2048 + wander * Math.sin((2 * Math.PI * t) / 4000) + noise * next() * 2 + extra(t);
    for (const p of peaksMs) {
      if (Math.abs(t - p) > 600) continue;
      for (const [c, w, h] of WAVES) v += height * h * Math.exp(-(((t - p - c) / w) ** 2) / 2);
    }
    return Math.max(0, Math.min(4095, Math.round(v)));
  });
}

const every = (interval, durationMs, first = 400) =>
  Array.from({ length: Math.floor((durationMs - first) / interval) }, (_, i) => first + i * interval);

function detect(samples, rate = 250) {
  const detector = new BeatDetector(rate);
  samples.forEach((v, i) => detector.addSample((i * 1000) / rate, v));
  return detector;
}

function compare(found, expected, toleranceMs = 60) {
  const unused = [...found];
  let missed = 0;
  for (const p of expected) {
    const index = unused.findIndex((f) => Math.abs(f - p) <= toleranceMs);
    if (index < 0) missed++;
    else unused.splice(index, 1);
  }
  return { missed, extra: unused.length };
}

for (const bpm of [40, 60, 75, 120, 180]) {
  test(`finds every beat at ${bpm} BPM`, () => {
    const peaks = every(60000 / bpm, 30000);
    const detector = detect(ecg(peaks, { durationMs: 30000 }));
    assert.deepEqual(compare(detector.peaks, peaks), { missed: 0, extra: 0 });
    const { avgBpm, minBpm, maxBpm } = detector.summary();
    for (const value of [avgBpm, minBpm, maxBpm]) assert.ok(Math.abs(value - bpm) / bpm < 0.03, `${value}`);
  });
}

test("tolerates noise, a wandering baseline and mains hum", () => {
  const peaks = every(800, 60000);
  const samples = ecg(peaks, {
    durationMs: 60000, height: 800, noise: 60, wander: 400,
    extra: (t) => 40 * Math.sin((2 * Math.PI * 50 * t) / 1000),
  });
  assert.deepEqual(compare(detect(samples).peaks, peaks), { missed: 0, extra: 0 });
});

test("follows irregular beats", () => {
  const next = random(3);
  const peaks = [400];
  while (peaks.at(-1) < 58000) peaks.push(Math.round(peaks.at(-1) + 850 + 500 * next()));
  assert.deepEqual(compare(detect(ecg(peaks, { durationMs: 60000 })).peaks, peaks), { missed: 0, extra: 0 });
});

test("finds inverted and small beats", () => {
  const peaks = every(900, 30000);
  assert.deepEqual(compare(detect(ecg(peaks, { durationMs: 30000, height: -700 })).peaks, peaks), { missed: 0, extra: 0 });
  assert.deepEqual(compare(detect(ecg(peaks, { durationMs: 30000, height: 120 })).peaks, peaks), { missed: 0, extra: 0 });
});

test("works at other sample rates", () => {
  const peaks = every(800, 30000);
  for (const rate of [200, 360, 500]) {
    assert.deepEqual(compare(detect(ecg(peaks, { durationMs: 30000, rate }), rate).peaks, peaks), { missed: 0, extra: 0 }, `${rate} Hz`);
  }
});

test("finds beats again after the signal becomes much weaker", () => {
  const strong = every(800, 20000);
  const weak = every(800, 20000);
  const samples = [...ecg(strong, { durationMs: 20000, height: 1500 }), ...ecg(weak, { durationMs: 20000, height: 200 })];
  const late = detect(samples).peaks.filter((p) => p > 30100);
  assert.deepEqual(compare(late, weak.map((p) => p + 20000).filter((p) => p > 30100)), { missed: 0, extra: 0 });
});

test("a flat or faintly noisy signal has no beats", () => {
  assert.deepEqual(detect(ecg([], { durationMs: 20000 })).peaks, []);
  assert.deepEqual(detect(ecg([], { durationMs: 20000, noise: 15, wander: 500 })).peaks, []);
});

test("the live rate goes blank when beats stop", () => {
  const samples = ecg(every(1000, 10000), { durationMs: 14000 });
  const detector = detect(samples);
  assert.equal(detector.liveBpm, null);
  assert.equal(Math.round(detector.summary().avgBpm), 60);
});
