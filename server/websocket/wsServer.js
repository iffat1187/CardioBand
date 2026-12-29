import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { Recording } from "../services/recording.js";
import { parseMessage } from "./messages.js";

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const ERRORS = {
  BAD_MESSAGE: "The message is not valid JSON.",
  UNKNOWN_TYPE: "The message type is not supported.",
  NOT_ALLOWED: "This connection cannot send that message.",
  INVALID_FIELDS: "The message has missing or invalid fields.",
  DEVICE_REFUSED: "The belt ID or key is wrong.",
  LOGIN_REQUIRED: "Your login has expired. Log in again.",
  NOT_PAIRED: "This belt is not linked to your account.",
  SERVER_ERROR: "Something went wrong. Try again.",
  SAVE_FAILED: "The recording could not be saved.",
  DEVICE_ALREADY_CONNECTED: "A belt with this ID is already connected.",
  DEVICE_OFFLINE: "Belt offline. Check power and Wi-Fi.",
  DEVICE_BUSY: "The belt is already recording.",
  POOR_CONTACT: "Adjust the belt before you start.",
  START_TIMEOUT: "The belt did not respond. Try again.",
  SESSION_NOT_FOUND: "That recording is no longer active.",
  NO_DATA: "The recording ended before any data arrived.",
};

// Finished recordings that the database has not accepted, kept for a retry.
const MAX_UNSAVED = 20;

/**
 * `store` connects this file to the database:
 *   verifyKey(deviceId, key), ownerOf(deviceId), authenticate(token), saveReport(recording)
 */
