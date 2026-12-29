import assert from "node:assert/strict";
import { once } from "node:events";
import { afterEach, beforeEach, test } from "node:test";
import { WebSocket } from "ws";
import { createCardioBandServer } from "../app.js";

const deviceId = "CB-10001";
let server;
let url;
let sockets;

beforeEach(async () => {
  sockets = [];
  server = createCardioBandServer({ startTimeoutMs: 80, stopTimeoutMs: 80 });
  server.httpServer.listen(0, "127.0.0.1");
  await once(server.httpServer, "listening");
  url = `ws://127.0.0.1:${server.httpServer.address().port}`;
});

afterEach(async () => {
  for (const { socket } of sockets) socket.terminate();
  server.wss.close();
  server.httpServer.close();
  await once(server.httpServer, "close");
});

// A connection that keeps every message, so that a test can wait for one.
async function connect(options) {
  const socket = new WebSocket(url, options);
  const messages = [];
  const waiting = new Set();
  socket.on("message", (data) => {
    messages.push(JSON.parse(data));
    for (const check of waiting) check();
  });
  const peer = {
    socket,
    messages,
    send: (message) => socket.send(typeof message === "string" ? message : JSON.stringify(message)),
    /** Removes and returns the first message that matches. */
    next(type, match = () => true) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(check);
          reject(new Error(`No ${type}. Got: ${JSON.stringify(messages)}`));
        }, 1500);
        const check = () => {
          const index = messages.findIndex((m) => m.type === type && match(m));
          if (index < 0) return;
          clearTimeout(timer);
          waiting.delete(check);
          resolve(messages.splice(index, 1)[0]);
        };
        waiting.add(check);
        check();
      });
    },
  };
  sockets.push(peer);
  await once(socket, "open");
  return peer;
}

async function belt({ leadOff = false } = {}) {
  const peer = await connect();
  peer.send({ type: "DEVICE_REGISTER", deviceId, source: "simulated", leadOff });
  await peer.next("DEVICE_REGISTERED");
  return peer;
}

async function browser() {
  const peer = await connect();
  peer.send({ type: "CLIENT_SUBSCRIBE", deviceId });
  peer.first = await peer.next("DEVICE_STATUS");
  return peer;
}

const start = (peer, requestId = "r1") => peer.send({ type: "START_SESSION", deviceId, requestId });
const stop = (peer, sessionId) => peer.send({ type: "STOP_SESSION", deviceId, sessionId });
const ecg = (peer, sessionId, seq, extra) =>
  peer.send({
    type: "ECG_DATA", deviceId, sessionId, seq, tsMs: seq * 20, sampleRateHz: 250,
    samples: [2048, 2048, 2048, 2048, 2048], leadOff: false, ...extra,
  });

async function startRecording(web, device, requestId) {
  start(web, requestId);
  const { sessionId } = await device.next("START_SESSION");
  device.send({ type: "SESSION_STARTED", sessionId });
  await web.next("SESSION_STARTED", (m) => m.sessionId === sessionId);
  return sessionId;
}

test("records, stops and gives the same summary when End is repeated", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  assert.equal((await web.next("ECG_DATA")).bpm, null);
  stop(web, sessionId);
  stop(web, sessionId);
  await device.next("STOP_SESSION");
  ecg(device, sessionId, 1); // the final batch still counts
  device.send({ type: "SESSION_STOPPED", sessionId, lastSeq: 1 });
  const { summary } = await web.next("SESSION_SUMMARY");
  assert.equal(summary.durationMs, 40);
  assert.equal(summary.partial, false);
  assert.equal(summary.source, "simulated");
  stop(web, sessionId);
  assert.deepEqual((await web.next("SESSION_SUMMARY")).summary, summary);
  assert.ok(!device.messages.some((m) => m.type === "STOP_SESSION"));
});

test("a double Start creates one session", async () => {
  const device = await belt();
  const web = await browser();
  start(web, "r1");
  start(web, "r1");
  start(web, "r2");
  assert.equal((await web.next("ERROR")).code, "DEVICE_BUSY");
  await device.next("START_SESSION");
  assert.ok(!device.messages.some((m) => m.type === "START_SESSION"));
});

test("refuses Start when the belt is offline or loose", async () => {
  const web = await browser();
  assert.equal(web.first.online, false);
  start(web);
  assert.equal((await web.next("ERROR")).code, "DEVICE_OFFLINE");
  await belt({ leadOff: true });
  await web.next("DEVICE_STATUS", (m) => m.online && m.leadOff);
  start(web, "r2");
  assert.equal((await web.next("ERROR")).code, "POOR_CONTACT");
});

