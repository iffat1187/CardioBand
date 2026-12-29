import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { afterEach, beforeEach, test } from "node:test";
import { WebSocket } from "ws";
import { attachWebSocketServer } from "../websocket/wsServer.js";

const deviceId = "CB-10001";
const deviceKey = "belt-key";
let server;
let hub;
let store;
let url;
let sockets;

// Stands in for the database. The api tests use the real one.
function fakeStore() {
  const owners = new Map([[deviceId, 1], ["CB-10002", 2]]);
  return {
    owners,
    saved: [],
    failSaves: false,
    verifyKey: async (id, key) => owners.has(id) && key === deviceKey,
    ownerOf: async (id) => owners.get(id) ?? null,
    authenticate: async (token) => {
      const id = Number(/^user-(\d)$/.exec(token)?.[1]);
      return id ? { id, expiresAt: Date.now() + (store.loginMs ?? 60_000) } : null;
    },
    async saveReport(recording) {
      if (this.failSaves) throw new Error("test: database is down");
      this.saved.push(recording);
      return this.saved.length;
    },
  };
}

beforeEach(async () => {
  sockets = [];
  store = fakeStore();
  server = createServer();
  hub = attachWebSocketServer(server, { store, startTimeoutMs: 80, stopTimeoutMs: 80, helloTimeoutMs: 200, maxRecordingMs: 100 });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `ws://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  for (const { socket } of sockets) socket.terminate();
  hub.close();
  server.close();
  await once(server, "close");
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

async function belt({ leadOff = false, id = deviceId } = {}) {
  const peer = await connect();
  peer.send({ type: "DEVICE_REGISTER", deviceId: id, deviceKey, source: "simulated", leadOff });
  await peer.next("DEVICE_REGISTERED");
  return peer;
}

async function browser({ token = "user-1", id = deviceId } = {}) {
  const peer = await connect();
  peer.send({ type: "CLIENT_SUBSCRIBE", deviceId: id, token });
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
  const { summary, saveState } = await web.next("SESSION_SUMMARY");
  assert.equal(saveState, "saving");
  assert.deepEqual(await web.next("REPORT_READY"), { type: "REPORT_READY", sessionId, reportId: 1 });
  assert.equal(summary.durationMs, 40);
  assert.equal(summary.partial, false);
  assert.equal(summary.source, "simulated");
  stop(web, sessionId);
  assert.deepEqual(await web.next("SESSION_SUMMARY"), { type: "SESSION_SUMMARY", summary, saveState: "saved", reportId: 1 });
  assert.equal(store.saved.length, 1);
  assert.equal(store.saved[0].userId, 1);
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
  assert.equal(again.first.lastResult.summary.sessionId, sessionId);
  assert.equal(again.first.lastResult.summary.reason, "browser_disconnected");
});

test("a belt that never confirms End leaves a partial summary", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  stop(web, sessionId);
  assert.equal((await web.next("SESSION_SUMMARY")).summary.reason, "stop_timeout");
});

test("refuses a second belt with the same ID, an unknown belt and a wrong key", async () => {
  await belt();
  for (const [id, key, code] of [
    [deviceId, deviceKey, "DEVICE_ALREADY_CONNECTED"],
    ["CB-99999", deviceKey, "DEVICE_REFUSED"],
    ["CB-10002", "wrong", "DEVICE_REFUSED"],
  ]) {
    const other = await connect();
    other.send({ type: "DEVICE_REGISTER", deviceId: id, deviceKey: key, source: "belt", leadOff: false });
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
  await assert.rejects(connect({ origin: "null" }), /401/); // a web page opened from disk
  await connect({ origin: "file://" }); // the ESP32's WebSocket library
  const local = await connect({ origin: "http://localhost:5173" });
  local.send("x".repeat(20000));
  const [code] = await once(local.socket, "close");
  assert.equal(code, 1009);
});

test("one user cannot subscribe to, start or stop another user's belt", async () => {
  const device = await belt();
  const web = await browser();
  const other = await connect();
  other.send({ type: "CLIENT_SUBSCRIBE", deviceId, token: "user-2" });
  assert.equal((await other.next("ERROR")).code, "NOT_PAIRED");
  await once(other.socket, "close");

  const sessionId = await startRecording(web, device);
  const neighbour = await browser({ token: "user-2", id: "CB-10002" });
  start(neighbour, "r9");
  assert.equal((await neighbour.next("ERROR")).code, "NOT_ALLOWED");
  stop(neighbour, sessionId);
  assert.equal((await neighbour.next("ERROR")).code, "NOT_ALLOWED");
  ecg(device, sessionId, 0);
  await web.next("ECG_DATA");
  assert.deepEqual(neighbour.messages, []);
});

test("refuses a bad login, an expired one and a silent connection", async () => {
  const bad = await connect();
  bad.send({ type: "CLIENT_SUBSCRIBE", deviceId, token: "nonsense" });
  assert.equal((await bad.next("ERROR")).code, "LOGIN_REQUIRED");
  store.loginMs = 50;
  const brief = await browser();
  assert.equal((await brief.next("ERROR")).code, "LOGIN_REQUIRED");
  const silent = await connect();
  await once(silent.socket, "close");
});

test("a new owner does not see the former owner's last recording", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  await web.next("ECG_DATA");
  store.owners.set(deviceId, 2);
  hub.revoke(deviceId);
  assert.equal((await web.next("ERROR")).code, "NOT_PAIRED");
  await once(web.socket, "close");
  assert.equal(store.saved[0].userId, 1); // kept for the former owner
  const next = await browser({ token: "user-2" });
  assert.deepEqual([next.first.state, next.first.lastResult], ["idle", null]);
});

test("a failed save is reported and can be retried by its owner only", async () => {
  const device = await belt();
  const web = await browser();
  store.failSaves = true;
  const sessionId = await startRecording(web, device);
  ecg(device, sessionId, 0);
  await web.next("ECG_DATA");
  stop(web, sessionId);
  device.send({ type: "SESSION_STOPPED", sessionId, lastSeq: 0 });
  assert.deepEqual((await web.next("ERROR")).code, "SAVE_FAILED");
  await assert.rejects(hub.retrySave(1, sessionId));
  store.failSaves = false;
  assert.equal(await hub.retrySave(2, sessionId), null);
  assert.equal(await hub.retrySave(1, sessionId), 1);
  assert.equal((await web.next("REPORT_READY")).reportId, 1);
});

test("a recording stops by itself at the time limit", async () => {
  const device = await belt();
  const web = await browser();
  const sessionId = await startRecording(web, device);
  for (let seq = 0; seq < 5; seq++) ecg(device, sessionId, seq);
  await device.next("STOP_SESSION");
  device.send({ type: "SESSION_STOPPED", sessionId, lastSeq: 4 });
  const { summary } = await web.next("SESSION_SUMMARY");
  assert.deepEqual([summary.partial, summary.reason], [false, "time_limit"]);
});
