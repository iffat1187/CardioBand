import assert from "node:assert/strict";
import { test } from "node:test";
import { EcgBuffer } from "../src/services/ecgBuffer.js";
import { canEnd, canStart, formatElapsed, initialState, reducer, statusMessage } from "../src/services/session.js";

const status = (extra) => ({
  type: "DEVICE_STATUS", online: true, source: "simulated", leadOff: false,
  state: "idle", sessionId: null, elapsedMs: null, ...extra,
});
const recording = status({ state: "recording", sessionId: "s1", elapsedMs: 0 });
const summary = { sessionId: "s1", durationMs: 4000 };

function run(...steps) {
  return steps.reduce((state, [now, action]) => {
    const isMessage = action.type === action.type.toUpperCase();
    return reducer(state, isMessage ? { type: "message", message: action, now } : { ...action, now });
  }, initialState);
}
const ready = [[0, { type: "opened" }], [0, status({ lastSummary: null })]];

test("Start is available only when the belt is online, idle and in contact", () => {
  assert.equal(canStart(initialState), false);
  assert.equal(canStart(run(...ready)), true);
  assert.equal(canStart(run(...ready, [1, status({ online: false })])), false);
  assert.equal(canStart(run(...ready, [1, status({ leadOff: true })])), false);
  assert.equal(canStart(run(...ready, [1, { type: "startRequested" }])), false);
});

test("the timer starts on the belt's confirmation, not on the press", () => {
  const pressed = run(...ready, [100, { type: "startRequested" }]);
  assert.equal(pressed.startedAt, null);
  assert.equal(reducer(pressed, { type: "message", message: recording, now: 700 }).startedAt, 700);
});

test("End freezes the timer even if an older status arrives late", () => {
  const state = run(...ready, [1000, recording], [4000, { type: "endRequested" }], [4010, { ...recording, elapsedMs: 3010 }]);
  assert.deepEqual([state.phase, state.startedAt, state.elapsedMs], ["stopping", null, 3000]);
  assert.equal(canEnd(state), false);
});

test("contact loss blanks BPM and keeps End and the timer working", () => {
  const state = run(...ready, [0, recording], [5, { type: "bpm", bpm: 60 }], [10, { ...recording, leadOff: true, elapsedMs: 10 }]);
  assert.equal(state.bpm, null);
  assert.equal(state.startedAt, 0);
  assert.equal(canEnd(state), true);
  assert.equal(statusMessage(state).text, "Adjust the belt. BPM is paused.");
});

test("a new recording clears the previous result", () => {
  const state = run(...ready, [0, recording], [9, { type: "SESSION_SUMMARY", summary }], [20, { ...recording, sessionId: "s2" }]);
  assert.deepEqual([state.summary, state.bpm, state.startedAt], [null, null, 20]);
});

test("an interrupted recording is found again after reconnecting, or reported lost", () => {
  const lost = [...ready, [0, recording], [4100, { type: "closed" }]];
  assert.equal(statusMessage(run(...lost)).text, "Recording interrupted. Checking saved data…");
  const found = run(...lost, [5000, { type: "opened" }], [5000, status({ lastSummary: summary })]);
  assert.deepEqual([found.phase, found.summary, found.elapsedMs], ["idle", summary, 4000]);
  const gone = run(...lost, [5000, { type: "opened" }], [5000, status({ lastSummary: null })]);
  assert.match(statusMessage(gone).text, /could not be recovered/);
});

test("the buffer never holds more than ten seconds and clears", () => {
  const buffer = new EcgBuffer();
  for (let seq = 0; seq < 1500; seq++) {
    buffer.push({ tsMs: seq * 20, sampleRateHz: 250, samples: [1, 2, 3, 4, 5], leadOff: false });
    assert.ok(buffer.sampleCount <= 2500);
  }
  assert.equal(buffer.sampleCount, 2500);
  buffer.clear();
  assert.deepEqual([buffer.sampleCount, buffer.endMs], [0, 0]);
});

test("a gap stays shaded after the data before it leaves the window", () => {
  const buffer = new EcgBuffer();
  const push = (seq, leadOff = false) =>
    buffer.push({ tsMs: seq * 20, sampleRateHz: 250, samples: [1, 2, 3, 4, 5], leadOff });
  push(0);
  for (let seq = 50; seq < 530; seq++) push(seq); // the window now starts at 600 ms
  assert.deepEqual(buffer.unusableSpans(), [{ startMs: 20, endMs: 1000 }]);
  for (let seq = 530; seq < 540; seq++) push(seq, true);
  assert.deepEqual(buffer.unusableSpans()[1], { startMs: 10600, endMs: 10800 });
});

test("elapsed time is HH:MM:SS", () => {
  assert.equal(formatElapsed(3_723_999), "01:02:03");
});
