import { WebSocket } from "ws";
import { BATCH_MS, batchAt } from "./waveform.js";

const RETRY_MS = [1000, 2000, 4000, 8000];

/** Behaves like the ESP32: connects out, waits for commands and streams batches. */
export class VirtualBelt {
  constructor({ url, deviceId, deviceKey, log = () => {} }) {
    Object.assign(this, { url, deviceId, deviceKey, log });
    this.leadOff = false;
    this.session = null;
    this.skipBatches = 0;
    this.closed = false;
    this.retries = 0;
  }

  connect() {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.on("open", () => {
      this.#send({
        type: "DEVICE_REGISTER",
        deviceId: this.deviceId,
        deviceKey: this.deviceKey,
        source: "simulated",
        leadOff: this.leadOff,
      });
    });
    socket.on("message", (data) => this.#handle(JSON.parse(data.toString())));
    socket.on("error", (error) => this.log(`Connection problem: ${error.code ?? error.message}`));
    socket.on("close", () => {
      this.#endSession();
      if (this.closed) return;
      const delay = this.reconnectDelayMs ?? RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)];
      this.reconnectDelayMs = null;
      this.log(`Disconnected. Trying again in ${delay / 1000} s.`);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    this.#endSession();
    this.socket?.close();
  }

  // --- Faults to test with ---

  setContact(good) {
    this.leadOff = !good;
    this.#send({ type: "DEVICE_STATUS", deviceId: this.deviceId, leadOff: this.leadOff });
  }

  dropBatches(count) {
    if (this.session) this.skipBatches = count;
  }

  dropConnection(forMs) {
    this.reconnectDelayMs = forMs;
    this.socket.terminate();
  }

  // --- Protocol ---

  #handle(message) {
    switch (message.type) {
      case "DEVICE_REGISTERED":
        this.retries = 0;
        this.log(`Registered as ${this.deviceId}. Waiting for Start.`);
        break;
      case "START_SESSION":
        this.#startSession(message.sessionId);
        break;
      case "STOP_SESSION":
        this.#stopSession(message.sessionId);
        break;
      case "ERROR":
        this.log(`Server: ${message.message}`);
        if (message.code === "DEVICE_ALREADY_CONNECTED" || message.code === "DEVICE_REFUSED") this.closed = true;
        break;
    }
  }

  #startSession(sessionId) {
    this.#endSession();
    this.skipBatches = 0;
    this.session = { sessionId, nextSeq: 0, startedAt: performance.now() };
    this.#send({ type: "SESSION_STARTED", deviceId: this.deviceId, sessionId });
    this.session.timer = setInterval(() => this.#sendDueBatches(), BATCH_MS);
    this.log("Recording.");
  }

  // Timers run late, so send every batch that is due rather than one per tick.
  #sendDueBatches() {
    const due = Math.floor((performance.now() - this.session.startedAt) / BATCH_MS);
    while (this.session.nextSeq < due) {
      const batch = batchAt(this.session.nextSeq++, this.leadOff);
      if (this.skipBatches > 0) {
        this.skipBatches--;
        continue;
      }
      this.#send({ type: "ECG_DATA", deviceId: this.deviceId, sessionId: this.session.sessionId, ...batch });
    }
  }

  #stopSession(sessionId) {
    if (this.session?.sessionId !== sessionId) return;
    this.#sendDueBatches();
    const lastSeq = this.session.nextSeq - 1;
    this.#endSession();
    this.#send({ type: "SESSION_STOPPED", deviceId: this.deviceId, sessionId, lastSeq });
    this.log(`Stopped after ${lastSeq + 1} batches. Waiting for Start.`);
  }

  #endSession() {
    clearInterval(this.session?.timer);
    this.session = null;
  }

  #send(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
