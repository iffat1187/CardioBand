// Dashboard state. The server owns the session, so `phase` follows the state it
// reports. The browser only gets ahead of it when a button is pressed.
export const initialState = {
  connection: "connecting", // connecting | connected | disconnected
  online: false,
  leadOff: false,
  source: null,
  phase: "idle", // idle | starting | recording | stopping | interrupted
  sessionId: null,
  startedAt: null, // on the `now` clock
  elapsedMs: 0, // shown while the timer is not running
  bpm: null,
  summary: null,
  notice: null,
};

const isActive = (phase) => phase === "recording" || phase === "stopping";

function freezeTimer(state, now) {
  if (state.startedAt === null) return state;
  return { ...state, startedAt: null, elapsedMs: now - state.startedAt };
}

export function reducer(state, action) {
  const { now } = action;
  switch (action.type) {
    case "opened":
      return { ...state, connection: "connected" };
    case "closed":
      return {
        ...freezeTimer(state, now),
        connection: "disconnected",
        online: false,
        bpm: null,
        phase: isActive(state.phase) ? "interrupted" : state.phase === "starting" ? "idle" : state.phase,
      };
    case "startRequested":
      return { ...state, phase: "starting", notice: null };
    case "endRequested":
      return { ...freezeTimer(state, now), phase: "stopping", bpm: null };
    case "bpm":
      return state.phase === "recording" ? { ...state, bpm: action.bpm } : state;
    case "message":
      return onMessage(state, action.message, now);
    default:
      return state;
  }
}

function onMessage(state, message, now) {
  switch (message.type) {
    case "DEVICE_STATUS":
      return onStatus(state, message, now);
    case "SESSION_SUMMARY":
      return { ...state, ...finished(message.summary), phase: "idle" };
    case "ERROR":
      return { ...state, notice: message.message };
    default:
      return state;
  }
}

function finished(summary) {
  return { summary, sessionId: null, startedAt: null, elapsedMs: summary.durationMs, bpm: null, notice: null };
}

function onStatus(state, message, now) {
  const next = {
    ...state,
    online: message.online,
    leadOff: message.leadOff,
    source: message.source ?? state.source,
    phase: message.state,
  };
  if (message.leadOff) next.bpm = null;

  if (message.state === "recording") {
    if (state.sessionId !== message.sessionId) {
      Object.assign(next, { sessionId: message.sessionId, summary: null, notice: null, bpm: null });
      next.startedAt = now - message.elapsedMs;
    } else if (state.phase === "stopping") {
      next.phase = "stopping"; // sent before the server saw End
    } else if (state.startedAt === null) {
      next.startedAt = now - message.elapsedMs;
    }
  } else if (message.state === "stopping") {
    Object.assign(next, freezeTimer(next, now));
  } else if (state.sessionId !== null) {
    Object.assign(next, freezeTimer(next, now), { sessionId: null, bpm: null });
  }

  // Only the reply to a new subscription carries lastSummary.
  if (message.lastSummary !== undefined && message.state === "idle") {
    if (state.phase !== "interrupted") {
      next.summary = message.lastSummary;
      if (message.lastSummary) next.elapsedMs = message.lastSummary.durationMs;
    } else if (message.lastSummary?.sessionId === state.sessionId) {
      Object.assign(next, finished(message.lastSummary));
    } else {
      next.notice = "The interrupted recording could not be recovered.";
    }
  }
  return next;
}

export function canStart(state) {
  return state.connection === "connected" && state.online && !state.leadOff && state.phase === "idle";
}

export function canEnd(state) {
  return state.connection === "connected" && state.phase === "recording";
}

/** The one message shown above the controls. `tone` is ok, busy or warning. */
export function statusMessage(state) {
  if (state.phase === "interrupted") return { tone: "warning", text: "Recording interrupted. Checking saved data…" };
  if (state.connection === "connecting") return { tone: "busy", text: "Connecting to the server…" };
  if (state.connection === "disconnected") return { tone: "warning", text: "Server not reachable. Trying again…" };
  if (state.phase === "starting") return { tone: "busy", text: "Starting recording…" };
  if (state.phase === "stopping") return { tone: "busy", text: "Finishing recording…" };
  if (state.phase === "recording") {
    return state.leadOff
      ? { tone: "warning", text: "Adjust the belt. BPM is paused." }
      : { tone: "ok", text: "Recording." };
  }
  if (!state.online) return { tone: "warning", text: "Belt offline. Check power and Wi-Fi." };
  if (state.leadOff) return { tone: "warning", text: "Adjust the belt before you start." };
  if (state.notice) return { tone: "warning", text: state.notice };
  return { tone: "ok", text: "Ready to record." };
}

export function formatElapsed(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}
