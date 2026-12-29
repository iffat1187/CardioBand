import assert from "node:assert/strict";
import { test } from "node:test";
import { batchAt } from "../../simulator/waveform.js"; // one beat per second, the first at 400 ms
import { Recording } from "../services/recording.js";

function record(from, to, recording = new Recording({ sessionId: "s1" }), { leadOff = false } = {}) {
  let last;
  for (let seq = from; seq < to; seq++) last = recording.addBatch(batchAt(seq, leadOff));
  return { recording, last };
}

test("a one-second beat interval gives 60 BPM", () => {
  const { recording, last } = record(0, 1500);
  const summary = recording.summary({ partial: false });
  assert.equal(last.bpm, 60);
  assert.deepEqual([summary.avgBpm, summary.minBpm, summary.maxBpm], [60, 60, 60]);
  assert.equal(summary.durationMs, 30000);
  assert.equal(recording.sampleCount, 7500);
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

test("BPM stays blank after contact returns until there are new beats", () => {
  const { recording, last } = record(0, 250);
  assert.equal(last.bpm, 60);
  assert.equal(record(250, 260, recording, { leadOff: true }).last.bpm, null);
  assert.equal(record(260, 300, recording).last.bpm, null);
  assert.equal(record(300, 420, recording).last.bpm, 60);
});

test("a missing batch is a gap that no beat interval crosses", () => {
  const { recording } = record(0, 210); // beats at 0.4 to 3.4 s, then 0.4 s are lost
  record(230, 420, recording); // beats from 5.4 s
  const summary = recording.summary({ partial: false });
  assert.deepEqual(summary.gaps, [{ reason: "missing", startMs: 4200, endMs: 4600 }]);
  assert.ok(Math.abs(summary.coveragePercent - (100 * 8000) / 8400) < 1e-9);
  assert.deepEqual([summary.minBpm, summary.maxBpm], [60, 60]); // 3.4 to 5.4 s would give 30
});

test("a belt clock that drifts or rounds makes no gaps", () => {
  const recording = new Recording({ sessionId: "s1" });
  for (let seq = 0; seq < 1500; seq++) {
    // 0.5% slow, in whole milliseconds, up to 2 ms early or late
    const tsMs = Math.max(0, Math.round(seq * 20.1) + (seq % 5) - 2);
    assert.ok(recording.addBatch({ ...batchAt(seq), tsMs }), `batch ${seq}`);
  }
  const summary = recording.summary({ partial: false });
  assert.deepEqual(summary.gaps, []);
  assert.equal(Math.round(summary.coveragePercent), 100);
  assert.ok(Math.abs(summary.avgBpm - 60 / 1.005) < 0.3, `${summary.avgBpm}`);
});

test("the trace holds only usable signal, with the time of each stretch", () => {
  const { recording } = record(0, 50);
  record(50, 60, recording, { leadOff: true });
  record(60, 700, recording);
  assert.deepEqual(recording.trace.map((c) => [c.startMs, c.samples.length]), [[0, 250], [1200, 2500], [11200, 700]]);
  assert.deepEqual(recording.trace[1].samples.slice(0, 5), batchAt(60).samples);
});

test("duplicate, stale and overlapping batches change nothing", () => {
  const { recording } = record(0, 100);
  const before = recording.summary({ partial: false });
  assert.equal(recording.addBatch(batchAt(99)), null);
  assert.equal(recording.addBatch(batchAt(3)), null);
  assert.equal(recording.addBatch({ ...batchAt(100), tsMs: 40 }), null);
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
    recording.addBatch({ ...batchAt(seq), samples: [2048, 2048, 2048, 2048, 2048] });
  }
  assert.equal(recording.summary({ partial: false }).avgBpm, null);
});