export function attachWebSocketServer(httpServer, options) {
  const {
    store,
    allowedOrigins = [],
    startTimeoutMs = 5000,
    stopTimeoutMs = 5000,
    heartbeatMs = 5000,
    helloTimeoutMs = 10_000,
    maxRecordingMs = 30 * 60 * 1000,
  } = options;

  const unsaved = new Map(); // sessionId -> { userId, summary, trace }

  const devices = new Map(); // filled as belts and browsers connect

  function deviceFor(id) {
    if (!devices.has(id)) {
      devices.set(id, {
        id,
        socket: null,
        source: null,
        leadOff: false,
        state: "idle", // idle | starting | recording | stopping
        recording: null,
        requestId: null,
        timer: null,
        last: null, // { userId, summary, reportId, saveState }
        subscribers: new Set(),
      });
    }
    return devices.get(id);
  }

  const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: 16 * 1024,
    // Browsers always send their page's Origin. Belts send none, or "file://" from
    // the ArduinoWebSockets library, which no browser sends.
    verifyClient: ({ origin, req }) =>
      !origin || origin === "file://" || LOCAL_ORIGIN.test(origin) || allowedOrigins.includes(origin) || isSameHost(origin, req),
  });

  function send(socket, message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function sendError(socket, code, extra = {}) {
    send(socket, { type: "ERROR", code, message: ERRORS[code], ...extra });
  }

  function broadcast(device, message) {
    const text = JSON.stringify(message);
    for (const socket of device.subscribers) {
      if (socket.readyState === WebSocket.OPEN) socket.send(text);
    }
  }

  function broadcastTo(device, userId, message) {
    for (const socket of device.subscribers) {
      if (socket.user.id === userId) send(socket, message);
    }
  }

  function broadcastError(device, code, extra) {
    for (const socket of device.subscribers) sendError(socket, code, extra);
  }

  function statusOf(device) {
    return {
      type: "DEVICE_STATUS",
      deviceId: device.id,
      online: device.socket !== null,
      source: device.source,
      leadOff: device.leadOff,
      state: device.state,
      sessionId: device.recording?.sessionId ?? null,
      elapsedMs: device.state === "recording" ? Date.now() - device.recording.startedAt.getTime() : null,
    };
  }

  const broadcastStatus = (device) => broadcast(device, statusOf(device));

  function setTimer(device, ms, callback) {
    clearTimeout(device.timer);
    device.timer = setTimeout(callback, ms);
  }

  function returnToIdle(device) {
    clearTimeout(device.timer);
    device.timer = null;
    device.state = "idle";
    device.recording = null;
    device.requestId = null;
  }

  function cancelStart(device, code) {
    const { sessionId } = device.recording;
    send(device.socket, { type: "STOP_SESSION", deviceId: device.id, sessionId });
    returnToIdle(device);
    broadcastError(device, code, { sessionId });
    broadcastStatus(device);
  }

  function finalize(device, { partial, reason = null }) {
    const { recording } = device;
    returnToIdle(device);
    if (recording.sampleCount === 0) {
      broadcastError(device, "NO_DATA", { sessionId: recording.sessionId });
    } else {
      const summary = recording.summary({ partial, reason });
      const { userId, trace } = recording;
      device.last = { userId, summary, reportId: null, saveState: "saving" };
      broadcastTo(device, userId, { type: "SESSION_SUMMARY", ...resultFor(device, userId) });
      unsaved.set(summary.sessionId, { userId, summary, trace, deviceId: device.id });
      if (unsaved.size > MAX_UNSAVED) unsaved.delete(unsaved.keys().next().value);
      save(summary.sessionId).catch(() => {}); // already reported to the browser
    }
    broadcastStatus(device);
  }

  function resultFor(device, userId) {
    if (device.last?.userId !== userId) return null;
    const { summary, reportId, saveState } = device.last;
    return { summary, reportId, saveState };
  }

  async function save(sessionId) {
    const { deviceId, ...recording } = unsaved.get(sessionId);
    const device = devices.get(deviceId);
    const isLast = () => device.last?.summary.sessionId === sessionId;
    try {
      const reportId = await store.saveReport(recording);
      unsaved.delete(sessionId);
      if (isLast()) Object.assign(device.last, { reportId, saveState: "saved" });
      broadcastTo(device, recording.userId, { type: "REPORT_READY", sessionId, reportId });
      return reportId;
    } catch (error) {
      console.error(`Saving recording ${sessionId} failed: ${error.code ?? error.message}`);
      if (isLast()) device.last.saveState = "failed";
      broadcastTo(device, recording.userId, { type: "ERROR", code: "SAVE_FAILED", message: ERRORS.SAVE_FAILED, sessionId });
      throw error;
    }
  }

  // --- Messages from the belt ---

  async function registerDevice(socket, message) {
    if (!(await store.verifyKey(message.deviceId, message.deviceKey))) return refuse(socket, "DEVICE_REFUSED");
    if (socket.readyState !== WebSocket.OPEN) return;
    const device = deviceFor(message.deviceId);
    if (device.socket) return refuse(socket, "DEVICE_ALREADY_CONNECTED");
    clearTimeout(socket.helloTimer);
    Object.assign(socket, { role: "device", device });
    device.socket = socket;
    device.source = message.source;
    device.leadOff = message.leadOff;
    send(socket, { type: "DEVICE_REGISTERED", deviceId: device.id });
    broadcastStatus(device);
  }

  function refuse(socket, code) {
    sendError(socket, code);
    socket.close(1008, code);
  }

  function setContact(device, leadOff) {
    if (device.leadOff === leadOff) return;
    device.leadOff = leadOff;
    broadcastStatus(device);
  }

  const deviceHandlers = {
    DEVICE_STATUS: (device, { leadOff }) => setContact(device, leadOff),

    SESSION_STARTED(device, { sessionId }) {
      if (device.recording?.sessionId !== sessionId) {
        // A start that was cancelled or timed out. Make sure that the belt stops.
        send(device.socket, { type: "STOP_SESSION", deviceId: device.id, sessionId });
        return;
      }
      if (device.state !== "starting") return;
      clearTimeout(device.timer);
      device.state = "recording";
      device.recording.startedAt = new Date();
      broadcast(device, { type: "SESSION_STARTED", deviceId: device.id, sessionId });
      broadcastStatus(device);
    },

    ECG_DATA(device, message) {
      const { recording, state } = device;
      if (state !== "recording" && state !== "stopping") return;
      if (recording.sessionId !== message.sessionId) return;
      const wallMs = Date.now() - recording.startedAt.getTime();
      if (message.tsMs > wallMs + 10_000) return; // not a time since the session began
      const result = recording.addBatch(message);
      if (!result) return;
      setContact(device, message.leadOff);
      const { seq, tsMs, sampleRateHz, samples, leadOff } = message;
      broadcast(device, {
        type: "ECG_DATA",
        deviceId: device.id,
        sessionId: recording.sessionId,
        seq, tsMs, sampleRateHz, samples, leadOff,
        bpm: result.bpm,
        gapMs: result.gapMs,
      });
      if (state === "recording" && recording.endMs >= maxRecordingMs) stopRecording(device, "time_limit");
    },

    SESSION_STOPPED(device, { sessionId, lastSeq }) {
      if (device.recording?.sessionId !== sessionId) return;
      if (device.state === "starting") return;
      device.recording.closeAt(lastSeq);
      // A belt that stops without being asked has cut the recording short.
      const asked = device.state === "stopping";
      finalize(device, { partial: !asked, reason: asked ? device.stopReason : "device_stopped" });
    },
  };

  function deviceClosed(device) {
    device.socket = null;
    device.leadOff = false;
    if (device.state === "starting") {
      returnToIdle(device);
      broadcastError(device, "DEVICE_OFFLINE");
      broadcastStatus(device);
    } else if (device.state === "idle") {
      broadcastStatus(device);
    } else {
      finalize(device, { partial: true, reason: "device_disconnected" });
    }
  }

  // --- Messages from the browser ---

  async function subscribe(socket, { deviceId, token }) {
    const user = await store.authenticate(token);
    if (!user) return refuse(socket, "LOGIN_REQUIRED");
    if ((await store.ownerOf(deviceId)) !== user.id) return refuse(socket, "NOT_PAIRED");
    if (socket.readyState !== WebSocket.OPEN) return;
    clearTimeout(socket.helloTimer);
    const device = deviceFor(deviceId);
    Object.assign(socket, { role: "browser", device, user });
    socket.expiryTimer = setTimeout(() => refuse(socket, "LOGIN_REQUIRED"), user.expiresAt - Date.now());
    device.subscribers.add(socket);
    // lastResult lets a browser that lost its connection find the recording.
    send(socket, { ...statusOf(device), lastResult: resultFor(device, user.id) });
  }

  const browserHandlers = {
    async START_SESSION(socket, device, { requestId }) {
      const isOwner = (await store.ownerOf(device.id)) === socket.user.id;
      if (!isOwner || !device.subscribers.has(socket)) return refuse(socket, "NOT_PAIRED");
      if (device.requestId === requestId) return; // a repeat of the same request
      const refusal =
        !device.socket ? "DEVICE_OFFLINE"
        : device.state !== "idle" ? "DEVICE_BUSY"
        : device.leadOff ? "POOR_CONTACT"
        : null;
      if (refusal) {
        sendError(socket, refusal, { requestId });
        send(socket, statusOf(device));
        return;
      }
      const sessionId = randomUUID();
      device.state = "starting";
      device.requestId = requestId;
      device.recording = new Recording({
        sessionId, deviceId: device.id, userId: socket.user.id, source: device.source,
      });
      setTimer(device, startTimeoutMs, () => cancelStart(device, "START_TIMEOUT"));
      send(device.socket, { type: "START_SESSION", deviceId: device.id, sessionId });
      broadcastStatus(device);
    },

    STOP_SESSION(socket, device, { sessionId }) {
      if (device.recording?.sessionId !== sessionId) {
        const result = resultFor(device, socket.user.id);
        if (result?.summary.sessionId === sessionId) {
          send(socket, { type: "SESSION_SUMMARY", ...result });
        } else {
          sendError(socket, "SESSION_NOT_FOUND", { sessionId });
        }
        return;
      }
      if (device.state === "recording") stopRecording(device);
    },
  };

  function stopRecording(device, reason = null) {
    device.stopReason = reason;
    device.state = "stopping";
    setTimer(device, stopTimeoutMs, () => finalize(device, { partial: true, reason: "stop_timeout" }));
    send(device.socket, { type: "STOP_SESSION", deviceId: device.id, sessionId: device.recording.sessionId });
    broadcastStatus(device);
  }

  function browserClosed(socket, device) {
    device.subscribers.delete(socket);
    if (device.subscribers.size > 0) return;
    // Nobody is watching. Stop the belt and keep what was recorded as partial.
    if (device.state === "starting") {
      cancelStart(device, "START_TIMEOUT");
    } else if (device.state === "recording") {
      send(device.socket, { type: "STOP_SESSION", deviceId: device.id, sessionId: device.recording.sessionId });
      finalize(device, { partial: true, reason: "browser_disconnected" });
    }
  }

  // --- Connections ---

  function handle(socket, data, isBinary) {
    const { message, error } = parseMessage(data, isBinary, socket.role);
    if (error) return sendError(socket, error);
    if (message.type === "DEVICE_REGISTER") return registerDevice(socket, message);
    if (message.type === "CLIENT_SUBSCRIBE") {
      return socket.role ? sendError(socket, "NOT_ALLOWED") : subscribe(socket, message);
    }
    if (socket.role === "device") return deviceHandlers[message.type](socket.device, message);
    if (message.deviceId !== socket.device.id) return sendError(socket, "NOT_ALLOWED");
    return browserHandlers[message.type](socket, socket.device, message);
  }

  wss.on("connection", (socket) => {
    Object.assign(socket, { role: null, device: null, user: null, alive: true });
    socket.helloTimer = setTimeout(() => socket.close(1008, "No login"), helloTimeoutMs);
    // Some steps wait for the database, so handle one message at a time.
    let queue = Promise.resolve();
    const enqueue = (work) => {
      queue = queue.then(work).catch((error) => {
        console.error(`WebSocket message failed: ${error.stack}`);
        sendError(socket, "SERVER_ERROR");
      });
    };
    socket.on("pong", () => { socket.alive = true; });
    socket.on("error", (error) => console.warn(`WebSocket error: ${error.code ?? error.message}`));
    socket.on("message", (data, isBinary) => {
      enqueue(() => (socket.readyState === WebSocket.OPEN || socket.role === "device" ? handle(socket, data, isBinary) : null));
    });
    socket.on("close", () => {
      clearTimeout(socket.helloTimer);
      clearTimeout(socket.expiryTimer);
      enqueue(() => {
        if (socket.role === "device") deviceClosed(socket.device);
        if (socket.role === "browser") browserClosed(socket, socket.device);
      });
    });
  });

  // A silent connection is dropped after at most two beats of this timer.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.alive) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.ping();
    }
  }, heartbeatMs);

  wss.on("close", () => {
    clearInterval(heartbeat);
    for (const device of devices.values()) clearTimeout(device.timer);
  });

  return {
    close: () => wss.close(),

    isBusy: (deviceId) => (devices.get(deviceId)?.state ?? "idle") !== "idle",

    /** Call after a belt is unlinked. Its former owner stops receiving at once. */
    revoke(deviceId) {
      const device = devices.get(deviceId);
      if (!device) return;
      for (const socket of [...device.subscribers]) {
        refuse(socket, "NOT_PAIRED");
        browserClosed(socket, device);
      }
    },

    /** Call after a password reset. */
    disconnectUser(userId) {
      for (const socket of wss.clients) {
        if (socket.user?.id === userId) refuse(socket, "LOGIN_REQUIRED");
      }
    },

    /** Returns the report id, or null when this user has no such recording. */
    async retrySave(userId, sessionId) {
      return unsaved.get(sessionId)?.userId === userId ? save(sessionId) : null;
    },
  };
}

function isSameHost(origin, req) {
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}
