import assert from "node:assert/strict";
import { test } from "node:test";
import { Recording } from "../services/recording.js";

// Flat signal with a one-sample peak every `beatMs`. Five samples cover 20 ms.
function batch(seq, { leadOff = false, beatMs = 1000 } = {}) {
  const samples = Array.from({ length: 5 }, (_, i) => {
    if (leadOff) return 4095;
    return (seq * 20 + i * 4) % beatMs === 400 ? 3000 : 2048;
  });
  return { seq, tsMs: seq * 20, sampleRateHz: 250, samples, leadOff };
}

function record(from, to, recording = new Recording({ sessionId: "s1" }), options) {
  let last;
  for (let seq = from; seq < to; seq++) last = recording.addBatch(batch(seq, options));
  return { recording, last };
}

test("a one-second beat interval gives 60 BPM", () => {
  const { recording, last } = record(0, 1500);
  const summary = recording.summary({ partial: false });
  assert.equal(last.bpm, 60);
  assert.deepEqual([summary.avgBpm, summary.minBpm, summary.maxBpm], [60, 60, 60]);
  assert.equal(summary.durationMs, 30000);
  assert.equal(summary.sampleCount, 7500);
  assert.equal(summary.coveragePercent, 100);
  assert.deepEqual(summary.gaps, []);
});

test("six seconds of lost contact in 30 gives 80% coverage and no false beats", () => {
  const { recording } = record(0, 500);
  const { last } = record(500, 800, recording, { leadOff: true });
  assert.equal(last.bpm, null);
  record(800, 1500, recording);
  const summary = recording.summary({ partial: false });
  assert.equal(summary.coveragePercent, 80);
  assert.equal(summary.maxBpm, 60);
  assert.deepEqual(summary.gaps, [{ reason: "contact", startMs: 10000, endMs: 16000 }]);
});

test("BPM stays blank after contact returns until two new beats arrive", () => {
  const { recording } = record(0, 100);
  record(100, 110, recording, { leadOff: true });
  assert.equal(record(110, 150, recording).last.bpm, null); // one beat, at 2,400 ms
  assert.equal(record(150, 180, recording).last.bpm, 60); // the next, at 3,400 ms
});

test("a missing batch is a gap that no beat interval crosses", () => {
  const { recording } = record(0, 60); // one beat, at 400 ms
  const { last } = record(65, 100, recording); // one beat, at 1,400 ms
  assert.equal(last.bpm, null);
  const summary = recording.summary({ partial: false });
  assert.equal(summary.avgBpm, null);
  assert.deepEqual(summary.gaps, [{ reason: "missing", startMs: 1200, endMs: 1300 }]);
  assert.equal(summary.coveragePercent, 95);
});

test("duplicate, stale and overlapping batches change nothing", () => {
  const { recording } = record(0, 100);
  const before = recording.summary({ partial: false });
  assert.equal(recording.addBatch(batch(99)), null);
  assert.equal(recording.addBatch(batch(3)), null);
  assert.equal(recording.addBatch({ ...batch(100), tsMs: 40 }), null);
  assert.deepEqual(recording.summary({ partial: false }), before);
});

test("batches lost at the very end count against coverage", () => {
  const { recording } = record(0, 80);
  recording.closeAt(99);
  const summary = recording.summary({ partial: false });
  assert.equal(summary.durationMs, 2000);
  assert.equal(summary.coveragePercent, 80);
});

test("a flat signal has no BPM rather than zero", () => {
  const recording = new Recording({ sessionId: "s1" });
  for (let seq = 0; seq < 500; seq++) {
    recording.addBatch({ ...batch(seq), samples: [2048, 2048, 2048, 2048, 2048] });
  }
  assert.equal(recording.summary({ partial: false }).avgBpm, null);
});
