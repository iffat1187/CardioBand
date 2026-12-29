import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { WebSocketServer } from "ws";
import { VirtualBelt } from "../virtualBelt.js";
import { batchAt, sampleAt } from "../waveform.js";

test("30 seconds is 1,500 batches and 7,500 samples with 30 peaks one second apart", () => {
  const batches = Array.from({ length: 1500 }, (_, seq) => batchAt(seq));
  const samples = batches.flatMap((b) => b.samples);
  assert.equal(samples.length, 7500);
  assert.equal(batches.at(-1).tsMs, 29980);
  const top = Math.max(...samples);
  const peaks = samples.flatMap((v, i) => (v === top ? [i * 4] : []));
  assert.deepEqual(peaks, Array.from({ length: 30 }, (_, i) => i * 1000 + 400));
  assert.equal(sampleAt(0), sampleAt(250));
});

test("waits for Start, streams in order, stops on command and starts again from zero", async (t) => {
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(wss, "listening");
  const belt = new VirtualBelt({ url: `ws://127.0.0.1:${wss.address().port}`, deviceId: "CB-10001" });
  t.after(() => {
    belt.close();
    wss.close();
  });
  belt.connect();
  const [socket] = await once(wss, "connection");
  const received = [];
  socket.on("message", (data) => received.push(JSON.parse(data)));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  await wait(100);
  assert.deepEqual(received.map((m) => m.type), ["DEVICE_REGISTER"]);

  for (const sessionId of ["s1", "s2"]) {
    received.length = 0;
    socket.send(JSON.stringify({ type: "START_SESSION", sessionId }));
    await wait(300);
    socket.send(JSON.stringify({ type: "STOP_SESSION", sessionId }));
    await wait(100);
    const data = received.filter((m) => m.type === "ECG_DATA");
    assert.equal(received[0].type, "SESSION_STARTED");
    assert.ok(data.length >= 10, `only ${data.length} batches`);
    assert.deepEqual(data.map((m) => m.seq), data.map((_, i) => i));
    assert.ok(data.every((m) => m.sessionId === sessionId));
    assert.deepEqual(
      { type: received.at(-1).type, lastSeq: received.at(-1).lastSeq },
      { type: "SESSION_STOPPED", lastSeq: data.length - 1 },
    );
  }
});
