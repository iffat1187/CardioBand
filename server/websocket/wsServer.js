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
  UNKNOWN_DEVICE: "This belt is not set up on the server.",
  DEVICE_ALREADY_CONNECTED: "A belt with this ID is already connected.",
  DEVICE_OFFLINE: "Belt offline. Check power and Wi-Fi.",
  DEVICE_BUSY: "The belt is already recording.",
  POOR_CONTACT: "Adjust the belt before you start.",
  START_TIMEOUT: "The belt did not respond. Try again.",
  SESSION_NOT_FOUND: "That recording is no longer active.",
  NO_DATA: "The recording ended before any data arrived.",
};

export function attachWebSocketServer(httpServer, options = {}) {
  const {
    deviceIds = ["CB-10001"],
    startTimeoutMs = 5000,
    stopTimeoutMs = 5000,
    heartbeatMs = 5000,
  } = options;

  const devices = new Map(
    deviceIds.map((id) => [id, {
      id,
      socket: null,
      source: null,
      leadOff: false,
      state: "idle", // idle | starting | recording | stopping
      recording: null,
      requestId: null,
      timer: null,
      lastSummary: null,
      subscribers: new Set(),
    }]),
  );

  const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: 16 * 1024,
    // Belts send no Origin header. Any web page that is not local is refused.
    verifyClient: ({ origin }) => !origin || LOCAL_ORIGIN.test(origin),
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
      device.lastSummary = recording.summary({ partial, reason });
      broadcast(device, { type: "SESSION_SUMMARY", summary: device.lastSummary });
    }
    broadcastStatus(device);
  }

  // --- Messages from the belt ---

  function registerDevice(socket, message) {
    const device = devices.get(message.deviceId);
    const refusal = !device ? "UNKNOWN_DEVICE" : device.socket ? "DEVICE_ALREADY_CONNECTED" : null;
    if (refusal) {
      sendError(socket, refusal);
      socket.close(1008, refusal);
      return;
    }
    Object.assign(socket, { role: "device", device });
    device.socket = socket;
    device.source = message.source;
    device.leadOff = message.leadOff;
    send(socket, { type: "DEVICE_REGISTERED", deviceId: device.id });
    broadcastStatus(device);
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
      });
    },

    SESSION_STOPPED(device, { sessionId, lastSeq }) {
      if (device.recording?.sessionId !== sessionId) return;
      if (device.state === "starting") return;
      device.recording.closeAt(lastSeq);
      // A belt that stops without being asked has cut the recording short.
      const asked = device.state === "stopping";
      finalize(device, { partial: !asked, reason: asked ? null : "device_stopped" });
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

  function subscribe(socket, { deviceId }) {
    const device = devices.get(deviceId);
    if (!device) return sendError(socket, "UNKNOWN_DEVICE");
    if (socket.device && socket.device !== device) return sendError(socket, "NOT_ALLOWED");
    Object.assign(socket, { role: "browser", device });
    device.subscribers.add(socket);
    // lastSummary lets a browser that lost its connection find the result.
    send(socket, { ...statusOf(device), lastSummary: device.lastSummary });
  }

  const browserHandlers = {
    START_SESSION(socket, device, { requestId }) {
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
      device.recording = new Recording({ sessionId, deviceId: device.id, source: device.source });
      setTimer(device, startTimeoutMs, () => cancelStart(device, "START_TIMEOUT"));
      send(device.socket, { type: "START_SESSION", deviceId: device.id, sessionId });
      broadcastStatus(device);
    },

    STOP_SESSION(socket, device, { sessionId }) {
      if (device.recording?.sessionId !== sessionId) {
        if (device.lastSummary?.sessionId === sessionId) {
          send(socket, { type: "SESSION_SUMMARY", summary: device.lastSummary });
        } else {
          sendError(socket, "SESSION_NOT_FOUND", { sessionId });
        }
        return;
      }
      if (device.state === "recording") stopRecording(device);
    },
  };

  function stopRecording(device) {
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

  wss.on("connection", (socket) => {
    Object.assign(socket, { role: null, device: null, alive: true });
    socket.on("pong", () => { socket.alive = true; });
    socket.on("error", (error) => console.warn(`WebSocket error: ${error.code ?? error.message}`));

    socket.on("message", (data, isBinary) => {
      const { message, error } = parseMessage(data, isBinary, socket.role);
      if (error) return sendError(socket, error);
      if (message.type === "DEVICE_REGISTER") return registerDevice(socket, message);
      if (message.type === "CLIENT_SUBSCRIBE") return subscribe(socket, message);
      if (socket.role === "device") return deviceHandlers[message.type](socket.device, message);
      if (message.deviceId !== socket.device.id) return sendError(socket, "NOT_ALLOWED");
      browserHandlers[message.type](socket, socket.device, message);
    });

    socket.on("close", () => {
      if (socket.role === "device") deviceClosed(socket.device);
      if (socket.role === "browser") browserClosed(socket, socket.device);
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

  return wss;
}