test("a start without an answer times out and a late answer is stopped", async () => {
  const device = await belt();
  const web = await browser();
  start(web);
  const { sessionId } = await device.next("START_SESSION");
  assert.equal((await web.next("ERROR")).code, "START_TIMEOUT");
  await device.next("STOP_SESSION");
  device.send({ type: "SESSION_STARTED", sessionId });
  assert.equal((await device.next("STOP_SESSION")).sessionId, sessionId);
  assert.ok(!web.messages.some((m) => m.type === "SESSION_STARTED"));
});

test("ignores repeated batches and batches from an earlier session", async () => {
  const device = await belt();
  const web = await browser();
  const first = await startRecording(web, device, "r1");
  ecg(device, first, 0);
  stop(web, first);
  await device.next("STOP_SESSION");
  device.send({ type: "SESSION_STOPPED", sessionId: first, lastSeq: 0 });
  await web.next("SESSION_SUMMARY");
  await web.next("ECG_DATA");

  const second = await startRecording(web, device, "r2");
  assert.notEqual(second, first);
  ecg(device, first, 1);
  ecg(device, second, 0);
  ecg(device, second, 0);
  ecg(device, second, 1);
  await web.next("ECG_DATA", (m) => m.seq === 0 && m.sessionId === second);
  await web.next("ECG_DATA", (m) => m.seq === 1 && m.sessionId === second);
  assert.ok(!web.messages.some((m) => m.type === "ECG_DATA"));
});

test("contact loss during a recording is announced", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0, { leadOff: true });
  await web.next("DEVICE_STATUS", (m) => m.leadOff && m.state === "recording");
});

test("a belt that disconnects leaves one partial summary and returns idle", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  await web.next("ECG_DATA");
  device.socket.terminate();
  const { summary } = await web.next("SESSION_SUMMARY");
  assert.deepEqual([summary.partial, summary.reason], [true, "device_disconnected"]);
  await belt();
  await web.next("DEVICE_STATUS", (m) => m.online && m.state === "idle");
});

test("a disconnect before any data reports failure and no summary", async () => {
  const device = await belt();
  const web = await browser();
  await startRecording(web, device);
  device.socket.terminate();
  assert.equal((await web.next("ERROR")).code, "NO_DATA");
  assert.ok(!web.messages.some((m) => m.type === "SESSION_SUMMARY"));
});

test("a browser that disconnects stops the belt and finds the partial result", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  await web.next("ECG_DATA");
  web.socket.terminate();
  await device.next("STOP_SESSION");
  const again = await browser();
  assert.equal(again.first.state, "idle");
  assert.equal(again.first.lastSummary.sessionId, sessionId);
  assert.equal(again.first.lastSummary.reason, "browser_disconnected");
});

test("a belt that never confirms End leaves a partial summary", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  stop(web, sessionId);
  assert.equal((await web.next("SESSION_SUMMARY")).summary.reason, "stop_timeout");
});

test("refuses a second belt with the same ID and an unknown belt", async () => {
  await belt();
  for (const [id, code] of [[deviceId, "DEVICE_ALREADY_CONNECTED"], ["CB-99999", "UNKNOWN_DEVICE"]]) {
    const other = await connect();
    other.send({ type: "DEVICE_REGISTER", deviceId: id, source: "simulated", leadOff: false });
    assert.equal((await other.next("ERROR")).code, code);
    await once(other.socket, "close");
  }
});

test("refuses malformed, unknown and out-of-role messages", async () => {
  const web = await browser();
  const device = await belt();
  const cases = [
    [web, "{", "BAD_MESSAGE"],
    [web, "null", "UNKNOWN_TYPE"],
    [web, { type: "toString" }, "UNKNOWN_TYPE"],
    [web, { type: "START_SESSION", deviceId }, "INVALID_FIELDS"],
    [web, { type: "START_SESSION", deviceId: "CB-10002", requestId: "r" }, "NOT_ALLOWED"],
    [web, { type: "SESSION_STARTED", sessionId: "s" }, "NOT_ALLOWED"],
    [device, { type: "STOP_SESSION", deviceId, sessionId: "s" }, "NOT_ALLOWED"],
    [device, { type: "ECG_DATA", sessionId: "s", seq: 0, tsMs: 0, sampleRateHz: 250, samples: [9999], leadOff: false }, "INVALID_FIELDS"],
  ];
  for (const [peer, message, code] of cases) {
    peer.send(message);
    assert.equal((await peer.next("ERROR")).code, code);
  }
});

test("refuses web pages from other sites and oversized messages", async () => {
  await assert.rejects(connect({ origin: "https://example.com" }), /401/);
  const local = await connect({ origin: "http://localhost:5173" });
  local.send("x".repeat(20000));
  const [code] = await once(local.socket, "close");
  assert.equal(code, 1009);
});
